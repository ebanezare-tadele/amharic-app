// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import "./windowStorage.js";
import { mergeProgress, mergeAudio, syncNow, gatherBundle } from "./progressSync.js";
import { putClip, deleteClip } from "./clipStorage.js";

const base = (over = {}) => ({
  xp: 0, startDate: 1000, cards: {}, unitsDone: [], basesDone: [], sweepsDone: [], numeralsDone: [],
  streakDays: 1, streakFreezes: 0, lastDay: "2026-11-1", bestSpeed: 0, seenIntro: [], today: null,
  ...over,
});

describe("mergeProgress", () => {
  it("keeps newer progress when an older device syncs (the old overwrite bug)", () => {
    const phone = base({ xp: 900, basesDone: ["b1", "b2"], cards: { "0.0": { lvl: 4, seen: 9, due: 50 } }, lastDay: "2026-11-1" });
    const oldTablet = base({ xp: 100, basesDone: ["b1"], cards: { "0.0": { lvl: 1, seen: 2, due: 10 } }, lastDay: "2026-10-20" });
    const m = mergeProgress(oldTablet, phone);
    expect(m.xp).toBe(900);
    expect(m.basesDone.sort()).toEqual(["b1", "b2"]);
    expect(m.cards["0.0"].lvl).toBe(4);
  });

  it("combines letters learned on different devices", () => {
    const a = base({ cards: { "0.0": { lvl: 2, seen: 3, due: 5 } }, sweepsDone: ["s1a"] });
    const b = base({ cards: { "1.0": { lvl: 3, seen: 4, due: 6 } }, sweepsDone: ["s2a"] });
    const m = mergeProgress(a, b);
    expect(Object.keys(m.cards).sort()).toEqual(["0.0", "1.0"]);
    expect(m.sweepsDone.sort()).toEqual(["s1a", "s2a"]);
  });

  it("takes the streak from whichever device was used most recently", () => {
    const a = base({ streakDays: 12, lastDay: "2026-10-30" });
    const b = base({ streakDays: 3, lastDay: "2026-11-2" });
    expect(mergeProgress(a, b).streakDays).toBe(3);
  });

  it("doesn't let an idle device's reset streak replace an active one", () => {
    // Phone used yesterday with a 10-day streak; tablet idle for weeks is
    // opened today and has rolled itself back to 1.
    const tablet = base({ streakDays: 1, lastDay: "2026-11-2" });
    const phone = base({ streakDays: 10, lastDay: "2026-11-1" });
    const m = mergeProgress(tablet, phone);
    expect(m.streakDays).toBe(11);
    expect(m.lastDay).toBe("2026-11-2");
  });

  it("handles yesterday across a month boundary", () => {
    // Month is 0-based in day stamps: "2026-11-1" is Dec 1, "2026-10-30" is Nov 30.
    const m = mergeProgress(base({ streakDays: 1, lastDay: "2026-11-1" }), base({ streakDays: 6, lastDay: "2026-10-30" }));
    expect(m.streakDays).toBe(7);
  });

  it("compares day stamps numerically, not as text", () => {
    // "2026-9-5" sorts after "2026-10-5" as text; numerically it's earlier.
    const a = base({ streakDays: 7, lastDay: "2026-10-5" });
    const b = base({ streakDays: 2, lastDay: "2026-9-5" });
    expect(mergeProgress(a, b).streakDays).toBe(7);
  });

  it("does not undo a deliberate start-over", () => {
    const reset = base({ resetAt: 5000, xp: 0, basesDone: [] });
    const old = base({ xp: 800, basesDone: ["b1", "b2"] });
    expect(mergeProgress(reset, old).xp).toBe(0);
    expect(mergeProgress(old, reset).basesDone).toEqual([]);
  });

  it("merges same-day quest progress without double-counting", () => {
    const t = (xp, claimed) => ({ day: "2026-11-1", xp, lessonsDone: 1, correct: 4, speedPlayed: 0, claimed });
    const m = mergeProgress(base({ today: t(30, ["xp"]) }), base({ today: t(10, ["lessons"]) }));
    expect(m.today.xp).toBe(30);
    expect(m.today.claimed.sort()).toEqual(["lessons", "xp"]);
  });
});

describe("mergeAudio", () => {
  const bundle = (clips, meta) => {
    const audClips = {};
    for (const [k, v] of Object.entries(clips)) {
      const [f, o] = k.split(".");
      const m = audClips["aud:f" + f] ? JSON.parse(audClips["aud:f" + f]) : {};
      m[o] = v;
      audClips["aud:f" + f] = JSON.stringify(m);
    }
    return { audIndex: Object.keys(clips), audClips, audMeta: meta };
  };

  it("keeps recordings made on either device", () => {
    const m = mergeAudio(bundle({ "0.0": "A" }, { "0.0": { t: 1 } }), bundle({ "1.0": "B" }, { "1.0": { t: 2 } }));
    expect(m.audIndex.sort()).toEqual(["0.0", "1.0"]);
  });

  it("doesn't bring back a clip deleted after it was recorded", () => {
    const local = bundle({}, { "0.0": { t: 9, del: true } });
    const remote = bundle({ "0.0": "old" }, { "0.0": { t: 3 } });
    const m = mergeAudio(local, remote);
    expect(m.audIndex).toEqual([]);
    expect(JSON.parse(m.audClips["aud:f0"])).toEqual({});
  });

  it("lets a newer re-recording win over an older delete", () => {
    const local = bundle({}, { "0.0": { t: 3, del: true } });
    const remote = bundle({ "0.0": "new" }, { "0.0": { t: 9 } });
    expect(JSON.parse(mergeAudio(local, remote).audClips["aud:f0"])["0"]).toBe("new");
  });

  it("keeps clips from before change times were tracked", () => {
    const m = mergeAudio(bundle({ "2.3": "legacy" }, {}), { audIndex: [], audClips: {} });
    expect(m.audIndex).toEqual(["2.3"]);
  });
});

describe("syncNow", () => {
  let server;
  beforeEach(() => {
    localStorage.clear();
    server = null;
    vi.stubGlobal("fetch", vi.fn(async (url, opts) => {
      const body = JSON.parse(opts.body);
      if (url.endsWith("get_progress")) return new Response(server ? JSON.stringify(server) : "null");
      if (url.endsWith("put_progress")) { server = body.p_state; return new Response(""); }
      return new Response("", { status: 404 });
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("pulls before pushing, so opening a stale device doesn't erase newer progress", async () => {
    server = { progress: base({ xp: 900, basesDone: ["b1", "b2"] }), audIndex: [], audClips: {}, audMeta: {} };
    await window.storage.set("fidel:v1", JSON.stringify(base({ xp: 50, basesDone: ["b1"] })));
    const res = await syncNow("CODE");
    expect(server.progress.xp).toBe(900);
    expect(res.progress.xp).toBe(900);
    const local = JSON.parse((await window.storage.get("fidel:v1")).value);
    expect(local.basesDone.sort()).toEqual(["b1", "b2"]);
  });

  it("skips the push when the server already has everything", async () => {
    await window.storage.set("fidel:v1", JSON.stringify(base({ xp: 10 })));
    await syncNow("CODE");
    const calls = fetch.mock.calls.length;
    await syncNow("CODE");
    const puts = fetch.mock.calls.slice(calls).filter(([u]) => u.endsWith("put_progress"));
    expect(puts).toHaveLength(0);
  });

  it("carries recordings and deletions through the bundle", async () => {
    await putClip(4, 2, "data:audio/webm;base64,AAA");
    await putClip(4, 3, "data:audio/webm;base64,BBB");
    await deleteClip(4, 3);
    const b = await gatherBundle();
    expect(b.audIndex).toEqual(["4.2"]);
    expect(b.audMeta["4.3"].del).toBe(true);
  });
});
