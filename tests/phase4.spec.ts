import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { Bundle, BundlesFile, CodeSamplesFile, MechanismsFile, Observation, ObservationsFile } from "../src/types/corpus";

const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
} as const;

const ROUTES = [
  { hash: "#/overview", view: "view-overview" },
  { hash: "#/mechanisms", view: "view-mechanisms" },
  { hash: "#/ledger", view: "view-ledger" },
  { hash: "#/niches", view: "view-niches" },
  { hash: "#/niches?tab=bundles", view: "view-niches" },
  { hash: "#/resonance", view: "view-resonance" },
  { hash: "#/code", view: "view-code" },
] as const;

/** Explorer tables whose every row must fit inside `.table-wrap` at 1440×900 (no inner horizontal scroll). */
const FIT_TABLES = [
  { hash: "#/overview", tables: [{ id: "hygiene-table" }, { id: "yearly-table" }] },
  { hash: "#/niches", tables: [{ id: "niche-table", more: "niche-more" }] },
  { hash: "#/niches?tab=bundles", tables: [{ id: "bundle-table", more: "bundle-more" }] },
  { hash: "#/resonance", tables: [{ id: "pair-table", more: "pair-more" }] },
] as const;

const fmt = (n: number) => n.toLocaleString("en-US");

async function getJson<T>(request: APIRequestContext, name: string): Promise<T> {
  return (await (await request.get(`/data/${name}.json`)).json()) as T;
}

function watch(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console: ${m.text()}`);
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("requestfailed", (r) => errors.push(`requestfailed: ${r.url()}`));
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.hostname !== "127.0.0.1" && u.hostname !== "localhost") errors.push(`external request: ${r.url()}`);
  });
  return errors;
}

async function expectNoOverflow(page: Page, label: string) {
  const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(sw, `horizontal page overflow on ${label}`).toBeLessThanOrEqual(cw);
}

async function gotoView(page: Page, hash: string, view: string) {
  await page.goto(`/${hash}`);
  await expect(page.getByTestId(view)).toBeVisible();
  await expect(page.locator(".loading")).toHaveCount(0);
}

/** Click a "Show more" button until every row is rendered. */
async function expandAll(page: Page, more: string) {
  for (let i = 0; i < 40; i++) {
    const btn = page.getByTestId(more);
    if ((await btn.count()) === 0) return;
    await btn.click();
  }
  throw new Error(`${more} never exhausted`);
}

async function tableFit(page: Page, id: string) {
  return page.getByTestId(id).evaluate((t) => {
    const wrap = t.closest(".table-wrap") as HTMLElement;
    const spill = [...t.querySelectorAll("td, th")].filter((c) => c.scrollWidth > c.clientWidth + 1).length;
    return { table: (t as HTMLElement).scrollWidth, wrap: wrap.clientWidth, wrapScroll: wrap.scrollWidth, spill, rows: t.querySelectorAll("tbody tr").length };
  });
}

/* Independent re-derivations from the JSON (not imported from app code). */
const eff = (o: Observation) => o.effective_verification_status ?? "untagged_legacy";
const superseded = (o: Observation) => o.applied_events.some((e) => e.record_kind === "supersession");
function errataRank(o: Observation): number {
  const i = ["refuted", "contested", "provisional"].indexOf(eff(o));
  if (i >= 0) return i;
  return superseded(o) ? 3 : 4;
}

/**
 * Viewport screenshot framed from the top of `fromSel` (or the page top). The viewport is temporarily made taller at the
 * SAME width, so the layout under test is unchanged while the frame holds a whole chart + the start of its table.
 */
async function framedShot(page: Page, path: string, fromSel: string | null, height: number) {
  const vp = page.viewportSize()!;
  await page.setViewportSize({ width: vp.width, height });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const top = fromSel ? await page.locator(fromSel).first().evaluate((el) => el.getBoundingClientRect().top + window.scrollY - 12) : 0;
  await page.evaluate((y) => window.scrollTo(0, y), Math.max(0, Math.floor(top)));
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.screenshot({ path });
  await page.setViewportSize(vp);
}

for (const [vpName, viewport] of Object.entries(VIEWPORTS)) {
  test.describe(`Phase 4 @ ${vpName} ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    for (const theme of ["light", "dark"] as const) {
      test(`all 6 views (7 routes) in ${theme}: zero errors, zero external requests, zero overflow${vpName === "desktop" ? ", tables fit" : ""}`, async ({ page }) => {
        test.setTimeout(90_000);
        const errors = watch(page);
        await page.addInitScript((t) => localStorage.setItem("hfca-theme", t), theme);
        for (const r of ROUTES) {
          await gotoView(page, r.hash, r.view);
          if (theme === "dark") await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
          else await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");
          if (r.hash.includes("tab=bundles")) await expect(page.getByTestId("view-niches")).toHaveAttribute("data-sub", "bundles");
          // Every card states its counting unit.
          const units = await page.locator("section.card").evaluateAll((cards) =>
            cards.map((c) => c.querySelectorAll(":scope > .card__head [data-testid=unit-pill]").length),
          );
          expect(units.length, `${r.hash} renders cards`).toBeGreaterThan(0);
          expect(units.every((n) => n === 1), `${r.hash}: every card has exactly one UNIT pill`).toBe(true);
          await expectNoOverflow(page, `${r.hash} (${theme})`);
        }

        if (vpName === "desktop") {
          for (const group of FIT_TABLES) {
            await page.goto(`/${group.hash}`);
            await expect(page.locator(".loading")).toHaveCount(0);
            for (const t of group.tables) {
              await expect(page.getByTestId(t.id)).toBeVisible();
              if ("more" in t) await expandAll(page, t.more);
              const m = await tableFit(page, t.id);
              expect(m.table, `${t.id} scrollWidth ≤ .table-wrap clientWidth (${m.rows} rows)`).toBeLessThanOrEqual(m.wrap);
              expect(m.wrapScroll, `${t.id} wrap has no inner horizontal scroll`).toBeLessThanOrEqual(m.wrap);
              expect(m.spill, `${t.id} cells with spilled content`).toBe(0);
            }
            await expectNoOverflow(page, `${group.hash} expanded (${theme})`);
          }
        }
        expect(errors).toEqual([]);
      });
    }

    test("researcher golden path: ⌘K → contested mechanism → observation → Back → bundle → Open in tab → has_source_code → View Source → Inspect Bundle", async ({ page, request }) => {
      test.setTimeout(60_000);
      const errors = watch(page);
      const mech = await getJson<MechanismsFile>(request, "mechanisms");
      const obs = await getJson<ObservationsFile>(request, "observations");
      const bundles = await getJson<BundlesFile>(request, "bundles");
      const code = await getJson<CodeSamplesFile>(request, "code_samples");
      const shaSet = new Set(code.samples.map((c) => c.file_sha256));
      const obsIds = new Set(obs.observations.map((o) => o.obs_id));
      const withCode = bundles.bundles.filter((b) => shaSet.has(b.primary_file_sha256));

      // First contested card (file order) with a linked ledger observation and a verified repo whose bundle has source code.
      let target: { m: MechanismsFile["mechanisms"][number]; b: Bundle } | null = null;
      for (const m of mech.mechanisms) {
        if (m.verification_status !== "contested" || !m.linked_observation_ids.some((id) => obsIds.has(id))) continue;
        const b = [...new Set(m.verified_repo_examples)].flatMap((r) => withCode.filter((x) => x.representative_repo_id === r))[0];
        if (b) {
          target = { m, b };
          break;
        }
      }
      expect(target, "a contested mechanism with an observation and a code-linked bundle exists in the export").not.toBeNull();
      const { m, b } = target!;
      const sample = code.samples.find((c) => c.file_sha256 === b.primary_file_sha256)!;
      const obsId = m.linked_observation_ids.find((id) => obsIds.has(id))!;

      // 1. ⌘K → contested Mechanism Dossier.
      await gotoView(page, "#/overview", "view-overview");
      await page.keyboard.press("ControlOrMeta+k");
      await expect(page.getByTestId("palette-status")).toContainText("Indexed");
      await page.getByTestId("palette-input").fill(m.mechanism_id);
      await page.locator('[data-testid=palette-item][data-type="mechanism"]').first().click();
      const insp = page.getByTestId("inspector");
      await expect(insp.getByTestId("mechanism-dossier")).toHaveAttribute("data-mech", m.mechanism_id);
      await expect(insp.getByTestId("mech-status-callout")).toBeVisible();
      await expect(insp.locator('[data-status="contested"]').first()).toBeVisible();

      // 2. Linked Observation → 3. Inspector Back.
      await insp.locator(`[data-testid=xlink-obs][data-obs="${obsId}"]`).click();
      await expect(insp.getByTestId("observation-dossier")).toHaveAttribute("data-obs", obsId);
      await expect(insp).toHaveAttribute("data-depth", "2");
      await insp.getByTestId("inspector-back").click();
      await expect(insp.getByTestId("mechanism-dossier")).toHaveAttribute("data-mech", m.mechanism_id);
      await expect(insp).toHaveAttribute("data-depth", "1");

      // 4. Matched Bundle repo → 5. Open in tab → highlighted row.
      await insp.locator(`[data-testid=repo-ref][data-repo="${b.representative_repo_id}"] [data-testid=xlink-bundle][data-bundle="${b.observed_bundle_id}"]`).click();
      await expect(insp.getByTestId("bundle-dossier")).toHaveAttribute("data-bundle", b.observed_bundle_id);
      await insp.getByTestId("inspector-open-tab").click();
      await expect(page).toHaveURL(new RegExp(`#/niches\\?tab=bundles&focus=${b.observed_bundle_id}$`));
      await expect(insp).toHaveCount(0);
      await expect(page.getByTestId("view-niches")).toHaveAttribute("data-sub", "bundles");
      const row = page.locator(`[data-testid=bundle-row][data-bundle="${b.observed_bundle_id}"]`);
      await expect(row).toHaveClass(/is-focus/);
      await expect(row).toBeInViewport();
      await expect(row).toHaveAttribute("data-has-code", "1");

      // 6. has_source_code pill → exactly the bundles linked into the Code Inspector.
      const pill = page.locator("[data-testid=bundle-flag][data-flag=has_source_code]");
      await expect(pill).toContainText(fmt(withCode.length));
      await pill.click();
      await expect(pill).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByTestId("bundle-count")).toHaveText(`${fmt(withCode.length)} of ${fmt(bundles.bundles.length)} exported bundles`);
      await expect(page.locator("[data-testid=bundle-row][data-has-code='0']")).toHaveCount(0);
      await row.scrollIntoViewIfNeeded();
      await expect(row).toBeVisible();

      // 7. View Source Code → exact file → 8. Inspect Bundle.
      await row.getByTestId("view-source").click();
      await expect(page).toHaveURL(new RegExp(`#/code\\?sha=${sample.file_sha256}$`));
      await expect(page.getByTestId("code-main")).toHaveAttribute("data-sha", sample.file_sha256);
      await expect(page.getByTestId("code-filename")).toHaveText(sample.canonical_rfilename);
      await expect(page.getByTestId("code-sha")).toContainText(sample.file_sha256);
      await page.getByTestId("code-inspect-bundle").click();
      await expect(insp.getByTestId("bundle-dossier")).toHaveAttribute("data-bundle", b.observed_bundle_id);
      await expectNoOverflow(page, "golden path end");
      expect(errors).toEqual([]);
    });

    test("new controls: Ledger 'Errata & newest first' and Bundle has_source_code pill", async ({ page, request }) => {
      const errors = watch(page);
      const d = await getJson<ObservationsFile>(request, "observations");
      const bundles = await getJson<BundlesFile>(request, "bundles");
      const code = await getJson<CodeSamplesFile>(request, "code_samples");

      // Ledger sort.
      await gotoView(page, "#/ledger", "view-ledger");
      const rowIds = () => page.getByTestId("ledger-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-obs")));
      expect(await rowIds()).toEqual(d.observations.map((o) => o.obs_id));
      await expect(page.locator("[data-testid=ledger-sort] [data-value=ledger]")).toHaveAttribute("aria-checked", "true");
      await page.locator("[data-testid=ledger-sort] [data-value=errata]").click();
      await expect(page.locator("[data-testid=ledger-sort] [data-value=errata]")).toHaveAttribute("aria-checked", "true");
      const expected = [...d.observations].sort((a, b) => errataRank(a) - errataRank(b) || b.line_no - a.line_no).map((o) => o.obs_id);
      expect(await rowIds()).toEqual(expected);
      const nRefuted = d.observations.filter((o) => eff(o) === "refuted").length;
      const nContested = d.observations.filter((o) => eff(o) === "contested").length;
      expect(nRefuted + nContested).toBeGreaterThan(0);
      const effs = await page.getByTestId("ledger-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-eff")));
      expect(effs.slice(0, nRefuted).every((s) => s === "refuted")).toBe(true);
      expect(effs.slice(nRefuted, nRefuted + nContested).every((s) => s === "contested")).toBe(true);
      expect(effs.slice(nRefuted + nContested).some((s) => s === "refuted" || s === "contested")).toBe(false);
      // Newest first within the refuted/contested heads.
      const lines = (await page.getByTestId("ledger-row").evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-line"))))).slice(nRefuted, nRefuted + nContested);
      expect(lines).toEqual([...lines].sort((a, b) => b - a));
      // Sort composes with filters, and Reset restores ledger order.
      await page.getByTestId("errata-pill").click();
      await expect(page.getByTestId("ledger-row").first()).toHaveAttribute("data-eff", nRefuted ? "refuted" : "contested");
      await page.getByTestId("ledger-reset").click();
      await expect(page.locator("[data-testid=ledger-sort] [data-value=ledger]")).toHaveAttribute("aria-checked", "true");
      expect(await rowIds()).toEqual(d.observations.map((o) => o.obs_id));

      // Bundle has_source_code pill.
      const shaSet = new Set(code.samples.map((c) => c.file_sha256));
      const withCode = bundles.bundles.filter((b) => shaSet.has(b.primary_file_sha256));
      await gotoView(page, "#/niches?tab=bundles", "view-niches");
      const pill = page.locator("[data-testid=bundle-flag][data-flag=has_source_code]");
      await expect(pill).toHaveText(new RegExp(`has_source_code\\s*${fmt(withCode.length)}$`));
      await expect(page.getByTestId("bundles-with-code")).toContainText(fmt(withCode.length));
      await pill.click();
      await expect(page.getByTestId("bundle-count")).toHaveText(`${fmt(withCode.length)} of ${fmt(bundles.bundles.length)} exported bundles`);
      await expandAll(page, "bundle-more");
      const shown = await page.getByTestId("bundle-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-bundle")));
      expect(new Set(shown)).toEqual(new Set(withCode.map((b) => b.observed_bundle_id)));
      await expect(page.locator("[data-testid=scatter-point][data-dim='0']")).toHaveCount(withCode.length);
      // Composes with the boolean flags.
      await page.locator("[data-testid=bundle-flag][data-flag=has_custom_kernel]").click();
      const both = withCode.filter((b) => b.has_custom_kernel).length;
      await expect(page.getByTestId("bundle-count")).toHaveText(`${fmt(both)} of ${fmt(bundles.bundles.length)} exported bundles`);
      await page.getByTestId("bundle-reset").click();
      await expect(pill).toHaveAttribute("aria-pressed", "false");
      await expect(page.getByTestId("bundle-count")).toHaveText(`${fmt(bundles.bundles.length)} of ${fmt(bundles.bundles.length)} exported bundles`);
      await expectNoOverflow(page, "bundles");
      expect(errors).toEqual([]);
    });

    test("code inspector resets per-file symbol cursors when switching files", async ({ page, request }) => {
      const errors = watch(page);
      const code = await getJson<CodeSamplesFile>(request, "code_samples");
      await gotoView(page, "#/code", "view-code");
      // Jump to a symbol in the first file, switch files, and confirm no stale jump target carries over.
      const sym = page.locator("[data-testid=code-symbol][data-line]").first();
      await sym.click();
      await expect(page.locator(".cl.is-target")).toHaveCount(1);
      const cur = await page.getByTestId("code-main").getAttribute("data-sha");
      const other = code.samples.find((c) => c.file_sha256 !== cur)!;
      if (vpName === "mobile") await page.getByTestId("code-picker-toggle").click();
      await page.locator(`[data-testid=code-file][data-sha="${other.file_sha256}"]`).click();
      await expect(page.getByTestId("code-main")).toHaveAttribute("data-sha", other.file_sha256);
      await expect(page.locator(".cl.is-target")).toHaveCount(0);
      await expect(page.getByTestId("code-search-count")).toHaveText("—");
      await expectNoOverflow(page, "code");
      expect(errors).toEqual([]);
    });

    test("visual audit pack (playwright-report/phase4-*.png)", async ({ page }) => {
      test.setTimeout(60_000);
      const errors = watch(page);
      if (vpName === "desktop") {
        // Niches: scatter + unclipped 8-column table, framed from the top of the scatter card.
        await gotoView(page, "#/niches", "view-niches");
        await expect(page.getByTestId("niche-table")).toBeVisible();
        const fit = await tableFit(page, "niche-table");
        expect(fit.table).toBeLessThanOrEqual(fit.wrap);
        await expect(page.locator("[data-testid=niche-table] thead th")).toHaveCount(8);
        await framedShot(page, "playwright-report/phase4-niches-desktop.png", "#niche-scatter-card", 1400);

        await page.evaluate(() => localStorage.setItem("hfca-theme", "dark"));
        await page.reload();
        for (const [name, hash, view] of [
          ["mechanisms", "#/mechanisms", "view-mechanisms"],
          ["ledger", "#/ledger", "view-ledger"],
          ["niches", "#/niches", "view-niches"],
          ["resonance", "#/resonance", "view-resonance"],
          ["code", "#/code", "view-code"],
        ] as const) {
          await gotoView(page, hash, view);
          await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
          await framedShot(page, `playwright-report/phase4-${name}-dark.png`, null, 1600);
          await expectNoOverflow(page, `${hash} dark`);
        }
      } else {
        for (const [name, hash, view] of [
          ["ledger", "#/ledger", "view-ledger"],
          ["niches", "#/niches", "view-niches"],
          ["resonance", "#/resonance", "view-resonance"],
        ] as const) {
          await gotoView(page, hash, view);
          await framedShot(page, `playwright-report/phase4-${name}-mobile.png`, null, 2200);
          await expectNoOverflow(page, `${hash} mobile`);
        }
        // Mobile alluvial: labels carry measured backdrops over the softened ribbons.
        await gotoView(page, "#/overview", "view-overview");
        const bg = page.locator("[data-testid=alluvial-chart] rect.node-label-bg");
        await expect(bg.first()).toBeAttached();
        const sizes = await bg.evaluateAll((els) => els.map((e) => Number(e.getAttribute("width"))));
        expect(sizes.length).toBeGreaterThan(0);
        expect(sizes.every((w) => w > 0)).toBe(true);
      }
      expect(errors).toEqual([]);
    });
  });
}
