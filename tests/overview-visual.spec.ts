import { expect, test } from "@playwright/test";

test.use({ launchOptions: { args: ["--disable-gpu"] } });

for (const width of [1440, 390, 320]) {
  test(`Overview at ${width}px keeps labels, guides and table columns readable`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
    await page.goto("/#/");
    await expect(page.getByTestId("kpi-contested")).toBeVisible();
    if (width === 1440) {
      const tops = await page.locator(".kpi__value").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top));
      expect(new Set(tops).size).toBe(1);
    }

    for (const metric of ["bundle_enrichment_ratio", "repo_enrichment_ratio"]) {
      await page.getByTestId("skew-metric").locator(`[data-value="${metric}"]`).click();
      const collisions = await page.getByTestId("skew-chart").evaluate((chart) => {
        const guide = chart.querySelector(".ref-line")!.getBoundingClientRect().left;
        return [...chart.querySelectorAll(".row-value")].filter((label) => {
          const box = label.getBoundingClientRect();
          return box.left < guide && box.right > guide;
        }).map((label) => label.textContent);
      });
      expect(collisions).toEqual([]);
    }

    await page.getByTestId("alluvial-mode").getByRole("radio", { name: /All flows/ }).click();
    await page.getByTestId("alluvial-flow-table").locator("summary").click();
    const issues = await page.getByTestId("view-overview").evaluate((view) => {
      const errors: string[] = [];
      for (const wrap of view.querySelectorAll(".table-wrap")) {
        if (wrap.scrollWidth > wrap.clientWidth) errors.push("Wide table in " + wrap.closest("section")?.id);
      }
      for (const svg of view.querySelectorAll(".chart svg")) {
        const frame = svg.getBoundingClientRect();
        const labels = [...svg.querySelectorAll("text")].map((el) => ({ text: el.textContent, r: el.getBoundingClientRect() }));
        labels.forEach(({ r, text }, i) => {
          if (r.left < frame.left - 1 || r.right > frame.right + 1 || r.top < frame.top - 1 || r.bottom > frame.bottom + 1)
            errors.push("Outside chart " + text);
          for (const next of labels.slice(i + 1)) {
            const b = next.r;
            if (r.right > b.left + 1 && b.right > r.left + 1 && r.bottom > b.top + 1 && b.bottom > r.top + 1)
              errors.push(`${text} overlaps ${next.text}`);
          }
        });
      }
      return errors;
    });
    expect(issues).toEqual([]);
    // Even the smallest nonzero flow must show some share of the selected total.
    const shares = await page.getByTestId("alluvial-flow-row").locator("td:last-child").allTextContents();
    expect(Math.min(...shares.map(parseFloat))).toBeGreaterThan(0);
  });
}
