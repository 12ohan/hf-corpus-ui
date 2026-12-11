import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { BundlesFile, CodeSamplesFile, MechanismsFile, Observation, ObservationsFile } from "../src/types/corpus";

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

/* Independent re-derivations from the spec (not imported from app code). */
const isSuperseded = (o: Observation) => o.applied_events.some((e) => e.record_kind === "supersession");
function errataUnion(d: ObservationsFile): Set<string> {
  const s = new Set<string>();
  d.observations.forEach((o) => {
    if (o.effective_verification_status === "contested" || o.effective_verification_status === "refuted" || /errat/i.test(o.reviewer))
      s.add(o.obs_id);
  });
  d.events.forEach((e) => /errat/i.test(e.reviewer) && s.add(e.target_obs_id));
  return s;
}

async function gotoMechanisms(page: Page) {
  await page.goto("/#/mechanisms");
  await expect(page.getByTestId("view-mechanisms")).toBeVisible();
  await expect(page.getByTestId("mech-edge").first()).toBeAttached();
}

async function gotoLedger(page: Page) {
  await page.goto("/#/ledger");
  await expect(page.getByTestId("view-ledger")).toBeVisible();
  await expect(page.getByTestId("ledger-row").first()).toBeVisible();
}

for (const [vpName, viewport] of Object.entries(VIEWPORTS)) {
  test.describe(`Phase 2 @ ${vpName} ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test("Phase 1 fixes: ledger KPI contested/refuted, 2-decimal yearly & collider labels", async ({ page, request }) => {
      const w = watch(page);
      const obs = await getJson<ObservationsFile>(request, "observations");
      await page.goto("/#/overview");
      await expect(page.getByTestId("view-overview")).toBeVisible();
      const contested = obs.observations.filter((o) => o.effective_verification_status === "contested").length;
      const refuted = obs.observations.filter((o) => o.effective_verification_status === "refuted").length;
      await expect(page.getByTestId("kpi-contested")).toHaveText(fmt(contested));
      await expect(page.getByTestId("kpi-refuted")).toHaveText(fmt(refuted));
      const labels = await page.getByTestId("yearly-label").allTextContents();
      expect(labels).toContain("1.10M");
      expect(labels).toContain("1.05M");
      const ends = (await page.getByTestId("collider-end").allTextContents()).join(" ");
      expect(ends).toContain("99.86%");
      expect(ends).toContain("44.05%");
      expect(w.errors).toEqual([]);
    });

    test("registry: banner, 20 cards, 24 directed SVG edges, no label overlap, bundles stay lazy", async ({ page, request }) => {
      const w = watch(page);
      const d = await getJson<MechanismsFile>(request, "mechanisms");
      const edgeCount = d.mechanisms.reduce((a, m) => a + m.potentially_complementary_mechanisms.length, 0);
      await gotoMechanisms(page);

      await expect(page.getByTestId("mech-banner")).toContainText(d.schema_version);
      await expect(page.getByTestId("mech-notes")).toContainText("v1.0.1");
      await expect(page.getByTestId("mech-notes")).toContainText(d.notes.slice(0, 40));
      await expect(page.getByTestId("mech-card")).toHaveCount(d.mechanisms.length);
      await expect(page.getByTestId("mech-count")).toHaveText(`${d.mechanisms.length} of ${d.mechanisms.length} mechanism cards`);
      expect(d.mechanisms.length).toBe(20);
      expect(edgeCount).toBe(24);
      await expect(page.getByTestId("mech-node")).toHaveCount(d.mechanisms.length);
      await expect(page.getByTestId("mech-edge")).toHaveCount(edgeCount);
      await expect(page.getByTestId("mech-network").getByTestId("unit-pill")).toContainText(`directed links (${edgeCount})`);

      // Bidirectional pairs are separate, differently-curved arcs.
      const bidi = page.locator('[data-testid=mech-edge][data-bidirectional="true"]');
      const bidiN = await bidi.count();
      expect(bidiN).toBe(6);
      const ds = await bidi.evaluateAll((els) => els.map((e) => e.querySelector(".net-edge__line")!.getAttribute("d")));
      expect(new Set(ds).size).toBe(bidiN);

      // Errata-first status chips with live counts.
      const chips = page.getByTestId("mech-status-chip");
      await expect(chips.first()).toHaveAttribute("data-status", "contested");
      const contested = d.mechanisms.filter((m) => m.verification_status === "contested").length;
      await expect(chips.first()).toContainText(String(contested));

      const boxes = (await page.getByTestId("mech-node-label").evaluateAll((els) =>
        els.map((e) => {
          const r = e.getBoundingClientRect();
          return { x: r.x, y: r.y, width: r.width, height: r.height };
        }),
      )) as Box[];
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) expect(overlaps(boxes[i], boxes[j]), `labels ${i}/${j}`).toBe(false);

      for (const f of ["bundles", "code_samples"]) expect(w.requested.some((u) => u.includes(`/data/${f}.json`))).toBe(false);
      await expectNoOverflow(page);
      if (vpName === "desktop") await page.screenshot({ path: "playwright-report/phase2-mechanisms-desktop.png", fullPage: true });
      else await page.screenshot({ path: "playwright-report/phase2-mechanisms-mobile.png", fullPage: true });
      expect(w.errors).toEqual([]);
    });

    test("registry filters dim the network; grid/table toggle; hover shows criterion", async ({ page, request }) => {
      const w = watch(page);
      const d = await getJson<MechanismsFile>(request, "mechanisms");
      await gotoMechanisms(page);
      const contested = d.mechanisms.filter((m) => m.verification_status === "contested");
      await page.locator('[data-testid=mech-status-chip][data-status="contested"]').click();
      await expect(page.getByTestId("mech-card")).toHaveCount(contested.length);
      await expect(page.locator('[data-testid=mech-node][data-matched="false"]')).toHaveCount(d.mechanisms.length - contested.length);

      const fam = d.mechanisms[0].family_axis;
      await page.getByTestId("mech-reset").click();
      await page.getByTestId("mech-family").selectOption(fam);
      await expect(page.getByTestId("mech-card")).toHaveCount(d.mechanisms.filter((m) => m.family_axis === fam).length);
      await page.getByTestId("mech-reset").click();

      const target = d.mechanisms[1];
      await page.getByTestId("mech-search").fill(target.mechanism_id);
      await expect(page.getByTestId("mech-card")).toHaveCount(1);
      await page.getByTestId("mech-reset").click();

      await page.locator("[data-testid=mech-layout] [data-value=table]").click();
      await expect(page.getByTestId("mech-row")).toHaveCount(d.mechanisms.length);
      await page.locator("[data-testid=mech-layout] [data-value=grid]").click();
      await expect(page.getByTestId("mech-card")).toHaveCount(d.mechanisms.length);

      // Edge hover → discriminating_criterion tooltip; neighbours highlighted.
      const src = d.mechanisms.find((m) => m.potentially_complementary_mechanisms.length > 0)!;
      const e = src.potentially_complementary_mechanisms[0];
      const edge = page.locator(`[data-testid=mech-edge][data-edge="${src.mechanism_id}>${e.target_mechanism_id}"]`);
      await edge.scrollIntoViewIfNeeded();
      await edge.focus();
      await expect(page.getByTestId("tooltip")).toContainText(e.discriminating_criterion.replace(/`/g, "").slice(0, 30));
      await expect(page.locator(".net-edge.is-lit")).toHaveCount(1);
      await page.locator(`[data-testid=mech-node][data-mech="${src.mechanism_id}"]`).hover();
      await expect(page.locator(`[data-testid=mech-node][data-mech="${e.target_mechanism_id}"]`)).toHaveClass(/is-lit/);
      expect(w.errors).toEqual([]);
    });

    test("dossier cross-links: Mechanism → Obs → Mechanism, Bundle & Code badges, Back, Open in tab", async ({ page, request }) => {
      const w = watch(page);
      const d = await getJson<MechanismsFile>(request, "mechanisms");
      const obs = await getJson<ObservationsFile>(request, "observations");
      const bundles = await getJson<BundlesFile>(request, "bundles");
      const code = await getJson<CodeSamplesFile>(request, "code_samples");
      const obsIds = new Set(obs.observations.map((o) => o.obs_id));
      const linked = d.mechanisms.flatMap((m) => m.linked_observation_ids);
      expect(linked.filter((id) => obsIds.has(id)).length).toBe(linked.length);

      const bRepos = new Set(bundles.bundles.map((b) => b.representative_repo_id));
      const cRepos = new Set(code.samples.map((c) => c.repo_id));
      const withCode = d.mechanisms.find((m) => m.verified_repo_examples.some((r) => cRepos.has(r)))!;
      const m = withCode;
      await gotoMechanisms(page);
      await page.locator(`[data-testid=mech-card][data-mech="${m.mechanism_id}"]`).click();
      const insp = page.getByTestId("inspector");
      await expect(insp).toHaveAttribute("data-kind", "mechanism");
      const dossier = page.getByTestId("mechanism-dossier");
      for (const t of ["Computational interface", "Interface & assumptions", "Useful behaviour", "Invariants", "Learned-parameter observations", "Failure modes", "Resource / optimisation trade-offs", "Tested conditions", "Epistemic boundaries", "Limitations", "Alternative explanations", "Unresolved alternatives", "Discriminating follow-ups"])
        await expect(dossier).toContainText(t);
      expect(await dossier.innerText()).not.toContain("`");

      // Repo examples resolve lazily into Bundle / Code badges or Hub-only chips.
      const uniq = [...new Set(m.verified_repo_examples)];
      await expect(page.getByTestId("mech-repos").getByTestId("repo-ref")).toHaveCount(uniq.length);
      await expect(page.getByTestId("mech-repos").getByTestId("xlink-code").first()).toBeVisible();
      const expectBundles = uniq.filter((r) => bRepos.has(r)).length;
      expect(await page.getByTestId("mech-repos").locator(".repo-ref.is-matched").count()).toBe(
        uniq.filter((r) => bRepos.has(r) || cRepos.has(r)).length,
      );
      if (expectBundles > 0) await expect(page.getByTestId("mech-repos").getByTestId("xlink-bundle").first()).toBeVisible();
      expect(w.requested.some((u) => u.includes("/data/bundles.json"))).toBe(true);

      // → Code sample, Back.
      await page.getByTestId("mech-repos").getByTestId("xlink-code").first().click();
      await expect(insp).toHaveAttribute("data-kind", "code_sample");
      await expect(insp).toHaveAttribute("data-depth", "2");
      await page.getByTestId("inspector-back").click();
      await expect(insp).toHaveAttribute("data-kind", "mechanism");

      // → Bundle, Back.
      const bundleMech = d.mechanisms.find((x) => x.verified_repo_examples.some((r) => bRepos.has(r)))!;
      if (bundleMech.mechanism_id !== m.mechanism_id) {
        await page.keyboard.press("Escape");
        await page.locator(`[data-testid=mech-card][data-mech="${bundleMech.mechanism_id}"]`).click();
      }
      await page.getByTestId("mech-repos").getByTestId("xlink-bundle").first().click();
      await expect(insp).toHaveAttribute("data-kind", "bundle");
      await page.getByTestId("inspector-back").click();
      await expect(insp).toHaveAttribute("data-kind", "mechanism");

      // → Observation → back-link to mechanism → Back ×2.
      const firstObs = page.getByTestId("mech-linked-obs").getByTestId("xlink-obs").first();
      const obsId = (await firstObs.getAttribute("data-obs"))!;
      await firstObs.click();
      await expect(insp).toHaveAttribute("data-kind", "observation");
      await expect(page.getByTestId("observation-dossier")).toHaveAttribute("data-obs", obsId);
      await page.getByTestId("observation-dossier").getByTestId("xlink-mech").first().click();
      await expect(insp).toHaveAttribute("data-depth", "3");
      await page.getByTestId("inspector-back").click();
      await expect(insp).toHaveAttribute("data-kind", "observation");

      // Open in tab → Ledger, focused row.
      await page.getByTestId("inspector-open-tab").click();
      await expect(page).toHaveURL(new RegExp(`#/ledger\\?focus=${obsId}$`));
      await expect(page.locator(`[data-testid=ledger-row][data-obs="${obsId}"]`)).toHaveClass(/is-focus/);
      await expectNoOverflow(page);
      expect(w.errors).toEqual([]);
    });

    test("ledger: status breakdown, effective vs original untagged, Errata & superseded filters", async ({ page, request }) => {
      const w = watch(page);
      const d = await getJson<ObservationsFile>(request, "observations");
      await gotoLedger(page);
      await expect(page.getByTestId("ledger-row")).toHaveCount(d.observations.length);

      const eff = d.observations.filter((o) => o.effective_verification_status === null).length;
      const orig = d.observations.filter((o) => !o.verification_status);
      await expect(page.getByTestId("untagged-effective")).toHaveText(fmt(eff));
      await expect(page.getByTestId("untagged-original")).toHaveText(fmt(orig.length));
      await expect(page.getByTestId("untagged-tagged-by-events")).toHaveText(fmt(orig.filter((o) => o.effective_verification_status !== null).length));
      expect(eff).toBe(59);
      expect(orig.length).toBe(64);

      // Errata union pill.
      const union = errataUnion(d);
      await expect(page.getByTestId("errata-pill")).toContainText(String(union.size));
      await page.getByTestId("errata-pill").click();
      await expect(page.getByTestId("ledger-row")).toHaveCount(union.size);
      await expect(page.getByTestId("ledger-count")).toHaveText(`${union.size} of ${d.observations.length} observations`);
      const shown = await page.getByTestId("ledger-row").evaluateAll((els) => els.map((e) => e.getAttribute("data-obs")));
      expect(new Set(shown)).toEqual(union);
      await page.getByTestId("ledger-reset").click();

      // superseded = record_kind === "supersession".
      const sup = d.observations.filter(isSuperseded);
      await page.locator('[data-testid=ledger-status-chip][data-status="superseded"]').click();
      await expect(page.getByTestId("ledger-row")).toHaveCount(sup.length);
      await page.locator('[data-testid=ledger-status-chip][data-status="superseded"]').click();

      // untagged_legacy pill.
      await page.locator('[data-testid=ledger-status-chip][data-status="untagged_legacy"]').click();
      await expect(page.getByTestId("ledger-row")).toHaveCount(eff);
      await page.getByTestId("ledger-reset").click();

      // Selects.
      const unit = d.observations[0].unit_of_analysis;
      await page.getByTestId("ledger-unit").selectOption(unit);
      await expect(page.getByTestId("ledger-row")).toHaveCount(d.observations.filter((o) => o.unit_of_analysis === unit).length);
      const rev = d.observations[0].reviewer;
      await page.getByTestId("ledger-unit").selectOption("");
      await page.getByTestId("ledger-reviewer").selectOption(rev);
      await expect(page.getByTestId("ledger-row")).toHaveCount(d.observations.filter((o) => o.reviewer === rev).length);
      await page.getByTestId("ledger-reset").click();
      await page.getByTestId("ledger-claim").selectOption("source_supported_fact");
      await expect(page.getByTestId("ledger-row")).toHaveCount(
        d.observations.filter((o) => o.effective_claim_type === "source_supported_fact").length,
      );
      await page.getByTestId("ledger-reset").click();

      // Original → effective transitions are shown on rows.
      const changed = d.observations.find((o) => (o.verification_status ?? null) !== o.effective_verification_status)!;
      const row = page.locator(`[data-testid=ledger-row][data-obs="${changed.obs_id}"] [data-testid=status-transition]`);
      await expect(row).toHaveAttribute("data-original", changed.verification_status ?? "untagged_legacy");
      await expect(row).toHaveAttribute("data-effective", changed.effective_verification_status ?? "untagged_legacy");

      await expectNoOverflow(page);
      if (vpName === "desktop") await page.screenshot({ path: "playwright-report/phase2-ledger-desktop.png", fullPage: true });
      expect(w.errors).toEqual([]);
    });

    test("observation dossier: joined chronological timeline, superseded_by jump, Back", async ({ page, request }) => {
      const w = watch(page);
      const d = await getJson<ObservationsFile>(request, "observations");
      const evById = new Map(d.events.map((e) => [e.event_id, e]));
      const obsIds = new Set(d.observations.map((o) => o.obs_id));
      const target = d.observations.find((o) => o.applied_events.some((a) => a.superseded_by_obs_id && obsIds.has(a.superseded_by_obs_id)))!;
      const ev = target.applied_events.find((a) => a.superseded_by_obs_id)!;
      const full = evById.get(ev.event_id)!;

      await gotoLedger(page);
      await page.getByTestId("ledger-search").fill(target.obs_id);
      await page.locator(`[data-testid=ledger-row][data-obs="${target.obs_id}"]`).click();
      const insp = page.getByTestId("inspector");
      await expect(insp).toHaveAttribute("data-kind", "observation");
      await expect(page.getByTestId("timeline-origin")).toContainText(`line ${target.line_no}`);
      const events = page.getByTestId("timeline-event");
      await expect(events).toHaveCount(target.applied_events.length);
      // Chronological order (ties by line).
      const order = [...target.applied_events]
        .map((a) => evById.get(a.event_id)!)
        .sort((a, b) => a.created_at_utc.localeCompare(b.created_at_utc) || a.line_no - b.line_no)
        .map((e) => e.event_id);
      expect(await events.evaluateAll((els) => els.map((e) => e.getAttribute("data-event")))).toEqual(order);
      const card = page.locator(`[data-testid=timeline-event][data-event="${full.event_id}"]`);
      await expect(card).toContainText(`line ${full.line_no}`);
      await expect(card).toContainText(full.reviewer);
      await expect(card).toContainText(full.record_kind);

      await card.getByTestId("xlink-superseded-by").click();
      await expect(page.getByTestId("observation-dossier")).toHaveAttribute("data-obs", full.superseded_by_obs_id!);
      await expect(insp).toHaveAttribute("data-depth", "2");
      await page.getByTestId("inspector-back").click();
      await expect(page.getByTestId("observation-dossier")).toHaveAttribute("data-obs", target.obs_id);
      await page.keyboard.press("Escape");
      await expect(insp).toHaveCount(0);
      // Filters preserved after closing.
      await expect(page.getByTestId("ledger-search")).toHaveValue(target.obs_id);

      // An event carrying event-level epistemic arrays renders them.
      const rich = d.observations.find((o) =>
        o.applied_events.some((a) => {
          const e = evById.get(a.event_id)!;
          return e.alternative_explanations.length + e.uncertainty_notes.length + e.negative_results.length + e.discriminating_experiments.length > 0;
        }),
      )!;
      await page.getByTestId("ledger-search").fill(rich.obs_id);
      await page.locator(`[data-testid=ledger-row][data-obs="${rich.obs_id}"]`).click();
      await expect(page.locator(".tl__arr").first()).toBeVisible();
      await expectNoOverflow(page);
      expect(w.errors).toEqual([]);
    });
  });
}
