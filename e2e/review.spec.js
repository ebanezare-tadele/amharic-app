import { test, expect } from "./fixtures.js";

const DAY = 86400000;

// All 34 base letters learned; every card is solid and not due for weeks
// except two: ዘ (family 20) was just missed (level 0) and ፈ (family 22)
// is a level-2 letter that came due yesterday.
function seededState() {
  const now = Date.now();
  const cards = {};
  for (let f = 0; f < 34; f++) cards[`${f}.0`] = { lvl: 5, seen: 6, due: now + 30 * DAY };
  cards["20.0"] = { lvl: 0, seen: 1, due: now - 1000 };
  cards["22.0"] = { lvl: 2, seen: 3, due: now - DAY };
  return {
    xp: 500, startDate: now - 40 * DAY, cards, unitsDone: [],
    basesDone: ["b1", "b2", "b3", "b4", "b5", "b6"], sweepsDone: [], numeralsDone: [],
    streakDays: 3, streakFreezes: 0, lastDay: null, bestSpeed: 0, seenIntro: ["app-tour", "onboarding"], today: null,
  };
}

test("review counts a missed letter as fading and actually drills the due letters", async ({ page }) => {
  await page.addInitScript((s) => {
    if (!localStorage.getItem("amharic-fidel:personal:fidel:v1")) {
      localStorage.setItem("amharic-fidel:personal:fidel:v1", JSON.stringify(s));
    }
  }, seededState());
  await page.goto("./");

  const card = page.locator("button.card", { hasText: "fading" });
  await expect(card.locator(".card-title")).toHaveText("2 letters are fading");
  await card.click();

  // Answer every question (right or wrong doesn't matter here) until the
  // session hands back to Home.
  for (let i = 0; i < 150; i++) {
    const opt = page.locator(".opt").first();
    if (!(await opt.isVisible().catch(() => false))) break;
    await opt.click();
    await page.locator("button", { hasText: "Continue" }).click();
  }
  const finish = page.locator("button", { hasText: "Done" }).first();
  if (await finish.isVisible().catch(() => false)) await finish.click();

  const [z, f] = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("amharic-fidel:personal:fidel:v1"));
    return [s.cards["20.0"].seen, s.cards["22.0"].seen];
  });
  expect(z).toBeGreaterThan(1);
  expect(f).toBeGreaterThan(3);
});

test("fonts are served from the app itself, not Google", async ({ page }) => {
  const external = [];
  page.on("request", (r) => {
    if (/fonts\.(googleapis|gstatic)\.com/.test(r.url())) external.push(r.url());
  });
  await page.goto("./");
  const ok = await page.evaluate(async () => {
    await document.fonts.load('40px "Noto Serif Ethiopic"', "ፊደል");
    return document.fonts.check('40px "Noto Serif Ethiopic"', "ፊደል");
  });
  expect(ok).toBe(true);
  expect(external).toEqual([]);
});
