import { expect, test } from "@playwright/test";

test("renders HF-Corpus Atlas without console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("HF-Corpus");
  expect(errors).toEqual([]);
});
