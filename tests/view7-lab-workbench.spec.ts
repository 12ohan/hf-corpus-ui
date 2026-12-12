import { expect, test, type Page } from "@playwright/test";
import type { LabExperiments, ChladniSummary, Panel } from "../src/types/lab";

test.use({ launchOptions: { args: ["--disable-gpu"] } });

const screens = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
};
const charts = {
  precision: ["m7-chart"],
  capacity: ["capacity-trajectory", "capacity-spearman", "capacity-spectrum"],
  mechanics: ["m5-chart", "m6-chart"],
  chladni: ["chladni-chart", "retrieval-funnel"],
};

function available<T extends object>(panel: Panel<T>): T {
  if ("unavailable" in panel) throw new Error("Expected a complete reference snapshot");
  return panel;
}

function watch(page: Page) {
  const errors: string[] = [];
  const files: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.text().startsWith("[Empirical Lab]")) errors.push(msg.text());
  });
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.pathname.endsWith(".json")) files.push(url.pathname);
    if (url.hostname !== "127.0.0.1") errors.push(r.url());
  });
  return { errors, files };
}

async function checkLayout(page: Page) {
  await expect(page.getByTestId("error-boundary")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  const collisions = await page.getByRole("tabpanel").locator("svg[data-testid]").evaluateAll((svgs) => {
    const issues: string[] = [];
    for (const svg of svgs) {
      const frame = svg.getBoundingClientRect();
      const labels = Array.from(svg.querySelectorAll("text"), (el) => ({ rect: el.getBoundingClientRect(), label: el.textContent }));
      labels.forEach(({ rect: a, label }, i) => {
        if (a.left < frame.left - 1 || a.right > frame.right + 1) issues.push("Clipped " + label);
        for (const { rect: b, label: other } of labels.slice(i + 1)) {
          if (a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1)
            issues.push(label + " overlaps " + other);
        }
      });
    }
    return issues;
  });
  expect(collisions).toEqual([]);
}

for (const [screen, viewport] of Object.entries(screens)) {
  test.describe(`View 7 · ${screen}`, () => {
    test.use({ viewport });

    test("lazy navigation, receipt provenance, SVG layout and themes", async ({ page }) => {
      const { errors, files } = watch(page);
      await page.goto("/");
      if (screen === "mobile") await page.getByTestId("nav-open").click();
      await expect(page.getByTestId("tab-lab")).toBeVisible();
      expect(files).not.toContain("/data/lab_experiments.json");
      await page.getByTestId("tab-lab").click();
      await expect(page.getByTestId("view-lab")).toBeVisible();
      for (const theme of ["light", "dark"]) {
        if (theme === "dark") {
          if (screen === "mobile") await page.getByTestId("nav-open").click();
          await page.getByTestId("theme-toggle").click();
          if (screen === "mobile") await page.keyboard.press("Escape");
          await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
        }
        for (const [tab, ids] of Object.entries(charts)) {
          if (theme === "light" && tab === "chladni") expect(files).not.toContain("/data/chladni_summary.json");
          await page.getByTestId(`subtab-${tab}`).click();
          await page.mouse.move(1, 1);
          await expect(page.getByTestId("view-lab")).toHaveAttribute("data-sub", tab);
          for (const id of ids) {
            const svg = page.getByTestId(id);
            await expect(svg).toBeVisible();
            await expect(svg).toHaveAccessibleName(/.+/);
            await expect(svg.locator("rect, circle").first()).toBeAttached();
          }
          for (const panel of await page.locator(".lab .card").all()) {
            const source = panel.getByTestId("lab-source").first();
            await expect(source).toContainText("corpus/layer3/");
            await expect(source.locator("time")).toHaveAttribute("datetime", /^\d{4}-/);
          }
          await page.screenshot({ path: `.local/qa-view7/${screen}-${theme}-${tab}.png`, fullPage: true, animations: "disabled" });
          await checkLayout(page);
        }
      }
      for (const name of ["lab_experiments", "chladni_summary"]) {
        expect(files.filter((f) => f.endsWith(`/${name}.json`))).toHaveLength(1);
      }
      expect(errors).toEqual([]);
    });

    test("paired M7 differences, erratum, tab keys, focus restoration and M4 checkpoints", async ({ page, request }) => {
      const { errors } = watch(page);
      const lab: LabExperiments = await (await request.get("/data/lab_experiments.json")).json();
      const m7 = available(lab.m7);
      await page.goto("/#/lab");
      const marks = page.getByTestId("m7-chart").getByRole("button");
      await expect(marks).toHaveCount(m7.rows.length);
      for (const r of m7.rows) {
        const mark = page.locator(`[data-model="${r.model}"][data-mode="${r.mode}"]`);
        await expect(mark).toHaveAccessibleName(new RegExp(r.mean_val_bpb.toFixed(5) + " ± " + r.std_val_bpb.toFixed(5)));
      }
      await expect(page.getByTestId("m7-detail")).toContainText("ΔBPB +0.00489");
      const choice = page.locator('[data-model="bvn_soft_perm_T0"][data-mode="bf16_weights"]');
      await choice.hover();
      await expect(page.getByRole("tooltip")).toContainText("bf16_weights");
      await choice.focus();
      await page.keyboard.press("Enter");
      await expect(choice).toHaveAttribute("aria-pressed", "true");
      await page.keyboard.press("/");
      await expect(page.getByTestId("palette-input")).toBeFocused();
      await expect(page.locator("#main")).toHaveAttribute("inert", "");
      await page.keyboard.press("Escape");
      await expect(choice).toBeFocused();
      await expect(page.getByRole("tooltip")).toHaveCount(0);
      await page.getByTestId("m7-erratum").click();
      await expect(page.locator("#m7-history")).toContainText("causal mask");
      await page.reload();
      await expect(choice).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByTestId("m7-erratum")).toHaveAttribute("aria-expanded", "true");
      await checkLayout(page);
      await page.getByRole("link", { name: /Open evt_v101_erratum_m7/ }).click();
      await expect(page.locator(".ledger-row.is-focus")).toHaveAttribute("data-obs", m7.erratum!.target);
      await page.goBack();
      await expect(choice).toHaveAttribute("aria-pressed", "true");
      const first = page.getByTestId("subtab-precision");
      await first.focus();
      await page.keyboard.press("ArrowRight");
      const capacity = page.getByTestId("subtab-capacity");
      await expect(capacity).toBeFocused();
      await expect(capacity).toHaveAttribute("aria-selected", "true");
      await page.getByLabel("Pythia model").selectOption("70m");
      const run = available(lab.m4).trajectories[0];
      const model = run.models.find((m) => m.repo_id.endsWith("70m"))!;
      await expect(page.getByTestId("capacity-trajectory").getByRole("button")).toHaveCount(model.steps.length);
      await expect(page.getByTestId("capacity-spearman")).toContainText("Sign flip");
      const pythia = page.getByTestId("m4-pythia");
      await expect(pythia.getByText(/Input receipt ·/)).toHaveAttribute("datetime", run.sources[0].timestamp);
      const checkpoint = page.locator('[data-step="512"]');
      await checkpoint.press("Space");
      await expect(checkpoint).toHaveAttribute("aria-pressed", "true");
      await page.getByRole("combobox", { name: "Calibration", exact: true }).selectOption("unmasked");
      await page.getByLabel("Zamba2 branch").selectOption("phase1");
      await page.reload();
      await expect(page.getByLabel("Pythia model")).toHaveValue("70m");
      await expect(checkpoint).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByLabel("Zamba2 branch")).toHaveValue("phase1");
      await expect(page.getByTestId("m4-decay")).toContainText("softplus(dt_bias)");
      await page.getByTestId("capacity-spectrum").getByRole("img").first().focus();
      await expect(page.getByRole("tooltip")).toContainText("phase1");
      await expect(page.getByTestId("m4-locks")).toContainText("contested");
      await checkLayout(page);
      await capacity.press("End");
      await expect(page.getByTestId("subtab-chladni")).toBeFocused();
      await page.keyboard.press("Home");
      await expect(first).toBeFocused();
      await expect(page.getByTestId("m7-chart")).toBeVisible();
      expect(errors).toEqual([]);
    });

    test("M5 tie, M6 paired bars, run filters and directed failure stages retain deep links", async ({ page, request }) => {
      const { errors } = watch(page);
      const lab: LabExperiments = await (await request.get("/data/lab_experiments.json")).json();
      const summary: ChladniSummary = await (await request.get("/data/chladni_summary.json")).json();
      await page.goto("/#/lab?tab=mechanics");
      await expect(page.getByTestId("m5-tie")).toContainText("Statistical tie · p = 0.953");
      await page.getByLabel("GDN comparison").selectOption("g2");
      const trial = page.locator('[data-width="384"][data-context="1024"]');
      await trial.press("Enter");
      await expect(trial).toHaveAttribute("aria-pressed", "true");
      const metric = page.getByLabel("Decoding metric");
      const regime = page.locator('[data-regime="sealed-fused"]');
      await regime.click();
      const r = available(lab.m6).models[0].rows.find((r) => r.cohort === "sealed" && r.method === "fused")!;
      for (const key of ["tok_s", "speedup", "tau"] as const) {
        await metric.selectOption(key);
        for (const arm of [r.flat!, r.tree!]) await expect(regime).toContainText(arm[key].toFixed(key === "tok_s" ? 3 : 4));
      }
      await page.reload();
      await expect(trial).toHaveAttribute("aria-pressed", "true");
      await expect(regime).toHaveAttribute("aria-pressed", "true");
      await expect(metric).toHaveValue("tau");
      await checkLayout(page);
      await page.getByTestId("subtab-chladni").click();
      if ("unavailable" in summary) throw new Error("Expected Chladni runs");
      const run = summary.runs.find((r) => r.run_id === "v102_robotics_rl")!;
      await page.getByLabel("Run scope").selectOption(run.scope);
      await page.getByLabel("Chladni run").selectOption(run.run_id);
      const mode = run.modes.find((m) => m.name === "mechanism")!;
      const row = page.locator('[data-mode="mechanism"]');
      await row.press("Space");
      await expect(row).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByTestId("chladni-detail")).toContainText(mode.isolated.toLocaleString("en-US"));
      await expect(page.getByTestId("audio-gap")).toContainText("0/6");
      for (const s of available(lab.diagnostics).stages) {
        const button = page.locator(`[data-stage="${s.stage}"]`);
        await expect(button).toHaveAccessibleName(new RegExp(s.count + " missed"));
        await button.click();
        await expect(button).toHaveAttribute("aria-pressed", "true");
      }
      await page.locator('[data-stage="ranking"]').press("Enter");
      await page.reload();
      await expect(page.getByLabel("Chladni run")).toHaveValue(run.run_id);
      await expect(row).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator('[data-stage="ranking"]')).toHaveAttribute("aria-pressed", "true");
      await checkLayout(page);
      const selector = page.getByRole("combobox", { name: "Chladni run" });
      const legacy = summary.runs.find((candidate) => candidate.scope === run.scope && candidate.legacy_scope)!;
      await selector.selectOption(legacy.run_id);
      await expect(page.getByTestId("chladni-runs")).toContainText("legacy modality labels");
      await page.getByLabel("Run scope").selectOption("");
      const withoutGraph = summary.runs.find((candidate) => candidate.modes.every((m) => m.mutual_pairs === null))!;
      await selector.selectOption(withoutGraph.run_id);
      await expect(page.getByTestId("chladni-detail")).toContainText("No graph");
      const longest = summary.runs.reduce((a, b) =>
        Math.max(...a.modes.map((m) => m.name.length)) >= Math.max(...b.modes.map((m) => m.name.length)) ? a : b);
      await selector.selectOption(longest.run_id);
      await expect(page.getByTestId("chladni-chart").getByRole("button")).toHaveCount(longest.modes.length);
      await checkLayout(page);
      expect(errors).toEqual([]);
    });
  });
}

test("contested or incomplete receipts withhold charts without disabling other panels", async ({ page }) => {
  const { errors } = watch(page);
  await page.route("**/lab_experiments.json", async (route) => {
    const response = await route.fetch();
    const lab = await response.json();
    lab.m7.resolved = false;
    lab.m7.sources[0].status = "v1.0.1 erratum · contested";
    lab.m5 = { unavailable: true, status: "contested" };
    await route.fulfill({ response, json: lab });
  });
  await page.goto("/#/lab");
  await expect(page.getByRole("status")).toContainText("withheld");
  await expect(page.getByTestId("m7-chart")).toHaveCount(0);
  await page.getByTestId("subtab-mechanics").click();
  await expect(page.getByText("M5 memory · contested")).toBeVisible();
  await expect(page.getByTestId("m6-chart")).toBeVisible();
  expect(errors).toEqual([]);
});

test("schema mismatch can be retried and the other file remains usable", async ({ page }) => {
  const { errors } = watch(page);
  await page.route("**/chladni_summary.json", (route) => route.fulfill({ json: { schema_version: null } }), { times: 1 });
  await page.goto("/#/lab?tab=chladni");
  await expect(page.getByTestId("error-note")).toContainText("Unsupported schema");
  await expect(page.getByTestId("retrieval-funnel")).toBeVisible();
  await page.getByTestId("error-retry").click();
  await expect(page.getByTestId("chladni-chart")).toBeVisible();
  expect(errors).toEqual([]);
});
