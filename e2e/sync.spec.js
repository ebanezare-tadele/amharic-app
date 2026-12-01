import { test, expect } from "./fixtures.js";

// Two linked devices against a fake sync server (the Supabase RPCs are
// intercepted, nothing leaves the test). Regression test for the bug where
// opening an older device pushed its stale copy over newer progress.

const KEY = "amharic-fidel:personal:fidel:v1";
const CODE_KEY = "amharic-fidel:sync-code";

function progress(over) {
  return {
    xp: 0, startDate: 1, cards: {}, unitsDone: [], basesDone: [], sweepsDone: [], numeralsDone: [],
    streakDays: 1, streakFreezes: 0, lastDay: null, bestSpeed: 0, seenIntro: ["app-tour"], today: null,
    ...over,
  };
}

test("opening an older linked device pulls newer progress instead of overwriting it", async ({ browser }) => {
  let server = {
    progress: progress({ xp: 900, basesDone: ["b1", "b2"], cards: { "6.0": { lvl: 4, seen: 8, due: Date.now() + 9e8 } } }),
    audIndex: [], audClips: {}, audMeta: {},
  };
  const puts = [];

  const ctx = await browser.newContext();
  await ctx.route(/\/rest\/v1\/rpc\/(get_progress|put_progress)$/, async (route) => {
    const fn = route.request().url().split("/").pop();
    if (fn === "get_progress") return route.fulfill({ contentType: "application/json", body: JSON.stringify(server) });
    const body = JSON.parse(route.request().postData());
    server = body.p_state;
    puts.push(body.p_state);
    return route.fulfill({ status: 204, body: "" });
  });
  await ctx.addInitScript(([k, ck, p]) => {
    if (!localStorage.getItem(k)) {
      localStorage.setItem(k, JSON.stringify(p));
      localStorage.setItem(ck, "TESTCODE23");
    }
  }, [KEY, CODE_KEY, progress({ xp: 40, basesDone: ["b1"] })]);

  const page = await ctx.newPage();
  await page.goto("./");

  // The stale device picks up the newer XP from the server...
  await expect(page.locator(".top .chip b").nth(1)).toHaveText("900", { timeout: 10000 });
  // ...and the server still has it.
  expect(server.progress.xp).toBe(900);
  expect(server.progress.basesDone.sort()).toEqual(["b1", "b2"]);
  for (const p of puts) expect(p.progress.xp).toBeGreaterThanOrEqual(900);

  await ctx.close();
});
