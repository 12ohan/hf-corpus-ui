import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import type { BundlesFile, CodeSamplesFile, CorpusSummary, MutualPair, MutualPairsFile, Niche, NichesFile } from "../src/types/corpus";

const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
} as const;

const fmt = (n: number) => n.toLocaleString("en-US");

async function getJson<T>(request: APIRequestContext, name: string): Promise<T> {
  return (await (await request.get(`/data/${name}.json`)).json()) as T;
}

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

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/* Independent re-derivations (not imported from app code). */
const nKey = (n: Niche) => `${n.niche_scope}:${n.resolution}:${n.niche_id}`;
const pairHay = (p: MutualPair) =>
  `${p.src_author} ${p.dst_author} ${p.src_example_qualname} ${p.dst_example_qualname} ${p.src_example_repo_id} ${p.dst_example_repo_id}`.toLowerCase();

/** Click the top-most scatter point whose centre is not covered by another mark (a real mouse click). */
async function clickExposedPoint(page: Page, points: Locator): Promise<string> {
  const n = await points.count();
  for (let i = n - 1; i >= 0; i--) {
    const el = points.nth(i);
    if ((await el.getAttribute("data-dim")) === "1") continue;
    await el.scrollIntoViewIfNeeded();
    const box = await el.boundingBox();
    if (!box) continue;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const exposed = await el.evaluate((e, [x, y]) => document.elementFromPoint(x, y) === e, [cx, cy] as const);
    if (!exposed) continue;
    await page.mouse.click(cx, cy);
    return (await el.getAttribute("data-key"))!;
  }
  throw new Error("no exposed scatter point");
}

async function setRange(loc: Locator, v: string) {
  await loc.evaluate((el, val) => {
    const input = el as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, val);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, v);
}

for (const [vpName, viewport] of Object.entries(VIEWPORTS)) {
  test.describe(`Phase 3 @ ${vpName} ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test("niches: 277/2,537 slice, filters & sort, negative separation below the 0 line, scatter click → dossier", async ({ page, request }) => {
      const w = watch(page);
      const d = await getJson<NichesFile>(request, "niches");
      const bundles = await getJson<BundlesFile>(request, "bundles");
      expect(d.exported_count).toBe(d.niches.length);
      await page.goto("/#/niches");
      await expect(page.getByTestId("view-niches")).toHaveAttribute("data-sub", "niches");
      await expect(page.getByTestId("niches-slice-exported")).toHaveText(fmt(d.exported_count));
      await expect(page.getByTestId("niches-slice-total")).toHaveText(fmt(d.total_niches_in_corpus));
      expect([d.exported_count, d.total_niches_in_corpus]).toEqual([277, 2537]);
      await expect(page.getByTestId("niche-count")).toHaveText(`${fmt(d.niches.length)} of ${fmt(d.niches.length)} exported niches`);

      // Scatter: every niche plotted; negatives sit strictly below the zero line (never clamped).
      const points = page.getByTestId("niche-scatter").getByTestId("scatter-point");
      await expect(points).toHaveCount(d.niches.length);
      const neg = d.niches.filter((n) => n.external_separation < 0);
      expect(neg.length).toBe(2);
      await expect(page.getByTestId("niches-negative-count")).toHaveText(String(neg.length));
      await expect(page.getByTestId("scatter-flag")).toHaveCount(neg.length);
      await expect(page.getByTestId("scatter-flag-label")).toContainText(String(Math.min(...neg.map((n) => n.external_separation))));
      const zeroY = Number(await page.getByTestId("scatter-zero").getAttribute("data-y"));
      for (const n of neg) {
        const cy = Number(await page.locator(`[data-testid=scatter-point][data-key="${nKey(n)}"]`).getAttribute("cy"));
        expect(cy, `${nKey(n)} below zero line`).toBeGreaterThan(zeroY);
      }
      const pos = d.niches.find((n) => n.external_separation > 0.1)!;
      expect(Number(await page.locator(`[data-testid=scatter-point][data-key="${nKey(pos)}"]`).getAttribute("cy"))).toBeLessThan(zeroY);

      // Filters: scope chip + resolution + search.
      const scope = "unknown";
      await page.locator(`[data-testid=niche-scope-chip][data-scope="${scope}"]`).click();
      const inScope = d.niches.filter((n) => n.niche_scope === scope);
      await expect(page.getByTestId("niche-count")).toHaveText(`${fmt(inScope.length)} of ${fmt(d.niches.length)} exported niches`);
      await page.locator("[data-testid=niche-resolution] [data-value=fine]").click();
      const fine = inScope.filter((n) => n.resolution === "fine");
      await expect(page.getByTestId("niche-row")).toHaveCount(fine.length);
      await expect(page.locator("[data-testid=niche-scatter] [data-testid=scatter-point][data-dim='0']")).toHaveCount(fine.length);
      await page.getByTestId("niche-reset").click();
      await page.getByTestId("niche-search").fill("Phi4MM");
      const phi = d.niches.filter((n) =>
        `${n.auto_label} ${n.top_classes.join(" ")} ${n.top_features.join(" ")} ${n.exemplar_repos.join(" ")} ${n.medoid_repo_id}`.toLowerCase().includes("phi4mm"),
      );
      await expect(page.getByTestId("niche-count")).toHaveText(`${fmt(phi.length)} of ${fmt(d.niches.length)} exported niches`);
      await page.getByTestId("niche-reset").click();

      // Sort by external_separation ascending → the most negative niche first.
      await page.getByTestId("niche-sort").selectOption("external_separation");
      await page.getByTestId("niche-sort-dir").click();
      const minNiche = [...d.niches].sort((a, b) => a.external_separation - b.external_separation)[0];
      await expect(page.getByTestId("niche-row").first()).toHaveAttribute("data-niche", nKey(minNiche));
      // Table shows 3 decimals; the exact JSON value stays in the tooltip/data attribute and the dossier.
      const minCell = page.getByTestId("niche-row").first().getByTestId("niche-sep-cell");
      await expect(minCell).toHaveText(minNiche.external_separation.toFixed(3));
      await expect(minCell).toHaveAttribute("data-value", String(minNiche.external_separation));
      await expect(minCell).toHaveAttribute("title", `external_separation = ${minNiche.external_separation}`);

      // median_params === null renders as an em dash (focus jump reveals the row).
      const nullN = d.niches.find((n) => n.median_params === null)!;
      await page.goto(`/#/niches?tab=niches&focus=${encodeURIComponent(nKey(nullN))}`);
      const nullRow = page.locator(`[data-testid=niche-row][data-niche="${nKey(nullN)}"]`);
      await expect(nullRow).toHaveClass(/is-focus/);
      await expect(nullRow.getByTestId("niche-params-cell")).toHaveText("—");

      // Real mouse click on an exposed scatter point opens the niche dossier.
      await page.goto("/#/niches");
      await expect(points).toHaveCount(d.niches.length);
      const key = await clickExposedPoint(page, points);
      const insp = page.getByTestId("inspector");
      await expect(insp).toHaveAttribute("data-kind", "niche");
      await expect(page.getByTestId("niche-dossier")).toHaveAttribute("data-niche", key);
      const clicked = d.niches.find((n) => nKey(n) === key)!;
      await expect(page.getByTestId("niche-breakdown-bar").getByTestId("stackbar-seg")).toHaveCount(Object.values(clicked.modality_breakdown).filter((v) => (v ?? 0) > 0).length);
      await page.keyboard.press("Escape");

      // Negative niche dossier + matched medoid → Bundle → Open in tab.
      await page.goto(`/#/niches?tab=niches&focus=${encodeURIComponent(nKey(minNiche))}`);
      await page.locator(`[data-testid=niche-row][data-niche="${nKey(minNiche)}"]`).click();
      await expect(page.getByTestId("niche-negative")).toBeVisible();
      await expect(page.getByTestId("niche-sep")).toHaveText(String(minNiche.external_separation));
      await page.keyboard.press("Escape");
      const bIds = new Set(bundles.bundles.map((b) => b.observed_bundle_id));
      const withMedoid = d.niches.find((n) => bIds.has(n.medoid_bundle_id))!;
      await page.goto(`/#/niches?tab=niches&focus=${encodeURIComponent(nKey(withMedoid))}`);
      await page.locator(`[data-testid=niche-row][data-niche="${nKey(withMedoid)}"]`).click();
      await page.getByTestId("niche-medoid-bundle").click();
      await expect(insp).toHaveAttribute("data-kind", "bundle");
      await expect(insp).toHaveAttribute("data-depth", "2");
      await expect(page.getByTestId("bundle-dossier")).toHaveAttribute("data-bundle", withMedoid.medoid_bundle_id);
      await page.getByTestId("inspector-back").click();
      await page.getByTestId("inspector-open-tab").click();
      await expect(page).toHaveURL(/#\/niches\?tab=niches&focus=/);
      await expect(page.locator(`[data-testid=niche-row][data-niche="${nKey(withMedoid)}"]`)).toHaveClass(/is-focus/);

      await expectNoOverflow(page);
      if (vpName === "desktop") {
        await page.goto("/#/niches");
        await expect(points).toHaveCount(d.niches.length);
        await page.screenshot({ path: "playwright-report/phase3-niches-desktop.png", fullPage: false });
      }
      expect(w.errors).toEqual([]);
    });

    test("bundles: 800/27,999 + selection_note, filters, Y toggle (+1 for zero likes), View Source Code → #/code?sha=", async ({ page, request }) => {
      const w = watch(page);
      const d = await getJson<BundlesFile>(request, "bundles");
      const code = await getJson<CodeSamplesFile>(request, "code_samples");
      const summary = await getJson<CorpusSummary>(request, "corpus_summary");
      const shas = new Set(code.samples.map((c) => c.file_sha256));
      const withCode = d.bundles.filter((b) => shas.has(b.primary_file_sha256));
      expect(withCode.length).toBe(61);
      expect([d.exported_count, d.total_clean_arch_bundles]).toEqual([800, 27999]);

      await page.goto("/#/niches?tab=bundles");
      await expect(page.getByTestId("view-niches")).toHaveAttribute("data-sub", "bundles");
      await expect(page.getByTestId("subtab-bundles")).toHaveAttribute("aria-selected", "true");
      await expect(page.getByTestId("bundles-slice-exported")).toHaveText(fmt(d.exported_count));
      await expect(page.getByTestId("bundles-slice-total")).toHaveText(fmt(d.total_clean_arch_bundles));
      await expect(page.getByTestId("bundles-selection-note")).toContainText(d.selection_note);
      await expect(page.getByTestId("bundles-with-code")).toHaveText(fmt(withCode.length));
      await expect(page.getByTestId("bundles-slice-card")).toContainText(`${summary.clean_arch_stats.code_truncated_pct}%`);

      // Scatter + Y toggle.
      const pts = page.getByTestId("bundle-scatter").getByTestId("scatter-point");
      await expect(pts).toHaveCount(d.bundles.length);
      const anyB = d.bundles[0];
      await expect(page.locator(`[data-testid=scatter-point][data-key="${anyB.observed_bundle_id}"]`)).toHaveAttribute("data-y", String(anyB.ast_novelty_frac));
      await page.locator("[data-testid=bundle-y] [data-value=likes]").click();
      const zero = d.bundles.filter((b) => b.max_likes === 0).length;
      expect(zero).toBe(130);
      await expect(page.getByTestId("bundles-zero-likes")).toHaveText(fmt(zero));
      await expect(page.locator("[data-testid=bundle-scatter] [data-testid=scatter-point][data-y='0']")).toHaveCount(zero);
      await expect(page.locator(`[data-testid=scatter-point][data-key="${anyB.observed_bundle_id}"]`)).toHaveAttribute("data-y", String(Math.log10(anyB.max_likes + 1)));
      await expect(page.getByTestId("bundle-scatter-card")).toContainText("log₁₀(max_likes + 1)");

      // Filters: flag toggle, fit_status, scope chip.
      await page.locator('[data-testid=bundle-flag][data-flag="has_custom_kernel"]').click();
      const kern = d.bundles.filter((b) => b.has_custom_kernel);
      await expect(page.getByTestId("bundle-count")).toHaveText(`${fmt(kern.length)} of ${fmt(d.bundles.length)} exported bundles`);
      await page.getByTestId("bundle-fit").selectOption("established_niche");
      const kernFit = kern.filter((b) => b.fit_status === "established_niche");
      await expect(page.getByTestId("bundle-count")).toHaveText(`${fmt(kernFit.length)} of ${fmt(d.bundles.length)} exported bundles`);
      await expect(page.locator("[data-testid=bundle-scatter] [data-testid=scatter-point][data-dim='0']")).toHaveCount(kernFit.length);
      await page.getByTestId("bundle-reset").click();
      await page.locator('[data-testid=bundle-scope-chip][data-scope="audio_speech"]').click();
      await page.locator('[data-testid=bundle-flag][data-flag="modality_changed"]').click();
      const am = d.bundles.filter((b) => b.v2_modality_scope === "audio_speech" && b.modality_changed);
      await expect(page.getByTestId("bundle-count")).toHaveText(`${fmt(am.length)} of ${fmt(d.bundles.length)} exported bundles`);
      await page.getByTestId("bundle-reset").click();
      await page.getByTestId("bundle-search").fill("MoEGate");
      const moe = d.bundles.filter((b) =>
        `${b.representative_repo_id} ${b.representative_author} ${b.model_type ?? ""} ${b.pipeline_tag ?? ""} ${b.added_classes.join(" ")} ${b.rare_config_keys.join(" ")} ${b.nearest_baseline_file} ${b.observed_bundle_id}`
          .toLowerCase()
          .includes("moegate"),
      );
      expect(moe.length).toBeGreaterThan(0);
      await expect(page.getByTestId("bundle-row")).toHaveCount(Math.min(moe.length, 50));
      await page.getByTestId("bundle-reset").click();

      // ?focus=<bundle_id> (no tab) opens Bundles and reveals a row beyond the first page.
      const lastByLikes = [...d.bundles].sort((a, b) => a.max_likes - b.max_likes || b.observed_bundle_id.localeCompare(a.observed_bundle_id))[0];
      await page.goto(`/#/niches?focus=${lastByLikes.observed_bundle_id}`);
      await expect(page.getByTestId("view-niches")).toHaveAttribute("data-sub", "bundles");
      await expect(page.locator(`[data-testid=bundle-row][data-bundle="${lastByLikes.observed_bundle_id}"]`)).toHaveClass(/is-focus/);
      await expect(page.locator(`[data-testid=scatter-point][data-key="${lastByLikes.observed_bundle_id}"]`)).toHaveClass(/is-focus/);

      // Scatter click → upgraded bundle dossier.
      await page.goto("/#/niches?tab=bundles");
      await expect(pts).toHaveCount(d.bundles.length);
      const bk = await clickExposedPoint(page, pts);
      await expect(page.getByTestId("inspector")).toHaveAttribute("data-kind", "bundle");
      await expect(page.getByTestId("bundle-dossier")).toHaveAttribute("data-bundle", bk);
      await page.keyboard.press("Escape");

      // List "View Source Code" → #/code?sha=<sha>.
      const row = page.locator("[data-testid=bundle-row][data-has-code='1']").first();
      const sha = (await row.getByTestId("view-source").getAttribute("data-sha"))!;
      expect(shas.has(sha)).toBe(true);
      if (vpName === "desktop") await page.screenshot({ path: "playwright-report/phase3-bundles-desktop.png", fullPage: false });
      await row.getByTestId("view-source").click();
      await expect(page).toHaveURL(new RegExp(`#/code\\?sha=${sha}$`));
      await expect(page.getByTestId("code-main")).toHaveAttribute("data-sha", sha);
      await expect(page.getByTestId("inspector")).toHaveCount(0);

      // Dossier "View Source Code" closes the drawer and jumps too.
      const b2 = withCode[withCode.length - 1];
      await page.goto(`/#/niches?tab=bundles&focus=${b2.observed_bundle_id}`);
      await page.locator(`[data-testid=bundle-row][data-bundle="${b2.observed_bundle_id}"]`).click();
      await page.getByTestId("bundle-source").getByTestId("view-source").click();
      await expect(page).toHaveURL(new RegExp(`#/code\\?sha=${b2.primary_file_sha256}$`));
      await expect(page.getByTestId("inspector")).toHaveCount(0);
      await expectNoOverflow(page);
      expect(w.errors).toEqual([]);
    });

    test("resonance: 270/110,991, filters (cross, slice, sim, search), SVG network, side-by-side panel", async ({ page, request }) => {
      const w = watch(page);
      const d = await getJson<MutualPairsFile>(request, "mutual_pairs");
      const bundles = await getJson<BundlesFile>(request, "bundles");
      expect([d.exported_count, d.total_component_mutual_pairs]).toEqual([270, 110991]);
      const authors = new Set(d.pairs.flatMap((p) => [p.src_author, p.dst_author]));
      await page.goto("/#/resonance");
      await expect(page.getByTestId("view-resonance")).toBeVisible();
      await expect(page.getByTestId("pairs-slice-exported")).toHaveText(fmt(d.exported_count));
      await expect(page.getByTestId("pairs-slice-total")).toHaveText(fmt(d.total_component_mutual_pairs));
      const cross = d.pairs.filter((p) => p.is_cross_modality);
      expect(cross.length).toBe(150);
      await expect(page.getByTestId("pairs-cross-count")).toHaveText(fmt(cross.length));
      await expect(page.getByTestId("pairs-authors")).toHaveText(fmt(authors.size));

      // SVG: one chord per pair, one node per author, non-overlapping hub labels.
      await expect(page.getByTestId("res-chord")).toHaveCount(d.pairs.length);
      await expect(page.getByTestId("res-node")).toHaveCount(authors.size);
      const labels = page.getByTestId("res-label");
      expect(await labels.count()).toBeGreaterThan(3);
      const boxes = (await labels.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()))) as Box[];
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(overlaps(boxes[i], boxes[j]), `labels ${i}/${j} overlap`).toBe(false);
      const netBox = (await page.getByTestId("res-network").boundingBox())!;
      for (const b of boxes) expect(b.x >= netBox.x - 1 && b.x + b.width <= netBox.x + netBox.width + 1).toBe(true);

      // Filters.
      await page.locator("[data-testid=pair-mode] [data-value=cross]").click();
      await expect(page.getByTestId("res-chord")).toHaveCount(cross.length);
      await expect(page.getByTestId("pair-count")).toHaveText(`${fmt(cross.length)} of ${fmt(d.pairs.length)} exported pairs`);
      await page.locator('[data-testid=pair-slice][data-slice="compute_kernel"]').click();
      const ck = cross.filter((p) => p.scope_role_slice === "compute_kernel");
      await expect(page.getByTestId("res-chord")).toHaveCount(ck.length);
      await page.getByTestId("pair-reset").click();
      await expect(page.getByTestId("pair-sim-slider")).toHaveAttribute("min", "0.6");
      await setRange(page.getByTestId("pair-sim-slider"), "0.99");
      const hi = d.pairs.filter((p) => p.sim >= 0.99);
      await expect(page.getByTestId("pair-sim-value")).toHaveText("0.990");
      await expect(page.getByTestId("res-chord")).toHaveCount(hi.length);
      await page.getByTestId("pair-reset").click();
      await page.getByTestId("pair-search").fill("yongchanghao");
      const yc = d.pairs.filter((p) => pairHay(p).includes("yongchanghao"));
      await expect(page.getByTestId("res-chord")).toHaveCount(yc.length);
      await expect(page.getByTestId("pair-count")).toHaveText(`${fmt(yc.length)} of ${fmt(d.pairs.length)} exported pairs`);
      await page.getByTestId("pair-reset").click();

      // Chord click → pinned side-by-side panel.
      await expect(page.getByTestId("pair-panel")).toHaveAttribute("data-state", "empty");
      const hit = page.getByTestId("res-chord-hit").first();
      const idx = Number(await hit.getAttribute("data-pair"));
      await hit.dispatchEvent("click");
      const panel = page.getByTestId("pair-panel");
      await expect(panel).toHaveAttribute("data-state", "pinned");
      await expect(panel).toHaveAttribute("data-pair", String(idx));
      await expect(page.locator(`[data-testid=res-chord][data-pair="${idx}"]`)).toHaveClass(/is-selected/);
      const p = d.pairs[idx];
      await expect(page.getByTestId("pair-src-qualname")).toHaveText(p.src_example_qualname);
      await expect(page.getByTestId("pair-dst-qualname")).toHaveText(p.dst_example_qualname);
      await expect(page.getByTestId("pair-sim")).toHaveText(String(p.sim));
      await expect(page.getByTestId("pair-overlap")).toHaveText(String(p.evidence_overlap));
      await expect(page.getByTestId("pair-rank")).toHaveText(String(p.mutual_rank));
      await expect(page.getByTestId("pair-src")).toContainText(p.src_example_repo_id);
      await expect(page.getByTestId("pair-dst")).toContainText(p.dst_author);

      // Table row click pins too.
      const firstRow = page.getByTestId("pair-row").first();
      const rIdx = (await firstRow.getAttribute("data-pair"))!;
      await firstRow.click();
      await page.mouse.move(0, 0);
      await expect(panel).toHaveAttribute("data-pair", rIdx);
      await expect(panel).toHaveAttribute("data-state", "pinned");

      // Empty known_modalities → unknown; focus deep-link.
      const emptyIdx = d.pairs.findIndex((x) => x.dst_known_modalities.length === 0);
      await page.goto(`/#/resonance?focus=${emptyIdx}`);
      await expect(page.getByTestId("pair-panel")).toHaveAttribute("data-pair", String(emptyIdx));
      await expect(page.getByTestId("pair-dst")).toContainText("unknown");
      await expect(page.getByTestId("pair-dst")).toContainText("no known modality");
      await expect(page.locator(`[data-testid=pair-row][data-pair="${emptyIdx}"]`)).toHaveClass(/is-focus/);

      // Bundle link when a side's repo is in the curated bundle slice.
      const bRepos = new Set(bundles.bundles.map((b) => b.representative_repo_id));
      const mIdx = d.pairs.findIndex((x) => bRepos.has(x.src_example_repo_id) || bRepos.has(x.dst_example_repo_id));
      await page.goto(`/#/resonance?focus=${mIdx}`);
      await expect(page.getByTestId("pair-panel")).toHaveAttribute("data-pair", String(mIdx));
      await page.getByTestId("pair-bundle-link").first().click();
      await expect(page.getByTestId("inspector")).toHaveAttribute("data-kind", "bundle");
      await page.keyboard.press("Escape");

      await expectNoOverflow(page);
      if (vpName === "desktop") {
        await page.goto("/#/resonance");
        await page.getByTestId("res-chord-hit").nth(3).dispatchEvent("click");
        await page.getByTestId("res-network").scrollIntoViewIfNeeded();
        await page.screenshot({ path: "playwright-report/phase3-resonance-desktop.png", fullPage: false });
      }
      expect(w.errors).toEqual([]);
    });

    test("code inspector: 45 files, highlighting, outline jump, in-file search, truncation notice, Inspect Bundle", async ({ page, request }) => {
      const w = watch(page);
      const d = await getJson<CodeSamplesFile>(request, "code_samples");
      const bundles = await getJson<BundlesFile>(request, "bundles");
      const summary = await getJson<CorpusSummary>(request, "corpus_summary");
      expect(d.samples.length).toBe(45);
      const bIds = new Set(bundles.bundles.map((b) => b.observed_bundle_id));
      expect(d.samples.filter((s) => bIds.has(s.bundle_id)).length).toBe(45);
      expect(d.samples.filter((s) => s.truncated_for_preview).length).toBe(43);

      await page.goto("/#/code");
      await expect(page.getByTestId("view-code")).toBeVisible();
      await expect(page.getByTestId("code-slice-exported")).toHaveText(fmt(d.exported_count));
      await expect(page.getByTestId("code-slice-total")).toHaveText(fmt(summary.snapshot.unique_code_files));
      if (vpName === "mobile") {
        await expect(page.getByTestId("code-picker")).toHaveCount(0);
        await page.getByTestId("code-picker-toggle").click();
      }
      await expect(page.getByTestId("code-file")).toHaveCount(d.samples.length);
      await expect(page.getByTestId("code-file-count")).toHaveText(`${d.samples.length} of ${d.samples.length} files`);
      await page.getByTestId("code-modality").selectOption("multimodal_vlm");
      await expect(page.getByTestId("code-file")).toHaveCount(d.samples.filter((s) => s.modality === "multimodal_vlm").length);
      await page.getByTestId("code-modality").selectOption("");

      // Pick a file from the sidebar → hash updates; picker collapses on mobile.
      const pickS = d.samples[2];
      await page.locator(`[data-testid=code-file][data-sha="${pickS.file_sha256}"]`).click();
      await expect(page).toHaveURL(new RegExp(`#/code\\?sha=${pickS.file_sha256}$`));
      await expect(page.getByTestId("code-main")).toHaveAttribute("data-sha", pickS.file_sha256);
      if (vpName === "mobile") await expect(page.getByTestId("code-picker")).toHaveCount(0);

      // Truncated file with symbols past the preview.
      const findDefs = (src: string, name: string, kind: "class" | "def") => {
        const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const re = kind === "class" ? new RegExp(`^\\s*class\\s+${esc}\\b`) : new RegExp(`^\\s*(?:async\\s+)?def\\s+${esc}\\b`);
        return src.split("\n").flatMap((l, i) => (re.test(l) ? [i + 1] : []));
      };
      const s = d.samples.find((x) => x.truncated_for_preview && x.added_classes.some((c) => !findDefs(x.source_text, c, "class").length))!;
      await page.goto(`/#/code?focus=${s.file_sha256}`);
      await expect(page.getByTestId("code-main")).toHaveAttribute("data-sha", s.file_sha256);
      await expect(page.getByTestId("code-filename")).toHaveText(s.canonical_rfilename);
      await expect(page.getByTestId("code-baseline")).toHaveText(s.nearest_baseline_file);
      await expect(page.getByTestId("code-sim")).toHaveAttribute("data-value", String(s.baseline_similarity));
      await expect(page.getByTestId("code-sha")).toHaveText(s.file_sha256);
      const trunc = page.getByTestId("code-trunc");
      await expect(trunc).toHaveAttribute("data-truncated", "1");
      // The export's UI trailer is not source: bytes/lines are measured without it (Round 2 fix).
      const MARKER = "\n# ... [truncated for static UI preview] ...\n";
      const shown = s.source_text.endsWith(MARKER) ? s.source_text.slice(0, -MARKER.length) : s.source_text;
      const body = shown.endsWith("\n") ? shown.slice(0, -1) : shown;
      const previewBytes = new TextEncoder().encode(shown).length;
      await expect(trunc).toContainText(`${fmt(previewBytes)} of ${fmt(s.bytes)} bytes`);
      await expect(trunc).toContainText(fmt(s.loc));
      await expect(trunc).toContainText(`first ${fmt(body.split("\n").length)} lines`);
      await expect(page.getByTestId("code-viewer")).toHaveAttribute("data-lines", String(body.split("\n").length));
      await expect(page.getByTestId("code-imports").locator(".chip")).toHaveCount(s.imports.length);

      // Syntax highlighting.
      const viewer = page.getByTestId("code-scroll");
      for (const cls of ["tk-kw", "tk-str", "tk-com", "tk-def", "tk-cls"]) expect(await viewer.locator(`.${cls}`).count(), cls).toBeGreaterThan(0);
      await expect(viewer.locator(".tk-kw", { hasText: /^import$/ }).first()).toBeVisible();

      // Outline: found symbols are buttons; the rest are badged "past preview".
      const syms = [
        ...s.added_classes.map((c) => findDefs(s.source_text, c, "class").length > 0),
        ...s.added_methods.map((m) => findDefs(s.source_text, m, "def").length > 0),
        ...s.top_level_functions.map((f) => findDefs(s.source_text, f, "def").length > 0),
      ];
      await expect(page.getByTestId("code-symbol")).toHaveCount(syms.filter(Boolean).length);
      await expect(page.getByTestId("code-symbol-missing")).toHaveCount(syms.filter((x) => !x).length);
      await expect(page.getByTestId("code-symbol-missing").first()).toContainText("past preview");

      // Jump to the last-defined class in the preview.
      const found = s.added_classes.map((c) => ({ c, l: findDefs(s.source_text, c, "class")[0] })).filter((x) => x.l);
      const last = found.sort((a, b) => b.l - a.l)[0];
      await page.locator(`[data-testid=code-symbol][data-symbol="${last.c}"]`).first().click();
      const target = viewer.locator(".cl.is-target");
      await expect(target).toHaveAttribute("data-line", String(last.l));
      const [tb, vb] = [(await target.boundingBox())!, (await viewer.boundingBox())!];
      expect(tb.y >= vb.y && tb.y + tb.height <= vb.y + vb.height, "target line scrolled into view").toBe(true);
      await expect(target).toContainText(`class ${last.c}`);

      // In-file search with count + prev/next.
      const needle = "self.";
      const total = body.split("\n").reduce((a, l) => a + (l.toLowerCase().split(needle).length - 1), 0);
      await page.getByTestId("code-search").fill(needle);
      await expect(page.getByTestId("code-search-count")).toHaveText(`1 / ${fmt(total)}`);
      await page.getByTestId("code-search-next").click();
      await expect(page.getByTestId("code-search-count")).toHaveText(`2 / ${fmt(total)}`);
      await page.getByTestId("code-search-prev").click();
      await page.getByTestId("code-search-prev").click();
      await expect(page.getByTestId("code-search-count")).toHaveText(`${fmt(total)} / ${fmt(total)}`);
      await expect(viewer.getByTestId("code-match-current").first()).toBeVisible();
      await page.getByTestId("code-search").fill("zz_no_such_token_zz");
      await expect(page.getByTestId("code-search-count")).toHaveText("0 matches");
      await page.getByTestId("code-search").fill("");

      // A complete (non-truncated) file says so.
      const full = d.samples.find((x) => !x.truncated_for_preview)!;
      await page.goto(`/#/code?sha=${full.file_sha256}`);
      await expect(page.getByTestId("code-trunc")).toHaveAttribute("data-truncated", "0");
      await expect(page.getByTestId("code-trunc")).toContainText("Complete file");

      // Inspect Bundle (bundle_id) → dossier → Open in tab → Bundles row focused.
      await page.goto(`/#/code?sha=${s.file_sha256}`);
      await page.getByTestId("code-inspect-bundle").click();
      const insp = page.getByTestId("inspector");
      await expect(insp).toHaveAttribute("data-kind", "bundle");
      await expect(page.getByTestId("bundle-dossier")).toHaveAttribute("data-bundle", s.bundle_id);
      if (vpName === "desktop") {
        await page.keyboard.press("Escape");
        await page.getByTestId("code-search").fill("class ");
        await page.screenshot({ path: "playwright-report/phase3-code-desktop.png", fullPage: false });
        await page.getByTestId("code-search").fill("");
        await page.getByTestId("code-inspect-bundle").click();
      }
      await page.getByTestId("inspector-open-tab").click();
      await expect(page).toHaveURL(new RegExp(`#/niches\\?tab=bundles&focus=${s.bundle_id}$`));
      await expect(page.locator(`[data-testid=bundle-row][data-bundle="${s.bundle_id}"]`)).toHaveClass(/is-focus/);

      if (vpName === "mobile") {
        await page.goto(`/#/code?sha=${s.file_sha256}`);
        await expect(page.getByTestId("code-main")).toBeVisible();
        await page.screenshot({ path: "playwright-report/phase3-code-mobile.png", fullPage: false });
      }
      await expectNoOverflow(page);
      expect(w.errors).toEqual([]);
    });

    test("cross-links: palette pair/code → inspector → Open in tab; all Phase 3 views overflow-free in dark mode", async ({ page, request }) => {
      const w = watch(page);
      const pairs = await getJson<MutualPairsFile>(request, "mutual_pairs");
      await page.goto("/#/overview");
      await expect(page.getByTestId("view-overview")).toBeVisible();
      await page.keyboard.press("ControlOrMeta+k");
      await expect(page.getByTestId("palette-status")).toContainText("Indexed");
      await page.getByTestId("palette-input").fill("apply_rope");
      await page.locator('[data-testid=palette-item][data-type="pair"]').first().click();
      const insp = page.getByTestId("inspector");
      await expect(insp).toHaveAttribute("data-kind", "pair");
      const idx = Number(await insp.getByTestId("pair-panel").getAttribute("data-pair"));
      expect(pairs.pairs[idx].src_example_qualname.includes("apply_rope") || pairs.pairs[idx].dst_example_qualname.includes("apply_rope")).toBe(true);
      await page.getByTestId("inspector-open-tab").click();
      await expect(page).toHaveURL(new RegExp(`#/resonance\\?focus=${idx}$`));
      await expect(page.locator(`[data-testid=pair-row][data-pair="${idx}"]`)).toHaveClass(/is-focus/);

      await page.keyboard.press("ControlOrMeta+k");
      await page.getByTestId("palette-input").fill("modeling_");
      await page.locator('[data-testid=palette-item][data-type="code"]').first().click();
      await expect(insp).toHaveAttribute("data-kind", "code_sample");
      await insp.getByTestId("view-source").click();
      await expect(page).toHaveURL(/#\/code\?sha=[0-9a-f]{64}$/);
      await expect(insp).toHaveCount(0);

      await page.getByTestId(vpName === "mobile" ? "nav-open" : "theme-toggle").click();
      if (vpName === "mobile") await page.getByTestId("theme-toggle").click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      for (const h of ["#/niches", "#/niches?tab=bundles", "#/resonance", "#/code"]) {
        await page.goto(`/${h}`);
        await expect(page.locator(".loading")).toHaveCount(0);
        await expectNoOverflow(page);
      }
      expect(w.errors).toEqual([]);
    });
  });
}
