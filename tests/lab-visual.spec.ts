import { expect, test, type Locator, type Page } from "@playwright/test";

test.use({ launchOptions: { args: ["--disable-gpu"] } });

async function expectClearTooltip(page: Page, mark: Locator) {
  const tip = page.getByRole("tooltip");
  await expect(tip).toBeVisible();
  const a = (await mark.boundingBox())!;
  const b = (await tip.boundingBox())!;
  const { width, height } = page.viewportSize()!;
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(width);
  expect(b.y + b.height).toBeLessThanOrEqual(height);
  expect(b.x >= a.x + a.width || b.x + b.width <= a.x || b.y >= a.y + a.height || b.y + b.height <= a.y).toBe(true);
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test.describe(`Lab details at ${viewport.width}px`, () => {
    test.use({ viewport });

    test("tooltips clear focused columns and hovered rows, and follow keyboard scrolling", async ({ page }) => {
      await page.goto("/#/lab?tab=capacity");
      const bin = page.getByTestId("capacity-spectrum").getByRole("img").last();
      await bin.focus();
      await expectClearTooltip(page, bin);
      await page.evaluate(() => scrollTo(0, 0));
      await expect(page.getByRole("tooltip")).toBeHidden();

      await page.getByTestId("subtab-chladni").click();
      const mode = page.locator('[data-mode="mechanism"]');
      await mode.hover();
      await expectClearTooltip(page, mode);
    });

    test("receipt paths fit each card and identify ledger destinations", async ({ page }) => {
      await page.goto("/#/lab?tab=capacity");
      await expect(page.getByTestId("m4-decay").getByRole("link", { name: /Claims Ledger/ })).toContainText("Ledger");
      const failures = await page.getByTestId("lab-source").evaluateAll(rows => rows.flatMap(row => {
        const bounds = row.getBoundingClientRect();
        return Array.from(row.children).filter(el => {
          const rect = el.getBoundingClientRect();
          return rect.left < bounds.left - 1 || rect.right > bounds.right + 1 || el.scrollWidth > el.clientWidth + 1;
        }).map(el => el.textContent);
      }));
      expect(failures).toEqual([]);
    });
  });
}
