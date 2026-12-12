import { expect, test } from "@playwright/test";

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test.describe(`Evidence display at ${viewport.width}px`, () => {
    test.use({ viewport });

    test("the network matches the legend and counts align under long mechanism titles", async ({ page }) => {
      await page.goto("/#/mechanisms");
      const legend = page.getByLabel("Status legend");
      const symbols = new Set<string>();
      for (const status of ["replicated", "supported", "contested"]) {
        const badge = legend.locator(`[data-status="${status}"]`);
        await expect(badge).toContainText(status);
        const mark = badge.locator(".status-mark");
        const node = page.getByTestId("mech-node").filter({ has: page.locator(".status-mark") })
          .and(page.locator(`[aria-label$="(${status})"]`)).first();
        expect(await node.locator(".status-mark").innerHTML()).toBe(await mark.innerHTML());
        // Shape alone must distinguish the three statuses, including in monochrome.
        symbols.add(await mark.evaluate((svg) => {
          const shape = svg.firstElementChild!;
          return shape.tagName + ":" + (shape.getAttribute("fill") === "none" ? "outline" : "solid");
        }));
      }
      expect(symbols.size).toBe(3);
      const uneven = await page.getByTestId("mech-card").evaluateAll((cards) =>
        cards.filter((card) => {
          const ys = Array.from(card.querySelectorAll("dd"), (dd) => dd.getBoundingClientRect().bottom);
          return Math.max(...ys) - Math.min(...ys) > 1 || card.scrollWidth > card.clientWidth;
        }).map((card) => card.id),
      );
      expect(uneven).toEqual([]);
      await page.getByRole("radio", { name: "Table" }).click();
      const table = page.getByTestId("mech-table");
      await expect(table).toBeVisible();
      expect(await table.evaluate((el) => el.parentElement!.scrollWidth - el.parentElement!.clientWidth)).toBe(0);
    });

    test("the inspector retains its actions while reading history and searching", async ({ page }) => {
      await page.goto("/#/mechanisms");
      await page.getByTestId("mech-card").first().click();
      await page.getByTestId("xlink-obs").first().click();
      await page.getByTestId("timeline-origin").evaluate((origin) => origin.scrollIntoView());
      const action = page.getByTestId("inspector-open-tab");
      await expect(action).toBeInViewport({ ratio: 1 });
      await expect(page.getByTestId("inspector-back")).toBeInViewport({ ratio: 1 });
      expect(await action.evaluate((el) => el.clientHeight)).toBeLessThan(40);
      await page.keyboard.press("ControlOrMeta+k");
      await page.getByRole("button", { name: "Close search" }).click();
      await expect(action).toBeVisible();
      await page.getByTestId("inspector-back").click();
      await expect(page.getByTestId("mechanism-dossier")).toBeVisible();
    });
  });
}
