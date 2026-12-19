import { test, expect } from "./fixtures.js";

test("More tab opens short (collapsed sections) and expands on tap", async ({ page }) => {
  await page.goto("./");
  await page.locator('button:has-text("Skip")').click().catch(() => {});
  await page.locator(".tab", { hasText: "more" }).first().click();

  await expect(page.locator("text=Ge'ez numerals")).toBeVisible();

  const anchorsHeader = page.locator("button", { hasText: "Anchor words" });
  await expect(anchorsHeader).toContainText("▸");
  await expect(page.locator("text=record it")).toHaveCount(0);

  await anchorsHeader.click();
  await expect(anchorsHeader).toContainText("▾");
  await expect(page.locator("text=record it").first()).toBeVisible();
});

test("More tab: tapping a numeral opens its detail panel, closing it removes it", async ({ page }) => {
  await page.goto("./");
  await page.locator('button:has-text("Skip")').click().catch(() => {});
  await page.locator(".tab", { hasText: "more" }).first().click();

  await page.locator("button", { hasText: "haya" }).click();
  await expect(page.locator(".card .gz", { hasText: "፳" })).toBeVisible();
  await expect(page.locator("text=tens digit")).toBeVisible();

  // Tapping a different numeral swaps the panel to that one instead.
  await page.locator("button", { hasText: "meto" }).click();
  await expect(page.locator("text=The hundred.")).toBeVisible();

  await page.locator(".card button:has-text(\"✕\")").click();
  await expect(page.locator("text=The hundred.")).toHaveCount(0);
});

test("More tab: typing a name renders its fidel spelling", async ({ page }) => {
  await page.goto("./");
  await page.locator('button:has-text("Skip")').click().catch(() => {});
  await page.locator(".tab", { hasText: "more" }).first().click();

  await expect(page.locator("text=Spell it in fidel")).toBeVisible();
  const input = page.locator('input[placeholder="e.g. David"]');
  await expect(page.locator(".gz", { hasText: "ጃ" })).toHaveCount(0);

  await input.fill("Jack");
  await expect(page.locator(".gz", { hasText: "ጃ" })).toBeVisible();
  await expect(page.locator(".gz", { hasText: "ክ" })).toBeVisible();

  await input.fill("");
  await expect(page.locator(".gz", { hasText: "ጃ" })).toHaveCount(0);
});

test("More tab: the four topic sections start collapsed and open to their words", async ({ page }) => {
  await page.goto("./");
  await page.locator('button:has-text("Skip")').click().catch(() => {});
  await page.locator(".tab", { hasText: "more" }).first().click();

  for (const [title, word, gloss] of [
    ["Date and time", "ዛሬ", "today"],
    ["Family", "እናት", "mother"],
    ["Colors", "ቀይ", "red"],
    ["Directions", "ግራ", "left"],
  ]) {
    const header = page.locator("button", { hasText: title });
    await expect(header).toContainText("▸");
    await header.click();
    await expect(header).toContainText("▾");
    const entry = page.locator(".gz", { hasText: new RegExp(`^${word}$`) }).first();
    await expect(entry).toBeVisible();
    await expect(page.locator(`text=${gloss}`).first()).toBeVisible();
    await header.click();
    await expect(header).toContainText("▸");
  }
});

test("More tab: Needs a voice lists only what has no built-in clip or recording", async ({ page }) => {
  await page.goto("./");
  await page.locator('button:has-text("Skip")').click().catch(() => {});
  await page.locator(".tab", { hasText: "more" }).first().click();

  const header = page.locator("button", { hasText: "Needs a voice" });
  await expect(header).toContainText(/Needs a voice \(\d+\)/);
  await expect(header).toContainText("▸");
  await header.click();

  const rows = page.getByTestId("needs-voice-row");
  // ቀ never got a clip that passed verification; ለ has one.
  await expect(rows.filter({ hasText: "ቀ" }).first()).toBeVisible();
  await expect(rows.filter({ hasText: /^ለ/ })).toHaveCount(0);
  await expect(rows.first().locator("text=record it")).toBeVisible();
});
