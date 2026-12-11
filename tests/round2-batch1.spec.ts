import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type {
  Bundle,
  BundlesFile,
  CodeSamplesFile,
  CorpusSummary,
  MechanismsFile,
  MutualPair,
  MutualPairsFile,
  Niche,
  NichesFile,
  Observation,
  ObservationsFile,
} from "../src/types/corpus";

const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
} as const;

const fmt = (n: number) => n.toLocaleString("en-US");
const pct2 = (n: number) => `${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;

async function getJson<T>(request: APIRequestContext, name: string): Promise<T> {
  return (await (await request.get(`/data/${name}.json`)).json()) as T;
}

function watch(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console: ${m.text()}`);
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

/* ─────────── Independent re-derivations from the JSON (never imported from app code) ─────────── */

/** Backticked stage identifier, e.g. `model_facts`, `.py`. */
const stageId = (label: string) => /`([^`]+)`/.exec(label)?.[1] ?? label;
/** Funnel transitions that are subset relations (selection definitions; the JSON has counts only). */
const NESTED_EDGES = new Set(["model_facts→.py", "repo_code_map→fetch_status='ok'", "fetch_status='ok'→clean_arch"]);

type Mod = "cross" | "unknown" | "same" | "overlap";
function modality(p: MutualPair): Mod {
  if (p.is_cross_modality) return "cross";
  const a = p.src_known_modalities;
  const b = p.dst_known_modalities;
  if (!a.length || !b.length) return "unknown";
  const sa = [...new Set(a)].sort().join("|");
  const sb = [...new Set(b)].sort().join("|");
  if (sa === sb) return "same";
  return a.some((m) => b.includes(m)) ? "overlap" : "unknown";
}

function errataSet(d: ObservationsFile): Set<string> {
  const ids = new Set<string>();
  for (const o of d.observations) {
    const s = o.effective_verification_status;
    if (s === "contested" || s === "refuted" || /errat/i.test(o.reviewer)) ids.add(o.obs_id);
  }
  for (const e of d.events) if (/errat/i.test(e.reviewer)) ids.add(e.target_obs_id);
  return ids;
}

const obsRefs = (d: ObservationsFile, b: Bundle) =>
  d.observations.filter((o) => o.bundle_ids.includes(b.observed_bundle_id) || o.repo_ids.includes(b.representative_repo_id));
const mechRefs = (d: MechanismsFile, b: Bundle) =>
  d.mechanisms.filter(
    (m) => m.verified_repo_examples.includes(b.representative_repo_id) || m.learned_parameter_observations.some((l) => l.repo_id === b.representative_repo_id),
  );

const MARKER = "\n# ... [truncated for static UI preview] ...\n";

async function openBundle(page: Page, b: Bundle) {
  await page.goto(`/#/niches?tab=bundles&focus=${b.observed_bundle_id}`);
  const row = page.locator(`[data-testid=bundle-row][data-bundle="${b.observed_bundle_id}"]`);
  await expect(row).toHaveClass(/is-focus/);
  await row.click();
  const insp = page.getByTestId("inspector");
  await expect(insp.getByTestId("bundle-dossier")).toHaveAttribute("data-bundle", b.observed_bundle_id);
  return insp;
}

for (const [vpName, viewport] of Object.entries(VIEWPORTS)) {
  test.describe(`Round 2 · Batch 1 @ ${vpName} ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test("P0-1 funnel: only nested steps show retention (2 decimals); non-nested steps say so in row, tooltip, inspector, footnote", async ({ page, request }) => {
      const errors = watch(page);
      const s = await getJson<CorpusSummary>(request, "corpus_summary");
      const f = s.funnel;
      const nested = f.map((st, i) => (i === 0 ? null : NESTED_EDGES.has(`${stageId(f[i - 1].stage)}→${stageId(st.stage)}`)));
      expect(nested.filter((x) => x === false).length, "the export has non-nested steps").toBeGreaterThan(0);

      await page.goto("/#/overview");
      const rows = page.getByTestId("funnel-row");
      await expect(rows).toHaveCount(f.length);
      for (let i = 1; i < f.length; i++) {
        const row = rows.nth(i);
        await expect(row).toHaveAttribute("data-nested", nested[i] ? "1" : "0");
        const step = row.getByTestId("funnel-step");
        if (nested[i]) await expect(step).toHaveText(new RegExp(`↓${pct2((f[i].repos / f[i - 1].repos) * 100).replace(".", "\\.")}$`));
        else {
          await expect(step).toHaveText(/non-nested/);
          await expect(step).not.toContainText("↓");
        }
      }
      await expect(rows.first().getByTestId("funnel-step")).toHaveCount(0);

      // Footnote lists the nested steps and explains each non-nested one (config_only_arch count from hygiene_tiers).
      const nestedList = nested.flatMap((x, i) => (x ? [`${i}→${i + 1}`] : [])).join(", ");
      await expect(page.getByTestId("funnel-nested-list")).toHaveText(nestedList);
      await expect(page.getByTestId("funnel-nonnested-note")).toHaveCount(nested.filter((x) => x === false).length);
      const configOnly = s.hygiene_tiers.find((t) => t.tier === "config_only_arch")!;
      await expect(page.locator("#funnel")).toContainText(`${fmt(configOnly.repos)} config_only_arch repos`);

      const firstNon = nested.findIndex((x) => x === false);
      if (vpName === "desktop") {
        await rows.nth(firstNon).hover();
        await expect(page.getByTestId("funnel-tt-retention")).toHaveText("— (non-nested)");
        const tipText = await page.getByTestId("tooltip").innerText();
        expect(tipText.match(/— \(non-nested\)/g)?.length, "retention and dropped both dashed").toBe(2);
      }

      // Inspector: non-nested → dashes + callout; nested → 2-decimal retention of the previous count.
      await rows.nth(firstNon).click();
      const insp = page.getByTestId("inspector");
      await expect(insp.getByTestId("funnel-retention")).toHaveText("— (non-nested)");
      await expect(insp.getByTestId("funnel-dropped")).toHaveText("— (non-nested)");
      await expect(insp.getByTestId("funnel-nonnested-callout")).toContainText(`Stage ${firstNon}→${firstNon + 1} is not nested`);
      await page.keyboard.press("Escape");
      const lastNested = nested.lastIndexOf(true);
      await rows.nth(lastNested).click();
      await expect(insp.getByTestId("funnel-retention")).toHaveText(
        `${pct2((f[lastNested].repos / f[lastNested - 1].repos) * 100)} of ${fmt(f[lastNested - 1].repos)}`,
      );
      await expect(insp).toContainText(fmt(f[lastNested - 1].repos - f[lastNested].repos));
      await page.keyboard.press("Escape");
      await expectNoOverflow(page);
      expect(errors).toEqual([]);
    });

    test("P0-2 resonance: four-state modality (pair #150 unknown) in panel, table, tooltip and legend", async ({ page, request }) => {
      const errors = watch(page);
      const d = await getJson<MutualPairsFile>(request, "mutual_pairs");
      const mods = d.pairs.map(modality);
      const counts = (k: Mod) => mods.filter((m) => m === k).length;
      const top = d.pairs.map((_, i) => i).sort((a, b) => d.pairs[b].sim - d.pairs[a].sim || d.pairs[a].mutual_rank - d.pairs[b].mutual_rank || a - b);
      const target = 150;
      expect(mods[target]).toBe("unknown");
      expect(d.pairs[target].is_cross_modality).toBe(false);

      await page.goto(`/#/resonance?focus=${target}`);
      const panel = page.getByTestId("pair-panel").first();
      await expect(panel).toHaveAttribute("data-pair", String(target));
      await expect(panel.getByTestId("pair-cross")).toHaveAttribute("data-modality", "unknown");
      await expect(panel.getByTestId("pair-cross")).toHaveText("modality unknown");

      // Legend counts per state.
      for (const k of ["cross", "overlap", "same", "unknown"] as const)
        await expect(page.locator(`[data-testid=pair-modality-legend] [data-modality=${k}]`)).toHaveAttribute("data-count", String(counts(k)));
      expect(counts("unknown") + counts("overlap") + counts("same") + counts("cross")).toBe(d.pairs.length);

      // Table rows (first page, in sim order) carry the derived state; #150 says unknown.
      const rowMods = await page.getByTestId("pair-row").evaluateAll((els) =>
        els.map((e) => [Number(e.getAttribute("data-pair")), e.querySelector("[data-testid=pair-row-modality]")?.getAttribute("data-modality")] as const),
      );
      expect(rowMods.length).toBeGreaterThan(0);
      for (const [i, m] of rowMods) expect(m, `pair #${i}`).toBe(mods[i]);
      expect(rowMods.map(([i]) => i).slice(0, 3)).toEqual(top.slice(0, 3));
      await expect(page.locator(`[data-testid=pair-row][data-pair="${target}"] [data-testid=pair-row-modality]`)).toHaveText("unknown");

      if (vpName === "desktop") {
        // Hover a point on chord #150's own stroke that no other mark covers (the bbox centre of a curve is off the path).
        const chord = page.locator(`[data-testid=res-chord-hit][data-pair="${target}"]`).first();
        await chord.scrollIntoViewIfNeeded();
        const pt = await chord.evaluate((el) => {
          const path = el as SVGPathElement;
          const len = path.getTotalLength();
          const ctm = path.getScreenCTM()!;
          for (let k = 1; k < 40; k++) {
            const a = path.getPointAtLength((len * k) / 40);
            const q = new DOMPoint(a.x, a.y).matrixTransform(ctm);
            if (document.elementFromPoint(q.x, q.y) === path) return { x: q.x, y: q.y };
          }
          return null;
        });
        expect(pt, "an uncovered point on chord #150").not.toBeNull();
        await page.mouse.move(pt!.x, pt!.y);
        await expect(page.getByTestId("chord-tip-modality")).toHaveText("modality unknown");
      }
      await expectNoOverflow(page);
      expect(errors).toEqual([]);
    });

    test("P0-3 bundle reverse links: obs via bundle_ids OR repo_ids, mechanisms via verified repos OR LPO, errata flagged", async ({ page, request }) => {
      test.setTimeout(60_000);
      const errors = watch(page);
      const bundles = await getJson<BundlesFile>(request, "bundles");
      const obs = await getJson<ObservationsFile>(request, "observations");
      const mech = await getJson<MechanismsFile>(request, "mechanisms");
      const errata = errataSet(obs);

      // Across the export the repo-based rule surfaces links the bundle_id rule dropped.
      const added = bundles.bundles.reduce((a, b) => a + obsRefs(obs, b).filter((o) => !o.bundle_ids.includes(b.observed_bundle_id)).length, 0);
      expect(added).toBeGreaterThan(0);

      for (const repo of ["KRAFTON/Raon-1-nano", "arcee-ai/AFM-4.5B-Base-KDA-NoPE"]) {
        const b = bundles.bundles.find((x) => x.representative_repo_id === repo)!;
        expect(b, repo).toBeTruthy();
        const os = obsRefs(obs, b);
        const ms = mechRefs(mech, b);
        const viaRepoErrata = os.filter((o) => !o.bundle_ids.includes(b.observed_bundle_id) && errata.has(o.obs_id));
        expect(viaRepoErrata.length, `${repo} has errata links only reachable via repo_ids`).toBeGreaterThan(0);

        const insp = await openBundle(page, b);
        const refs = insp.getByTestId("bundle-refs");
        const shownObs = await refs.getByTestId("xlink-obs").evaluateAll((els) => els.map((e) => e.getAttribute("data-obs")));
        expect(new Set(shownObs)).toEqual(new Set(os.map((o) => o.obs_id)));
        const shownMech = await refs.getByTestId("xlink-mech").evaluateAll((els) => els.map((e) => e.getAttribute("data-mech")));
        expect(new Set(shownMech)).toEqual(new Set(ms.map((m) => m.mechanism_id)));
        for (const o of os) {
          const link = refs.locator(`[data-testid=xlink-obs][data-obs="${o.obs_id}"]`);
          await expect(link).toHaveAttribute("data-errata", errata.has(o.obs_id) ? "1" : "0");
          await expect(link).toHaveAttribute("data-via", o.bundle_ids.includes(b.observed_bundle_id) ? "bundle_id" : "repo_id");
        }
        for (const o of viaRepoErrata) await expect(refs.locator(`[data-testid=xlink-obs][data-obs="${o.obs_id}"] [data-testid=errata-chip]`)).toBeVisible();
        for (const m of ms.filter((x) => x.verification_status === "contested"))
          await expect(refs.locator(`[data-testid=xlink-mech][data-mech="${m.mechanism_id}"]`)).toHaveAttribute("data-status", "contested");
        await expect(insp.getByTestId("bundle-refs-summary")).toContainText(`${fmt(os.length)} observation`);
        // Following an errata link opens its dossier.
        await refs.locator(`[data-testid=xlink-obs][data-obs="${viaRepoErrata[0].obs_id}"]`).click();
        await expect(insp.getByTestId("observation-dossier")).toHaveAttribute("data-obs", viaRepoErrata[0].obs_id);
        await page.keyboard.press("Escape");
      }

      // A mechanism that cites a bundle repo only in learned_parameter_observations.
      const lpoOnly = mech.mechanisms.flatMap((m) =>
        m.learned_parameter_observations
          .filter((l) => !m.verified_repo_examples.includes(l.repo_id))
          .flatMap((l) => bundles.bundles.filter((b) => b.representative_repo_id === l.repo_id).map((b) => ({ m, b }))),
      )[0];
      expect(lpoOnly, "an LPO-only mechanism → bundle link exists").toBeTruthy();
      const insp = await openBundle(page, lpoOnly.b);
      await expect(insp.locator(`[data-testid=xlink-mech][data-mech="${lpoOnly.m.mechanism_id}"]`)).toHaveAttribute("data-via", "lpo");
      await page.keyboard.press("Escape");

      // MechanismDossier resolves LPO repo_ids into Bundle links.
      await page.goto("/#/mechanisms");
      await page.locator(`[data-testid=mech-card][data-mech="${lpoOnly.m.mechanism_id}"]`).click();
      const lpo = page.getByTestId("mech-lpo").locator(`[data-testid=lpo-repo][data-repo="${lpoOnly.b.representative_repo_id}"]`).first();
      await expect(lpo.locator(`[data-testid=xlink-bundle][data-bundle="${lpoOnly.b.observed_bundle_id}"]`)).toBeVisible();
      await lpo.locator(`[data-testid=xlink-bundle][data-bundle="${lpoOnly.b.observed_bundle_id}"]`).click();
      await expect(page.getByTestId("inspector").getByTestId("bundle-dossier")).toHaveAttribute("data-bundle", lpoOnly.b.observed_bundle_id);
      await expectNoOverflow(page);
      expect(errors).toEqual([]);
    });

    test("P1-4 .py files guard: no 'of 0' and no >100% ratio", async ({ page, request }) => {
      const errors = watch(page);
      const bundles = await getJson<BundlesFile>(request, "bundles");
      const nomic = bundles.bundles.find((b) => b.representative_repo_id === "nomic-ai/nomic-embed-text-v1.5")!;
      expect(nomic.py_files_total_max).toBe(0);
      let insp = await openBundle(page, nomic);
      const py = insp.getByTestId("bundle-py-files");
      await expect(py).toHaveAttribute("data-case", "zero-total");
      await expect(py).toContainText(`${fmt(nomic.py_files_indexed)} indexed`);
      await expect(py).toContainText("0 in L0 Hub siblings — external auto_map or daily-only");
      await expect(py).not.toContainText(" of 0");
      await expect(py).not.toContainText("%");
      await page.keyboard.press("Escape");

      const over = bundles.bundles.find((b) => b.py_files_total_max > 0 && b.py_files_indexed > b.py_files_total_max);
      if (over) {
        insp = await openBundle(page, over);
        const p2 = insp.getByTestId("bundle-py-files");
        await expect(p2).toHaveAttribute("data-case", "exceeds-total");
        await expect(p2).toContainText(`${fmt(over.py_files_indexed)} indexed`);
        await expect(p2).toContainText("not nested");
        await expect(p2).not.toContainText("%");
        await page.keyboard.press("Escape");
      }
      const normal = bundles.bundles.find((b) => b.py_files_total_max > 0 && b.py_files_indexed <= b.py_files_total_max)!;
      insp = await openBundle(page, normal);
      await expect(insp.getByTestId("bundle-py-files")).toHaveAttribute("data-case", "ratio");
      await expect(insp.getByTestId("bundle-py-files")).toContainText(`${fmt(normal.py_files_indexed)} of ${fmt(normal.py_files_total_max)}`);
      expect(errors).toEqual([]);
    });

    test("P1-5 code view: 45-byte trailer stripped, exact complete bytes, no phantom line, no 100% flash while the total loads", async ({ page, request }) => {
      const errors = watch(page);
      const code = await getJson<CodeSamplesFile>(request, "code_samples");
      const summary = await getJson<CorpusSummary>(request, "corpus_summary");
      const enc = (s: string) => new TextEncoder().encode(s).length;
      expect(enc(MARKER)).toBe(45);

      // Truncated: marker stripped from text, bytes and lines.
      const tr = code.samples.find((c) => c.truncated_for_preview)!;
      expect(tr.source_text.endsWith(MARKER)).toBe(true);
      const shown = tr.source_text.slice(0, -MARKER.length);
      const body = shown.endsWith("\n") ? shown.slice(0, -1) : shown;
      await page.goto(`/#/code?sha=${tr.file_sha256}`);
      await expect(page.getByTestId("code-main")).toHaveAttribute("data-sha", tr.file_sha256);
      await expect(page.getByTestId("code-bytes")).toHaveAttribute("data-shown", String(enc(shown)));
      await expect(page.getByTestId("code-bytes")).toHaveText(new RegExp(`^${fmt(enc(shown))} of ${fmt(tr.bytes)} bytes`));
      await expect(page.getByTestId("code-viewer")).toHaveAttribute("data-lines", String(body.split("\n").length));
      await expect(page.getByTestId("code-scroll")).not.toContainText("[truncated for static UI preview]");
      await expect(page.getByTestId("code-cut")).toBeAttached();

      // Complete: bytes exact, last line is the real last line (no phantom empty line).
      const full = code.samples.find((c) => !c.truncated_for_preview)!;
      expect(enc(full.source_text)).toBe(full.bytes);
      const nLines = (full.source_text.endsWith("\n") ? full.source_text.slice(0, -1) : full.source_text).split("\n").length;
      await page.goto(`/#/code?sha=${full.file_sha256}`);
      await expect(page.getByTestId("code-main")).toHaveAttribute("data-sha", full.file_sha256);
      await expect(page.getByTestId("code-bytes")).toHaveText(`${fmt(full.bytes)} of ${fmt(full.bytes)} bytes`);
      await expect(page.getByTestId("code-bytes")).toHaveAttribute("data-shown", String(full.bytes));
      await expect(page.getByTestId("code-viewer")).toHaveAttribute("data-lines", String(nLines));
      await expect(page.locator(`.cl[data-line="${nLines}"]`)).toBeAttached();
      await expect(page.locator(`.cl[data-line="${nLines + 1}"]`)).toHaveCount(0);
      await expect(page.getByTestId("code-cut")).toHaveCount(0);
      await expect(page.getByTestId("code-trunc")).toContainText(`Complete file: ${fmt(nLines)} lines`);

      // Cold load: hold corpus_summary.json; the slice must not fall back to the exported count (no 100%).
      let release: () => void = () => {};
      const gate = new Promise<void>((r) => (release = r));
      await page.route("**/data/corpus_summary.json", async (route) => {
        await gate;
        await route.continue();
      });
      await page.goto("about:blank");
      await page.goto(`/#/code?sha=${full.file_sha256}`);
      const slice = page.getByTestId("code-slice");
      await expect(slice).toHaveAttribute("data-state", "pending");
      await expect(page.getByTestId("code-slice-total")).toHaveText("…");
      await expect(slice).not.toContainText("100");
      await expect(slice.locator(".slice__fill")).toHaveCount(0);
      release();
      await expect(slice).toHaveAttribute("data-state", "ready");
      await expect(page.getByTestId("code-slice-total")).toHaveText(fmt(summary.snapshot.unique_code_files));
      await page.unroute("**/data/corpus_summary.json");
      expect(errors).toEqual([]);
    });

    test("P1-6 shared-SHA code links + provenance labels (corpus artifact / not in curated slice)", async ({ page, request }) => {
      test.setTimeout(60_000);
      const errors = watch(page);
      const bundles = await getJson<BundlesFile>(request, "bundles");
      const code = await getJson<CodeSamplesFile>(request, "code_samples");
      const obs = await getJson<ObservationsFile>(request, "observations");
      const mech = await getJson<MechanismsFile>(request, "mechanisms");
      const niches = await getJson<NichesFile>(request, "niches");
      const bySha = new Map(code.samples.map((c) => [c.file_sha256, c]));
      const codeRepos = new Set(code.samples.map((c) => c.repo_id));
      const bundleRepos = new Set(bundles.bundles.map((b) => b.representative_repo_id));
      const sharedFor = (r: string) =>
        bundles.bundles.filter((b) => b.representative_repo_id === r).map((b) => bySha.get(b.primary_file_sha256)).filter((c) => !!c && c.repo_id !== r);
      const isShared = (r: string) => !codeRepos.has(r) && sharedFor(r).length > 0;

      // Observation dossier: a repo with no sample under its own id still reaches its bundle's primary file.
      const o = obs.observations.find((x) => x.repo_ids.some(isShared)) as Observation;
      const repo = o.repo_ids.find(isShared)!;
      const sample = sharedFor(repo)[0]!;
      await page.goto(`/#/ledger?focus=${o.obs_id}`);
      await page.locator(`#obs-${o.obs_id}`).click();
      const insp = page.getByTestId("inspector");
      await expect(insp.getByTestId("observation-dossier")).toHaveAttribute("data-obs", o.obs_id);
      const ref = insp.locator(`[data-testid=repo-ref][data-repo="${repo}"]`).first();
      const link = ref.locator(`[data-testid=xlink-code][data-sha="${sample.file_sha256}"]`);
      await expect(link).toHaveAttribute("data-shared", "1");
      await expect(link).toContainText("shared file");
      await link.click();
      await expect(insp).toHaveAttribute("data-kind", "code_sample");
      await page.keyboard.press("Escape");

      // Mechanism dossier: corpus/ paths are corpus artifacts, not "Hub-only".
      const m = mech.mechanisms.find(
        (x) => x.verified_repo_examples.some((r) => r.startsWith("corpus/")) || x.learned_parameter_observations.some((l) => l.repo_id.startsWith("corpus/")),
      )!;
      const art = [...m.verified_repo_examples, ...m.learned_parameter_observations.map((l) => l.repo_id)].find((r) => r.startsWith("corpus/"))!;
      await page.goto("/#/mechanisms");
      await page.locator(`[data-testid=mech-card][data-mech="${m.mechanism_id}"]`).click();
      const prov = insp.locator(`[data-repo="${art}"] [data-testid=repo-provenance]`).first();
      await expect(prov).toHaveAttribute("data-provenance", "corpus-artifact");
      await expect(prov).toHaveText("corpus artifact");
      await expect(insp.getByTestId("mechanism-dossier")).not.toContainText("Hub-only");
      await page.keyboard.press("Escape");

      // Niche dossier: exemplars outside the curated slices say so.
      const nKey = (n: Niche) => `${n.niche_scope}:${n.resolution}:${n.niche_id}`;
      const n = niches.niches.find((x) => x.exemplar_repos.some((r) => !bundleRepos.has(r) && !codeRepos.has(r) && !r.startsWith("corpus/")))!;
      const outside = n.exemplar_repos.find((r) => !bundleRepos.has(r) && !codeRepos.has(r) && !r.startsWith("corpus/"))!;
      await page.goto(`/#/niches?tab=niches&focus=${encodeURIComponent(nKey(n))}`);
      await page.locator(`[data-testid=niche-row][data-niche="${nKey(n)}"]`).click();
      const ex = insp.getByTestId("niche-exemplars").locator(`[data-testid=repo-ref][data-repo="${outside}"] [data-testid=repo-provenance]`);
      await expect(ex).toHaveAttribute("data-provenance", "not-in-slice");
      await expect(ex).toHaveText("not in curated slice");
      await expect(insp.getByTestId("niche-dossier")).not.toContainText("Hub-only");
      await expectNoOverflow(page);
      expect(errors).toEqual([]);
    });

    test("P1-7 task skew: one tick scale (ticks inside the SVG on narrow repo_enrichment_ratio), derived title, coverage footnote", async ({ page, request }) => {
      const errors = watch(page);
      const s = await getJson<CorpusSummary>(request, "corpus_summary");
      const t = s.task_skew;
      const hasUntagged = t.some((r) => r.pipeline_tag === "untagged");
      const nTags = t.length - (hasUntagged ? 1 : 0);
      await page.goto("/#/overview");
      await expect(page.getByTestId("skew-title")).toHaveText(`Task skew decomposition: top ${nTags} pipeline tags${hasUntagged ? " + untagged" : ""}`);
      const hub = t.reduce((a, r) => a + r.hub_repos, 0);
      const caB = t.reduce((a, r) => a + r.clean_arch_bundles, 0);
      const caR = t.reduce((a, r) => a + r.clean_arch_repos, 0);
      const cov = page.getByTestId("skew-coverage");
      await expect(cov).toContainText(`${fmt(hub)} of ${fmt(s.funnel[0].repos)} Hub repos (${pct2((hub / s.funnel[0].repos) * 100)})`);
      await expect(cov).toContainText(`${fmt(caB)} of ${fmt(s.clean_arch_stats.bundles)} clean_arch bundles (${pct2((caB / s.clean_arch_stats.bundles) * 100)})`);
      await expect(cov).toContainText(`${fmt(caR)} of ${fmt(s.clean_arch_stats.repos)} clean_arch repos (${pct2((caR / s.clean_arch_stats.repos) * 100)})`);

      for (const metric of ["repo_enrichment_ratio", "bundle_enrichment_ratio"] as const) {
        await page.locator(`[data-testid=skew-metric] [data-value=${metric}]`).click();
        const chart = page.getByTestId("skew-chart");
        await expect(chart).toHaveAttribute("data-metric", metric);
        const geo = await chart.evaluate((el) => {
          const svg = el.querySelector("svg")!;
          const sb = svg.getBoundingClientRect();
          const labels = [...svg.querySelectorAll(".axis-label")].map((x) => {
            const r = x.getBoundingClientRect();
            return { text: x.textContent ?? "", l: r.left - sb.left, r: r.right - sb.left };
          });
          const bars = [...svg.querySelectorAll("rect.bar")].map((x) => x.getBoundingClientRect().right - sb.left);
          return { w: sb.width, labels, maxBar: Math.max(...bars) };
        });
        const ticks = geo.labels.map((x) => Number(x.text.replace("×", "")));
        const max = Math.max(...t.map((r) => r[metric]));
        expect(geo.labels.length).toBeGreaterThan(1);
        for (const l of geo.labels) {
          expect(l.l, `${metric} tick ${l.text} left edge inside SVG`).toBeGreaterThanOrEqual(-0.5);
          expect(l.r, `${metric} tick ${l.text} right edge inside SVG`).toBeLessThanOrEqual(geo.w + 0.5);
        }
        expect(Math.max(...ticks), `${metric} axis covers the max value`).toBeGreaterThanOrEqual(max);
        expect(geo.maxBar).toBeLessThanOrEqual(geo.w + 0.5);
      }
      await expectNoOverflow(page);
      expect(errors).toEqual([]);
    });
  });
}
