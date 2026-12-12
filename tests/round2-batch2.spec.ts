import { expect, test, type Page, type Route } from "@playwright/test";
import type { BundlesFile, CodeSamplesFile, CorpusSummary, MechanismsFile, MutualPairsFile } from "../src/types/corpus";

const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
} as const;

/** Console noise Chromium emits for responses a test deliberately fails (500s, aborted chunks). */
const EXPECTED_NETWORK_NOISE = /Failed to load resource|net::ERR_FAILED|Failed to fetch dynamically imported module/;

function watch(page: Page, allowNetworkNoise = false) {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (allowNetworkNoise && EXPECTED_NETWORK_NOISE.test(m.text())) return;
    errors.push(`console: ${m.text()}`);
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.hostname !== "127.0.0.1" && u.hostname !== "localhost") errors.push(`external request: ${r.url()}`);
  });
  return errors;
}

async function expectNoOverflow(page: Page) {
  const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(sw, "horizontal overflow").toBeLessThanOrEqual(cw);
}

async function getJson<T>(page: Page, name: string): Promise<T> {
  return (await (await page.request.get(`/data/${name}.json`)).json()) as T;
}

/** Same-document hash navigation (keeps the in-memory data cache, adds a history entry). */
async function hashGo(page: Page, hash: string) {
  await page.evaluate((h) => {
    window.location.hash = h;
  }, hash);
}

const activeInside = (page: Page, selector: string) =>
  page.evaluate((sel) => {
    const a = document.activeElement;
    return !!a && a !== document.body && !!a.closest(sel);
  }, selector);

const activeTestId = (page: Page) =>
  page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null;
    return a ? { id: a.getAttribute("data-testid"), mech: a.getAttribute("data-mech"), tag: a.tagName } : null;
  });

for (const [vpName, viewport] of Object.entries(VIEWPORTS)) {
  const mobile = vpName === "mobile";

  test.describe(`Round 2 · Batch 2 @ ${vpName} ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test("P0-1 modal stack: one Escape closes one layer (palette › inspector › rail); ⌘K closes the mobile rail", async ({ page }) => {
      const errors = watch(page);
      await page.goto("/#/mechanisms");
      await page.getByTestId("mech-card").first().click();
      const insp = page.getByTestId("inspector");
      await expect(insp).toBeVisible();
      await expect(page.locator("#main")).toHaveAttribute("inert", "");

      await page.keyboard.press("ControlOrMeta+k");
      await expect(page.getByTestId("palette")).toBeVisible();
      await expect(insp).toBeVisible();
      await expect(insp, "the drawer under the palette is inert").toHaveAttribute("inert", "");
      await expect(page.getByTestId("palette-input")).toBeFocused();

      await page.keyboard.press("Escape");
      await expect(page.getByTestId("palette")).toHaveCount(0);
      await expect(insp, "first Escape closes only the palette").toBeVisible();
      await expect(insp).not.toHaveAttribute("inert", "");
      expect(await activeInside(page, "[data-testid=inspector]"), "focus is back inside the drawer").toBe(true);

      await page.keyboard.press("Escape");
      await expect(insp).toHaveCount(0);
      await expect(page.locator("#main")).not.toHaveAttribute("inert", "");

      const rail = page.getByTestId("rail");
      const navBtn = page.getByTestId("nav-open");
      if (mobile) {
        await expect(navBtn).toHaveAttribute("aria-controls", "primary-nav");
        await expect(rail).toHaveAttribute("id", "primary-nav");
        await navBtn.click();
        await expect(rail).toBeVisible();
        await expect(rail).toHaveAttribute("role", "dialog");
        await expect(rail).toHaveAttribute("aria-modal", "true");
        await expect(page.locator("#main")).toHaveAttribute("inert", "");
        // ⌘K while the rail is open: the rail closes, the palette opens (never two modals).
        await page.keyboard.press("ControlOrMeta+k");
        await expect(page.getByTestId("palette")).toBeVisible();
        await expect(rail).toBeHidden();
        await expect(navBtn).toHaveAttribute("aria-expanded", "false");
        await page.keyboard.press("Escape");
        await expect(page.getByTestId("palette")).toHaveCount(0);
        await expect(rail).toBeHidden();
        // Escape on the rail alone closes it.
        await navBtn.click();
        await expect(rail).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(rail).toBeHidden();
        await expect(page.locator("#main")).not.toHaveAttribute("inert", "");
      } else {
        await expect(rail).not.toHaveAttribute("role", "dialog");
        await expect(rail).not.toHaveAttribute("aria-modal", "true");
      }
      await expectNoOverflow(page);
      expect(errors).toEqual([]);
    });

    test("P0-1 route change closes the inspector: Back/Forward and ⌘K view jump", async ({ page }) => {
      const errors = watch(page);
      await page.goto("/#/overview");
      await expect(page.getByTestId("view-overview")).toBeVisible();
      await hashGo(page, "#/mechanisms");
      await page.getByTestId("mech-card").first().click();
      const insp = page.getByTestId("inspector");
      await expect(insp).toBeVisible();

      await page.goBack();
      await expect(page).toHaveURL(/#\/overview$/);
      await expect(insp, "Back to another view closes the inspector").toHaveCount(0);

      await page.goForward();
      await expect(page).toHaveURL(/#\/mechanisms$/);
      await page.getByTestId("mech-card").first().click();
      await expect(insp).toBeVisible();
      await page.keyboard.press("ControlOrMeta+k");
      await page.getByTestId("palette-input").fill("claims ledger");
      await page.locator('[data-testid=palette-item][data-type="view"]').first().click();
      await expect(page).toHaveURL(/#\/ledger$/);
      await expect(page.getByTestId("view-ledger")).toBeVisible();
      await expect(insp, "a ⌘K view jump closes the inspector").toHaveCount(0);
      await expect(page.getByTestId("palette")).toHaveCount(0);
      expect(errors).toEqual([]);
    });

    test("P0-1 focus trap + restore: drawer, palette, ⌘K→Inspector, mobile rail; palette groups", async ({ page, request }) => {
      const errors = watch(page);
      const mech = (await (await request.get("/data/mechanisms.json")).json()) as MechanismsFile;
      await page.goto("/#/mechanisms");
      const card = page.getByTestId("mech-card").first();
      const cardId = await card.getAttribute("data-mech");

      // Drawer: Tab and Shift+Tab never leave it; Escape returns focus to the card that opened it.
      await card.focus();
      await page.keyboard.press("Enter");
      const insp = page.getByTestId("inspector");
      await expect(insp).toBeVisible();
      for (let i = 0; i < 14; i++) {
        await page.keyboard.press("Tab");
        expect(await activeInside(page, "[data-testid=inspector] .drawer"), `Tab #${i + 1} stays in the drawer`).toBe(true);
      }
      for (let i = 0; i < 14; i++) {
        await page.keyboard.press("Shift+Tab");
        expect(await activeInside(page, "[data-testid=inspector] .drawer"), `Shift+Tab #${i + 1} stays in the drawer`).toBe(true);
      }
      await page.keyboard.press("Escape");
      await expect(insp).toHaveCount(0);
      expect(await activeTestId(page)).toMatchObject({ id: "mech-card", mech: cardId });

      // Palette opened from its trigger: Tab stays inside; Escape restores the trigger.
      const trigger = page.getByTestId(mobile ? "palette-trigger-mobile" : "palette-trigger");
      await trigger.focus();
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("palette-input")).toBeFocused();
      await expect(page.getByTestId("palette-status")).toContainText("Indexed");
      for (let i = 0; i < 6; i++) {
        await page.keyboard.press("Tab");
        expect(await activeInside(page, "[data-testid=palette]"), `palette Tab #${i + 1}`).toBe(true);
      }
      // Results are labelled groups inside the listbox; every option sits in one.
      await page.getByTestId("palette-input").fill("rope");
      const groups = page.locator("#palette-list[role=listbox] > [role=group]");
      expect(await groups.count()).toBeGreaterThan(1);
      const groupInfo = await groups.evaluateAll((gs) =>
        gs.map((g) => {
          const label = document.getElementById(g.getAttribute("aria-labelledby") ?? "");
          return { label: label?.textContent ?? "", inside: !!label && g.contains(label), options: g.querySelectorAll("[role=option]").length };
        }),
      );
      for (const gi of groupInfo) {
        expect(gi.label.length).toBeGreaterThan(0);
        expect(gi.inside).toBe(true);
        expect(gi.options).toBeGreaterThan(0);
      }
      expect(await page.locator("#palette-list [role=option]").count()).toBe(groupInfo.reduce((a, g) => a + g.options, 0));
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("palette")).toHaveCount(0);
      expect(await activeTestId(page)).toMatchObject({ id: mobile ? "palette-trigger-mobile" : "palette-trigger" });

      // ⌘K from a focused card → pick a mechanism → Inspector; closing it returns to the card, never <body>.
      const target = mech.mechanisms[mech.mechanisms.length - 1];
      await card.focus();
      await page.keyboard.press("ControlOrMeta+k");
      await page.getByTestId("palette-input").fill(target.mechanism_id);
      await expect(page.locator('[data-testid=palette-item][data-type="mechanism"]').first()).toBeVisible();
      await page.keyboard.press("Enter");
      await expect(insp.getByTestId("mechanism-dossier")).toHaveAttribute("data-mech", target.mechanism_id);
      expect(await activeInside(page, "[data-testid=inspector]")).toBe(true);
      await page.keyboard.press("Escape");
      await expect(insp).toHaveCount(0);
      expect(await activeTestId(page), "focus restored to the pre-palette trigger").toMatchObject({ id: "mech-card", mech: cardId });

      if (mobile) {
        const navBtn = page.getByTestId("nav-open");
        await navBtn.focus();
        await page.keyboard.press("Enter");
        await expect(page.getByTestId("rail")).toBeVisible();
        for (let i = 0; i < 12; i++) {
          await page.keyboard.press("Tab");
          expect(await activeInside(page, "[data-testid=rail]"), `rail Tab #${i + 1}`).toBe(true);
        }
        await page.keyboard.press("Escape");
        await expect(page.getByTestId("rail")).toBeHidden();
        expect(await activeTestId(page)).toMatchObject({ id: "nav-open" });
      }
      expect(errors).toEqual([]);
    });

    test("P0-1 in-drawer pair links push onto Back history (Code when exported, else Bundle); crumbs jump; duplicate pushes collapse", async ({ page }) => {
      const errors = watch(page);
      const pairs = await getJson<MutualPairsFile>(page, "mutual_pairs");
      const code = await getJson<CodeSamplesFile>(page, "code_samples");
      const bundles = await getJson<BundlesFile>(page, "bundles");
      // A side gets a Code link when a sample is exported under its repo or its bundle's primary file is one,
      // and a Bundle link when its repo is in the bundle slice.
      const shas = new Set(code.samples.map((c) => c.file_sha256));
      const hasCode = (repo: string) =>
        code.samples.some((c) => c.repo_id === repo) || bundles.bundles.some((b) => b.representative_repo_id === repo && shas.has(b.primary_file_sha256));
      const hasBundle = (repo: string) => bundles.bundles.some((b) => b.representative_repo_id === repo);
      const withCode = pairs.pairs.find((x) => hasCode(x.src_example_repo_id) || hasCode(x.dst_example_repo_id));
      const p = withCode ?? pairs.pairs.find((x) => hasBundle(x.src_example_repo_id) || hasBundle(x.dst_example_repo_id))!;
      expect(p, "a pair with a code- or bundle-linked side").toBeTruthy();
      const linked = withCode ? hasCode : hasBundle;
      const side = linked(p.src_example_repo_id) ? "pair-src" : "pair-dst";
      const linkId = withCode ? "pair-code-link" : "pair-bundle-link";
      const pushedKind = withCode ? "code_sample" : "bundle";

      await page.goto("/#/overview");
      await expect(page.getByTestId("view-overview")).toBeVisible();
      await page.keyboard.press("ControlOrMeta+k");
      await expect(page.getByTestId("palette-status")).toContainText("Indexed");
      await page.getByTestId("palette-input").fill(`${p.src_example_qualname} ${p.dst_example_qualname} ${p.src_example_repo_id} ${p.dst_example_repo_id}`);
      await page.locator('[data-testid=palette-item][data-type="pair"]').first().click();
      const insp = page.getByTestId("inspector");
      await expect(insp).toHaveAttribute("data-kind", "pair");
      if (!withCode) await expect(insp.getByTestId("pair-code-link"), "no pair side in this export has a code file").toHaveCount(0);
      await insp.getByTestId(side).getByTestId(linkId).first().click();
      await expect(insp).toHaveAttribute("data-kind", pushedKind);
      await expect(insp).toHaveAttribute("data-depth", "2");
      await expect(page, "no route jump from inside the drawer").toHaveURL(/#\/overview$/);

      // Breadcrumbs: earlier entries are buttons that jump back.
      const crumbs = insp.getByTestId("inspector-crumb");
      await expect(crumbs).toHaveCount(2);
      await expect(crumbs.nth(1)).toHaveAttribute("aria-current", "step");
      await crumbs.nth(0).click();
      await expect(insp).toHaveAttribute("data-kind", "pair");
      await expect(insp).toHaveAttribute("data-depth", "1");

      // Two clicks on the same link in one task: one history entry.
      await insp.evaluate(
        (root, [sideId, id]) => {
          const b = root.querySelector<HTMLButtonElement>(`[data-testid=${sideId}] [data-testid=${id}]`)!;
          b.click();
          b.click();
        },
        [side, linkId] as const,
      );
      await expect(insp).toHaveAttribute("data-kind", pushedKind);
      await expect(insp).toHaveAttribute("data-depth", "2");
      await insp.getByTestId("inspector-back").click();
      await expect(insp).toHaveAttribute("data-kind", "pair");
      await expect(insp).toHaveAttribute("data-depth", "1");
      expect(errors).toEqual([]);
    });

    test("P0-2 data errors: one request per failure, Retry; HTML instead of JSON is an error; ⌘K partial index + Retry", async ({ page }) => {
      const errors = watch(page, true);
      let pairsRequests = 0;
      let failPairs = true;
      await page.route("**/data/mutual_pairs.json", async (route: Route) => {
        pairsRequests += 1;
        if (failPairs) await route.fulfill({ status: 500, contentType: "text/plain", body: "boom" });
        else await route.continue();
      });
      await page.goto("/#/resonance");
      const note = page.getByTestId("error-note");
      await expect(note).toContainText("mutual_pairs.json");
      await expect(note).toContainText("HTTP 500");
      await page.waitForTimeout(800);
      expect(pairsRequests, "an error is not re-fetched by itself").toBe(1);
      failPairs = false;
      await note.getByTestId("error-retry").click();
      await expect(page.getByTestId("pair-table")).toBeVisible();
      expect(pairsRequests).toBe(2);

      // A static host answering with its HTML fallback page is reported, not parsed.
      await page.route("**/data/niches.json", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><p>fallback</p>" }));
      await hashGo(page, "#/niches");
      await expect(page.getByTestId("error-note")).toContainText("expected JSON, got text/html");
      await page.unroute("**/data/niches.json");
      await page.getByTestId("error-retry").click();
      await expect(page.getByTestId("niche-table")).toBeVisible();

      // ⌘K with one entity file failing: a non-blocking partial index naming the file, with Retry.
      await page.route("**/data/bundles.json", (route) => route.fulfill({ status: 500, contentType: "text/plain", body: "boom" }));
      await page.goto("about:blank"); // fresh document: the Resonance view above already cached bundles.json
      await page.goto("/#/overview");
      await expect(page.getByTestId("view-overview")).toBeVisible();
      await page.keyboard.press("ControlOrMeta+k");
      const status = page.getByTestId("palette-status");
      await expect(status).toHaveAttribute("data-state", "partial");
      await expect(status).not.toContainText("Hydrating");
      const warn = page.getByTestId("palette-warning");
      await expect(warn).toHaveAttribute("data-failed", "bundles");
      await expect(warn).toContainText("bundles.json");
      const mech = await getJson<MechanismsFile>(page, "mechanisms");
      await page.getByTestId("palette-input").fill(mech.mechanisms[0].mechanism_id);
      await expect(page.locator('[data-testid=palette-item][data-type="mechanism"]').first(), "the rest stays searchable").toBeVisible();
      await page.unroute("**/data/bundles.json");
      await warn.getByTestId("palette-retry").click();
      await expect(status).toHaveAttribute("data-state", "ready");
      await expect(status).toContainText("Indexed");
      await expect(page.getByTestId("palette-warning")).toHaveCount(0);
      expect(errors).toEqual([]);
    });

    test("P0-2 error boundary: a lazy view whose chunk fails offers Try again / Reload and recovers", async ({ page }) => {
      const errors = watch(page, true);
      await page.goto("/#/overview");
      await expect(page.getByTestId("view-overview")).toBeVisible();
      let block = true;
      await page.route(/\/assets\/ResonanceView-[^/]+\.js$/, (route) => (block ? route.abort() : route.continue()));
      await hashGo(page, "#/resonance");
      const eb = page.getByTestId("error-boundary");
      await expect(eb).toBeVisible();
      await expect(eb).toHaveAttribute("data-chunk", "1");
      await expect(eb.getByTestId("error-boundary-retry")).toBeVisible();
      await expect(eb.getByTestId("error-boundary-reload")).toBeVisible();
      // Other views are unaffected.
      await hashGo(page, "#/mechanisms");
      await expect(page.getByTestId("view-mechanisms")).toBeVisible();
      await hashGo(page, "#/resonance");
      await expect(page.getByTestId("error-boundary")).toBeVisible();
      block = false;
      await page.getByTestId("error-boundary-retry").click();
      await expect(page.getByTestId("view-resonance")).toBeVisible();
      await expect(page.getByTestId("error-boundary")).toHaveCount(0);
      // Console errors here are the aborted chunk and React's report of the caught error; nothing else.
      expect(errors.filter((e) => !/ResonanceView|dynamically imported module/.test(e))).toEqual([]);
    });

    test("P1-3 cached cross-route Open in tab keeps the revealed row; a repeated same-hash Open in tab re-reveals it", async ({ page }) => {
      const errors = watch(page);
      await page.goto("/#/niches?tab=bundles");
      const rows = page.getByTestId("bundle-row");
      await expect(rows.first()).toBeVisible();
      const id = (await rows.nth(Math.min(25, (await rows.count()) - 1)).getAttribute("data-bundle"))!;
      const bundles = await getJson<BundlesFile>(page, "bundles");
      const b = bundles.bundles.find((x) => x.observed_bundle_id === id)!;

      const openViaPalette = async () => {
        await page.keyboard.press("ControlOrMeta+k");
        await page.getByTestId("palette-input").fill(b.representative_repo_id);
        await page.locator(`[data-testid=palette-item][data-type="bundle"]`).first().click();
        const insp = page.getByTestId("inspector");
        await expect(insp.getByTestId("bundle-dossier")).toHaveAttribute("data-bundle", id);
        await insp.getByTestId("inspector-open-tab").click();
        await expect(insp).toHaveCount(0);
      };

      // From another view, with bundles.json already cached (rows render in the first commit).
      await hashGo(page, "#/overview");
      await expect(page.getByTestId("view-overview")).toBeVisible();
      await page.evaluate(() => window.scrollTo({ top: 600 }));
      await openViaPalette();
      await expect(page).toHaveURL(new RegExp(`#/niches\\?tab=bundles&focus=${id}$`));
      const row = page.locator(`[data-testid=bundle-row][data-bundle="${id}"]`);
      await expect(row).toHaveClass(/is-focus/);
      await expect(row).toBeInViewport();
      await page.waitForTimeout(250);
      await expect(row, "not snapped back to the top after the reveal").toBeInViewport();
      expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);

      // Same hash again (no hashchange): the in-memory refocus event reveals the row again.
      await page.evaluate(() => window.scrollTo({ top: 0 }));
      await expect(row).not.toBeInViewport();
      await openViaPalette();
      await expect(page).toHaveURL(new RegExp(`#/niches\\?tab=bundles&focus=${id}$`));
      await expect(row).toBeInViewport();
      expect(errors).toEqual([]);
    });

    test("P1-4/5 resonance: empty ?focus= pins nothing, Back releases a URL pin, filters drop hidden selections and ?focus=, unknown focus notice", async ({ page }) => {
      const errors = watch(page);
      const d = await getJson<MutualPairsFile>(page, "mutual_pairs");
      const target = d.pairs.findIndex((p) => !p.is_cross_modality);
      expect(target).toBeGreaterThanOrEqual(0);
      const panel = page.getByTestId("pair-panel").first();
      const focusedRows = page.locator("[data-testid=pair-row].is-focus");

      // Empty ?focus= is no focus: never pair #0, no notice.
      await page.goto("/#/resonance?focus=");
      await expect(page.getByTestId("pair-table")).toBeVisible();
      await expect(panel).toHaveAttribute("data-state", "empty");
      await expect(focusedRows).toHaveCount(0);
      await expect(page.getByTestId("focus-notice")).toHaveCount(0);

      // A URL pin, then Back: the pin goes with it.
      await hashGo(page, `#/resonance?focus=${target}`);
      await expect(panel).toHaveAttribute("data-pair", String(target));
      await expect(page.locator(`[data-testid=pair-row][data-pair="${target}"]`)).toHaveClass(/is-focus/);
      await page.goBack();
      await expect(page).toHaveURL(/#\/resonance\?focus=$/);
      await expect(panel).toHaveAttribute("data-state", "empty");
      await expect(focusedRows).toHaveCount(0);

      // Pin again, then a filter that hides it: no selection left, no chord dimmed, ?focus= dropped.
      await hashGo(page, `#/resonance?focus=${target}`);
      await expect(panel).toHaveAttribute("data-pair", String(target));
      await page.locator("[data-testid=pair-mode] [data-value=cross]").click();
      await expect(page).toHaveURL(/#\/resonance$/);
      await expect(panel).toHaveAttribute("data-state", "empty");
      await expect(focusedRows).toHaveCount(0);
      const chords = page.getByTestId("res-chord");
      expect(await chords.count()).toBe(d.pairs.filter((p) => p.is_cross_modality).length);
      await expect(page.locator(".res-chord.is-dim"), "no visible chord dimmed around a hidden selection").toHaveCount(0);

      // Clicking an author node (search by author) also clears the selection.
      await page.getByTestId("pair-row").first().click();
      await page.mouse.move(1, 1);
      await expect(panel).toHaveAttribute("data-state", "pinned");
      const author = d.pairs.find((p) => p.is_cross_modality)!.src_author;
      await page.locator(`[data-testid=res-node][data-author="${author}"]`).dispatchEvent("click");
      await expect(page.getByTestId("pair-search")).toHaveValue(author);
      await expect(panel).toHaveAttribute("data-state", "empty");
      await expect(page.locator(".res-chord.is-dim")).toHaveCount(0);

      // Unknown target: a dismissible notice; the filters the user set stay.
      await hashGo(page, "#/resonance?focus=abc");
      const notice = page.getByTestId("focus-notice");
      await expect(notice).toContainText("?focus=abc");
      await expect(page.locator("[data-testid=pair-mode] [data-value=cross]")).toHaveAttribute("aria-checked", "true");
      await expect(page.getByTestId("pair-search")).toHaveValue(author);
      await notice.getByTestId("focus-notice-dismiss").click();
      await expect(notice).toHaveCount(0);
      await expect(page).toHaveURL(/#\/resonance$/);

      // Same for a mechanism id that is not in the registry.
      await hashGo(page, "#/mechanisms?focus=mech_does_not_exist");
      await expect(page.getByTestId("focus-notice")).toContainText("?focus=mech_does_not_exist");
      await expect(page.locator(".mech-card.is-focus")).toHaveCount(0);
      await expectNoOverflow(page);
      expect(errors).toEqual([]);
    });

    test("P1-6 tooltips: z-index below the drawer, cleared when the inspector opens; touch taps leave no tooltip or hover", async ({ page, browser }) => {
      const errors = watch(page);
      await page.goto("/#/overview");
      const row = page.getByTestId("skew-row").first();
      await row.hover();
      const tip = page.getByTestId("tooltip");
      await expect(tip).toBeVisible();
      const tipZ = Number(await tip.evaluate((el) => getComputedStyle(el).zIndex));
      expect(tipZ).toBe(50);
      await row.click();
      const insp = page.getByTestId("inspector");
      await expect(insp).toBeVisible();
      const drawerZ = Number(await insp.evaluate((el) => getComputedStyle(el).zIndex));
      expect(tipZ).toBeLessThan(drawerZ);
      expect(drawerZ).toBe(60);
      await expect(tip, "opening the inspector clears the tooltip").toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(insp).toHaveCount(0);
      expect(errors).toEqual([]);

      // Touch: a tap opens the inspector but never shows a hover tooltip or leaves a hover highlight.
      const ctx = await browser.newContext({ viewport, hasTouch: true, baseURL: test.info().project.use.baseURL });
      const tp = await ctx.newPage();
      const terrors = watch(tp);
      await tp.goto("/#/overview");
      await tp.getByTestId("alluvial-ribbon").first().scrollIntoViewIfNeeded();
      await tp.getByTestId("alluvial-ribbon").first().tap({ force: true });
      await expect(tp.getByTestId("inspector")).toHaveAttribute("data-kind", "flow");
      await expect(tp.getByTestId("tooltip")).toHaveCount(0);
      await tp.getByTestId("inspector-backdrop").tap({ position: { x: 5, y: 5 } });
      await expect(tp.getByTestId("inspector")).toHaveCount(0);
      await expect(tp.locator(".ribbon.has-hover"), "no stuck hover after a tap").toHaveCount(0);
      await expect(tp.getByTestId("tooltip")).toHaveCount(0);
      expect(terrors).toEqual([]);
      await ctx.close();
    });

    test("P1-6 alluvial: flow table rows open the inspector (click + keyboard); node hit targets ≥ 24px", async ({ page }) => {
      const errors = watch(page);
      const s = await getJson<CorpusSummary>(page, "corpus_summary");
      const changed = s.modality_v1_to_v2_flows.filter((f) => f.changed);
      await page.goto("/#/overview");
      await expect(page.getByTestId("alluvial-chart")).toHaveAttribute("data-mode", "changed");
      const hits = await page.getByTestId("alluvial-node-hit").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.width, r.height]));
      expect(hits.length).toBeGreaterThan(0);
      for (const [w, h] of hits) {
        expect(w).toBeGreaterThanOrEqual(24);
        expect(h).toBeGreaterThanOrEqual(24);
      }

      await page.getByTestId("alluvial-flow-table").locator("summary").click();
      const rows = page.getByTestId("alluvial-flow-row");
      await expect(rows).toHaveCount(changed.length);
      const first = changed[0];
      await rows.first().click();
      const insp = page.getByTestId("inspector");
      await expect(insp).toHaveAttribute("data-kind", "flow");
      await expect(insp.locator(".drawer__title")).toContainText(first.from);
      await expect(insp.locator(".drawer__title")).toContainText(first.to);
      await page.keyboard.press("Escape");
      await expect(insp).toHaveCount(0);
      await expect(rows.first(), "focus returns to the row").toBeFocused();

      const second = changed[1];
      await rows.nth(1).focus();
      await page.keyboard.press("Enter");
      await expect(insp).toHaveAttribute("data-kind", "flow");
      await expect(insp.locator(".drawer__title")).toContainText(second.from);
      await page.keyboard.press("Escape");
      await expectNoOverflow(page);
      expect(errors).toEqual([]);
    });
  });
}
