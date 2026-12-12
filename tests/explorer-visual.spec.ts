import { expect, test } from "@playwright/test";

test.use({ launchOptions: { args: ["--disable-gpu"] } });

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test.describe(`Explorer layout at ${viewport.width}px`, () => {
    test.use({ viewport });

    test("tabs share a row and only overflowing tables advertise more columns", async ({ page }) => {
      await page.goto("/#/niches");
      const niches = page.getByTestId("subtab-niches");
      const bundles = page.getByTestId("subtab-bundles");
      await expect(niches).toBeVisible();
      expect((await niches.boundingBox())!.y).toEqual((await bundles.boundingBox())!.y);
      await expect(page.locator(".sc-zero-key")).toHaveText("0 · no separation");
      for (const id of ["niche", "bundle", "pair"]) {
        if (id === "bundle") await bundles.click();
        if (id === "pair") await page.goto("/#/resonance");
        const table = page.getByTestId(`${id}-table`);
        await expect(table).toBeVisible();
        const overflow = await table.evaluate((t) => t.scrollWidth > t.parentElement!.clientWidth + 1);
        expect(overflow).toBe(viewport.width === 390);
        await expect(page.locator(".explorer-pan")).toHaveCount(overflow ? 1 : 0);
      }
      const ring = page.getByTestId("res-network");
      await ring.evaluate((el) => el.scrollIntoView({ block: "center" }));
      const blocked = await page.getByTestId("res-node").evaluateAll((nodes) => nodes.filter((node) => {
        const r = node.getBoundingClientRect();
        return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) !== node;
      }).map((node) => node.getAttribute("data-author")));
      expect(blocked).toEqual([]);
    });

    test("long-line search, preview cutoff and outline jumps stay inside the code pane", async ({ page }) => {
      await page.goto("/#/code");
      const scroller = page.getByTestId("code-scroll");
      await page.getByTestId("code-search").fill("variable-length");
      await expect(page.getByTestId("code-match-current")).toBeInViewport({ ratio: 1 });
      expect(await scroller.evaluate((el) => el.scrollLeft)).toBe(0);
      await expect(scroller.locator(".cl.is-target .cl__n")).toBeInViewport();
      await scroller.evaluate((el) => el.scrollTop = el.scrollHeight);
      await expect(page.getByTestId("code-cut")).toBeInViewport({ ratio: 1 });
      await scroller.evaluate((el) => el.scrollLeft = el.scrollWidth);
      expect(await scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
      await expect(scroller.locator(".cl__n").last()).toBeInViewport();
      await page.getByTestId("code-symbol").first().click();
      expect(await scroller.evaluate((el) => el.scrollLeft)).toBe(0);
      await expect(scroller.locator(".cl.is-target .cl__n")).toBeInViewport();
    });
  });
}
