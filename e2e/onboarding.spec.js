import { test, expect } from "./fixtures.js";

test("first launch: 3-tap setup sets the track, then the tour, and doesn't come back", async ({ page }) => {
  await page.goto("./");
  await expect(page.locator("text=Who's learning?")).toBeVisible();
  await page.locator("button", { hasText: "My child" }).click();
  await expect(page.locator("text=How do you want to learn the letters?")).toBeVisible();
  await page.locator("button", { hasText: "Row by row" }).click();
  // On the web there's no reminder step; the tour follows setup.
  await expect(page.locator("text=Who's learning?")).toHaveCount(0);
  await page.locator('button:has-text("Skip")').click();
  await expect(page.locator("button", { hasText: "Full rows" })).toBeVisible();

  await page.reload();
  await page.waitForTimeout(800);
  await expect(page.locator("text=Who's learning?")).toHaveCount(0);
});

test("Skip setup skips the tour too", async ({ page }) => {
  await page.goto("./");
  await page.locator("button", { hasText: "Skip setup" }).click();
  await expect(page.locator("text=Who's learning?")).toHaveCount(0);
  await page.waitForTimeout(800);
  await expect(page.locator('button:has-text("Skip")')).toHaveCount(0);
});
