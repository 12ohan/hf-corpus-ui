import { expect, test, type Page, type APIRequestContext } from "@playwright/test";
import type { CorpusSummary, MechanismsFile, ObservationsFile } from "../src/types/corpus";

const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
} as const;

const fmt = (n: number) => n.toLocaleString("en-US");

async function summary(request: APIRequestContext): Promise<CorpusSummary> {
  return (await (await request.get("/data/corpus_summary.json")).json()) as CorpusSummary;
}

/** Track console errors, page errors and failed requests for the whole test. */
function watch(page: Page) {
  const errors: string[] = [];
  const requested: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console: ${m.text()}`);
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("requestfailed", (r) => errors.push(`requestfailed: ${r.url()}`));
  page.on("request", (r) => {
    requested.push(r.url());
    const u = new URL(r.url());
    if (u.hostname !== "127.0.0.1" && u.hostname !== "localhost") errors.push(`external request: ${r.url()}`);
  });
  return { errors, requested };
}

async function expectNoOverflow(page: Page) {
  const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(sw, "horizontal overflow").toBeLessThanOrEqual(cw);
}

async function gotoOverview(page: Page) {
  await page.goto("/#/overview");
  await expect(page.getByTestId("view-overview")).toBeVisible();
  await expect(page.locator("[data-testid=alluvial-chart] svg")).toBeVisible();
}

type Box = { x: number; y: number; width: number; height: number };
function overlaps(a: Box, b: Box) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

async function expectNoLabelOverlap(page: Page) {
  const boxes = (await page.locator("[data-testid=alluvial-label]").evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    }),
  )) as Box[];
  expect(boxes.length).toBeGreaterThan(0);
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) expect(overlaps(boxes[i], boxes[j]), `labels ${i}/${j} overlap`).toBe(false);
}

for (const [vpName, viewport] of Object.entries(VIEWPORTS)) {
  test.describe(`Phase 1 @ ${vpName} ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test("overview KPIs and snapshot bar match live JSON", async ({ page, request }) => {
      const w = watch(page);
      const s = await summary(request);
      const mech = (await (await request.get("/data/mechanisms.json")).json()) as MechanismsFile;
      await gotoOverview(page);

      await expect(page.getByTestId("kpi-hub")).toContainText(fmt(s.funnel[0].repos));
      const collected = s.funnel.find((f) => f.stage.includes("fetch_status='ok'"))!;
      await expect(page.getByTestId("kpi-collected")).toContainText(fmt(collected.repos));
      await expect(page.getByTestId("kpi-collected")).toContainText(fmt(s.snapshot.unique_code_files));
      await expect(page.getByTestId("kpi-collected")).toContainText(fmt(s.snapshot.configs_indexed));
      const ca = s.clean_arch_stats;
      for (const v of [ca.bundles, ca.implementations, ca.repos, ca.all_member_authors])
        await expect(page.getByTestId("kpi-clean")).toContainText(fmt(v));
      await expect(page.getByTestId("kpi-mechanisms")).toContainText(String(mech.mechanism_count));
      const contested = mech.mechanisms.filter((m) => m.verification_status === "contested").length;
      await expect(page.getByTestId("kpi-mechanisms").locator('[data-status="contested"]')).toContainText(String(contested));
      // contested is shown before any supported/replicated badge
      const firstBadge = page.getByTestId("kpi-mechanisms").locator(".status-badge").first();
      await expect(firstBadge).toHaveAttribute("data-status", "contested");
      const obs = (await (await request.get("/data/observations.json")).json()) as ObservationsFile;
      const untagged = obs.observations.filter((o) => o.effective_verification_status === null).length;
      expect(untagged).toBe(obs.status_counts.untagged_legacy);
      await expect(page.getByTestId("kpi-untagged")).toHaveText(fmt(untagged));
      await expect(page.getByTestId("kpi-ledger")).toContainText(fmt(obs.total_lines));
      await expect(page.getByTestId("snap-runs")).toHaveText(fmt(s.snapshot.experiment_run_count));
      await expect(page.getByTestId("snap-sha")).toHaveText(s.snapshot.sha256_reuse_rate.toFixed(2));

      // Heavy files stay lazy on the Overview.
      for (const f of ["bundles", "niches", "mutual_pairs", "code_samples"])
        expect(w.requested.some((u) => u.includes(`/data/${f}.json`)), `${f}.json must stay lazy`).toBe(false);

      // Every card carries a UNIT pill; no raw backticks are rendered.
      const cards = page.locator("main .card");
      const nCards = await cards.count();
      expect(nCards).toBeGreaterThanOrEqual(8);
      for (let i = 0; i < nCards; i++) await expect(cards.nth(i).locator(".card__head [data-testid=unit-pill]")).toHaveCount(1);
      expect(await page.locator("main").innerText()).not.toContain("`");

      await expectNoOverflow(page);
      expect(w.errors).toEqual([]);
    });

    test("funnel log/linear toggle, hygiene tiers, click-to-inspect", async ({ page, request }) => {
      const w = watch(page);
      const s = await summary(request);
      await gotoOverview(page);
      const chart = page.getByTestId("funnel-chart");
      await expect(chart).toHaveAttribute("data-scale", "log");
      await expect(page.getByTestId("funnel-row")).toHaveCount(s.funnel.length);
      await page.getByTestId("funnel-scale").getByRole("radio", { name: "Linear" }).click();
      await expect(chart).toHaveAttribute("data-scale", "linear");
      await page.getByTestId("funnel-scale").getByRole("radio", { name: /Log/ }).click();
      await expect(chart).toHaveAttribute("data-scale", "log");

      await page.getByTestId("funnel-row").last().click();
      const insp = page.getByTestId("inspector");
      await expect(insp).toBeVisible();
      await expect(insp).toContainText(fmt(s.funnel[s.funnel.length - 1].repos));
      await page.keyboard.press("Escape");
      await expect(insp).toHaveCount(0);

      const table = page.getByTestId("hygiene-table");
      for (const t of s.hygiene_tiers) await expect(table).toContainText(fmt(t.bundles));
      await expect(table).toContainText(fmt(s.hygiene_tiers.reduce((a, t) => a + t.bundles, 0)));
      await expect(table).toContainText(fmt(s.hygiene_tiers.reduce((a, t) => a + t.repos, 0)));
      expect(w.errors).toEqual([]);
    });

    test("task skew: four metric toggles, sort, 1.0× line, 104.3% never clipped", async ({ page, request }) => {
      const w = watch(page);
      const s = await summary(request);
      await gotoOverview(page);
      const chart = page.getByTestId("skew-chart");
      await expect(page.getByTestId("skew-row")).toHaveCount(s.task_skew.length);
      await expect(page.getByTestId("skew-refline")).toBeAttached();
      await expect(page.getByTestId("skew-reflabel")).toHaveText("1.0×");

      const metrics = ["bundle_enrichment_ratio", "repo_enrichment_ratio", "has_py_rate_pct", "collection_capture_of_py_pct"] as const;
      for (const m of metrics) {
        await page.locator(`[data-testid=skew-metric] [data-value=${m}]`).click();
        await expect(chart).toHaveAttribute("data-metric", m);
        const top = [...s.task_skew].sort((a, b) => b[m] - a[m])[0];
        await expect(page.getByTestId("skew-row").first()).toHaveAttribute("data-tag", top.pipeline_tag);
      }
      // Capture metric: sentence-similarity is 104.3% — axis extends, footnote explains.
      const over = s.task_skew.filter((r) => r.collection_capture_of_py_pct > 100);
      expect(over.map((r) => r.pipeline_tag)).toContain("sentence-similarity");
      await expect(page.getByTestId("skew-reflabel")).toHaveText("100%");
      await expect(page.getByTestId("skew-over100")).toContainText("104.3%");
      await expect(page.locator('[data-testid=skew-row][data-tag="sentence-similarity"]')).toContainText("104.3%");
      // The 104.3% bar ends inside the SVG (not clipped).
      const clip = await page.evaluate(() => {
        const svg = document.querySelector("[data-testid=skew-chart] svg")!.getBoundingClientRect();
        const bar = document.querySelector('[data-tag="sentence-similarity"] rect.bar')!.getBoundingClientRect();
        return { barRight: bar.right, svgRight: svg.right };
      });
      expect(clip.barRight).toBeLessThanOrEqual(clip.svgRight);

      await page.locator("[data-testid=skew-sort] [data-value=volume]").click();
      await expect(chart).toHaveAttribute("data-sort", "volume");
      const biggest = [...s.task_skew].sort((a, b) => b.hub_repos - a.hub_repos)[0];
      await expect(page.getByTestId("skew-row").first()).toHaveAttribute("data-tag", biggest.pipeline_tag);

      await page.getByTestId("skew-row").first().click();
      await expect(page.getByTestId("inspector")).toContainText(biggest.pipeline_tag);
      await page.getByTestId("inspector-backdrop").click({ position: { x: 5, y: 5 } });
      await expect(page.getByTestId("inspector")).toHaveCount(0);
      expect(w.errors).toEqual([]);
    });

    test("alluvial: changed-only default, all flows toggle, no label overlap, inspect", async ({ page, request }) => {
      const w = watch(page);
      const s = await summary(request);
      const flows = s.modality_v1_to_v2_flows;
      const all = flows.reduce((a, f) => a + f.bundles, 0);
      const changed = flows.filter((f) => f.changed);
      const changedN = changed.reduce((a, f) => a + f.bundles, 0);
      await gotoOverview(page);
      const card = page.getByTestId("alluvial");
      await expect(card.getByTestId("unit-pill")).toContainText(`bundles (all ${fmt(all)} L3)`);
      await expect(page.getByTestId("alluvial-chart")).toHaveAttribute("data-mode", "changed");
      await expect(page.getByTestId("alluvial-mode")).toContainText(`${fmt(changedN)} · ${((changedN / all) * 100).toFixed(2)}%`);
      await expect(page.getByTestId("alluvial-ribbon")).toHaveCount(changed.length);
      await expectNoLabelOverlap(page);

      await page.locator("[data-testid=alluvial-mode] [data-value=all]").click();
      await expect(page.getByTestId("alluvial-chart")).toHaveAttribute("data-mode", "all");
      await expect(page.getByTestId("alluvial-ribbon")).toHaveCount(flows.length);
      await expectNoLabelOverlap(page);

      const ribbon = page.getByTestId("alluvial-ribbon").first();
      await ribbon.scrollIntoViewIfNeeded();
      await ribbon.hover();
      await expect(page.locator(".ribbon.is-dim").first()).toBeAttached();
      await ribbon.click();
      await expect(page.getByTestId("inspector")).toBeVisible();
      await page.keyboard.press("Escape");
      await page.locator("[data-testid=alluvial-mode] [data-value=changed]").click();
      await expect(page.getByTestId("alluvial-ribbon")).toHaveCount(changed.length);
      expect(w.errors).toEqual([]);
    });

    test("audit grid shows live JSON values (57.31%, 49.12%, 3,306,406)", async ({ page, request }) => {
      const w = watch(page);
      const s = await summary(request);
      await gotoOverview(page);
      const rb = s.acquisition_audit_ag2.regex_blind_spot;
      await expect(page.getByTestId("meter-missed")).toContainText(`${rb.weight_bearing_missed_pct}%`);
      await expect(page.getByTestId("meter-missed")).toContainText("57.31%");
      await expect(page.getByTestId("meter-unmatched")).toContainText(`${rb.weight_bearing_with_unmatched_pct}%`);
      await expect(page.getByTestId("meter-authorcap")).toContainText(`${s.acquisition_audit_ag2.author_file_cap_suppression.suppressed_pct}%`);
      await expect(page.getByTestId("meter-truncated")).toContainText(`${s.clean_arch_stats.code_truncated_pct}%`);
      await expect(page.getByTestId("provenance-heatmap")).toContainText("49.12%");
      const sum = s.row_provenance.reduce((a, r) => a + r.rows, 0);
      await expect(page.getByTestId("prov-sum")).toHaveText(fmt(sum));
      await expect(page.getByTestId("yearly-bar")).toHaveCount(s.yearly_audit.length);
      await expect(page.getByTestId("yearly-table")).toContainText(fmt(s.yearly_audit[0].epoch_20220302_models));
      await expect(page.getByTestId("audit-collider")).toContainText(`${s.yearly_audit[s.yearly_audit.length - 1].readme_pct_untagged_l0}%`);
      await page.getByTestId("yearly-bar").first().click();
      await expect(page.getByTestId("inspector")).toContainText(fmt(s.yearly_audit[0].total_models));
      await page.keyboard.press("Escape");
      expect(w.errors).toEqual([]);
    });

    test("⌘K palette lazily hydrates, searches entities, opens inspector, preserves scroll & filters", async ({ page, request }) => {
      const w = watch(page);
      const mech = (await (await request.get("/data/mechanisms.json")).json()) as MechanismsFile;
      await gotoOverview(page);
      expect(w.requested.some((u) => u.includes("/data/bundles.json"))).toBe(false);

      // Set a filter and scroll position, then use the palette.
      await page.locator("[data-testid=skew-metric] [data-value=has_py_rate_pct]").click();
      await page.getByTestId("alluvial").scrollIntoViewIfNeeded();
      const y0 = await page.evaluate(() => window.scrollY);

      await page.keyboard.press("ControlOrMeta+k");
      await expect(page.getByTestId("palette")).toBeVisible();
      await expect(page.getByTestId("palette-status")).toContainText("Indexed");
      for (const f of ["bundles", "niches", "mutual_pairs", "code_samples"])
        expect(w.requested.some((u) => u.includes(`/data/${f}.json`)), `${f}.json hydrated by palette`).toBe(true);

      const target = mech.mechanisms.find((m) => m.verification_status === "contested")!;
      await page.getByTestId("palette-input").fill(target.mechanism_id);
      await expect(page.locator('[data-testid=palette-item][data-type="mechanism"]').first()).toBeVisible();
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowUp");
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("palette")).toHaveCount(0);
      const insp = page.getByTestId("inspector");
      await expect(insp).toBeVisible();
      await expect(insp).toContainText(target.name);
      await expect(insp.locator('[data-status="contested"]').first()).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(insp).toHaveCount(0);
      expect(Math.abs((await page.evaluate(() => window.scrollY)) - y0)).toBeLessThanOrEqual(2);
      await expect(page.getByTestId("skew-chart")).toHaveAttribute("data-metric", "has_py_rate_pct");

      // Searches every entity type.
      await page.keyboard.press("/");
      await expect(page.getByTestId("palette")).toBeVisible();
      for (const [q, type] of [
        ["deepseek", "bundle"],
        ["apply_rope", "pair"],
        ["modeling_", "code"],
        ["Phi4MM", "niche"],
        ["DDiTBlock", "observation"],
        ["Ledger", "view"],
      ] as const) {
        await page.getByTestId("palette-input").fill(q);
        await expect(page.locator(`[data-testid=palette-item][data-type="${type}"]`).first()).toBeVisible();
      }
      // Views navigate.
      await page.getByTestId("palette-input").fill("Code Inspector");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/#\/code$/);
      await expect(page.getByTestId("view-code")).toBeVisible();
      expect(w.errors).toEqual([]);
    });

    test("tabs 2–6 render their lazy full views with no overflow", async ({ page }) => {
      const w = watch(page);
      await gotoOverview(page);
      // Phase 2 built tabs 2–3; Phase 3 replaced the 4–6 count previews with full views (slice-vs-corpus figures).
      const slice: Record<string, string> = { niches: "niches-slice", resonance: "pairs-slice", code: "code-slice" };
      for (const id of ["mechanisms", "ledger", "niches", "resonance", "code"]) {
        await page.goto(`/#/${id}`);
        await expect(page.getByTestId(`view-${id}`)).toBeVisible();
        if (slice[id]) await expect(page.getByTestId(slice[id])).toBeVisible();
        await expect(page.getByTestId(`view-${id}`).getByTestId("unit-pill").first()).toBeVisible();
        await expectNoOverflow(page);
      }
      await expect(page.getByTestId("view-ledger")).toHaveCount(0);
      expect(w.errors).toEqual([]);
    });

    test("theme persists and screenshots", async ({ page }) => {
      const w = watch(page);
      await gotoOverview(page);
      if (vpName === "mobile") {
        await page.screenshot({ path: "playwright-report/phase1-overview-mobile.png", fullPage: true });
        await page.getByTestId("nav-open").click();
        await expect(page.getByTestId("rail")).toBeVisible();
        await expect(page.getByTestId("tab-ledger")).toBeVisible();
        await expectNoOverflow(page);
        await page.getByTestId("tab-ledger").click();
        await expect(page).toHaveURL(/#\/ledger$/);
        await expect(page.getByTestId("view-ledger")).toBeVisible();
        await expect(page.getByTestId("rail")).toBeHidden();
      } else {
        await page.screenshot({ path: "playwright-report/phase1-overview-desktop.png", fullPage: true });
        await page.getByTestId("theme-toggle").click();
        await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
        await page.reload();
        await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
        await expect(page.locator("[data-testid=alluvial-chart] svg")).toBeVisible();
        await page.screenshot({ path: "playwright-report/phase1-overview-dark.png", fullPage: true });
        await expectNoOverflow(page);
        await page.getByTestId("theme-toggle").click();
        await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");
      }
      expect(w.errors).toEqual([]);
    });
  });
}
