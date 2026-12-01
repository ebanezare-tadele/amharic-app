// Optional cross-device sync for personal progress (xp/streak/mastery)
// and any letter/word recordings — no account, no email. A random code,
// generated on-device, is the only credential; see the progress_sync
// migration in the amharic-fidel Supabase project for how that's actually
// enforced server-side.
//
// Plain fetch() against Supabase's PostgREST RPC endpoint rather than the
// @supabase/supabase-js SDK — this only ever needs two RPC calls, and the
// full SDK (auth/realtime/storage clients included) added ~200KB to the
// app's bundle for that. Not secrets: see the comment this file used to
// have in supabaseClient.js, now folded in here — Supabase's publishable
// key is designed to be public, with row-level security on the actual
// table doing the real work.
const SUPABASE_URL = "https://mzbvnqunbcensahaohgo.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_Gm1jIrYLERtvPQ7nwCxUjg_9PhhOWLN";

async function rpc(fn, body) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      apikey: SUPABASE_ANON_KEY,
      authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Couldn't reach the server (${res.status}).${text ? " " + text.slice(0, 200) : ""}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

const CODE_STORAGE_KEY = "amharic-fidel:sync-code";
// Excludes 0/O/1/I/L — easy to misread when copying a code by hand.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const CODE_LENGTH = 10;

export function generateSyncCode() {
  const bytes = new Uint8Array(CODE_LENGTH);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

export function getSavedSyncCode() {
  try {
    return window.localStorage.getItem(CODE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveSyncCode(code) {
  try {
    if (code) window.localStorage.setItem(CODE_STORAGE_KEY, code);
    else window.localStorage.removeItem(CODE_STORAGE_KEY);
  } catch {}
}

// Other people's sync codes this device wants to watch (opt-in progress
// compare) -- entirely separate from CODE_STORAGE_KEY above, which is
// this device's OWN code. Read-only: compare never calls applyBundle,
// so watching someone's code can't overwrite anything of theirs or
// yours.
const COMPARE_STORAGE_KEY = "amharic-fidel:compare-codes";

export function getCompareCodes() {
  try {
    const raw = window.localStorage.getItem(COMPARE_STORAGE_KEY);
    const codes = raw ? JSON.parse(raw) : [];
    return Array.isArray(codes) ? codes : [];
  } catch {
    return [];
  }
}

export function saveCompareCodes(codes) {
  try {
    window.localStorage.setItem(COMPARE_STORAGE_KEY, JSON.stringify(codes));
  } catch {}
}

export async function pullBundle(code) {
  return rpc("get_progress", { p_code: code }); // null if no row for that code
}

// Opt-in progress compare uses this instead of pullBundle -- a separate,
// read-only RPC (get_compare_stats, added specifically for this) that
// computes just {xp, streakDays, masteredCount} server-side, so watching
// someone's code for compare can never pull their recordings or raw
// progress map across the wire at all, unlike get_progress which returns
// literally everything stored under that code.
export async function pullCompareStats(code) {
  return rpc("get_compare_stats", { p_code: code }); // null if no row for that code
}

export async function pushBundle(code, bundle) {
  await rpc("put_progress", { p_code: code, p_state: bundle });
}

// Everything that's currently local-only and device-specific: lesson
// progress (fidel:v1) plus every recorded clip (aud:index, each
// family's aud:f<n> map, and aud:meta, the per-clip change times).
// Reads straight from window.storage so this always reflects whatever's
// actually saved, not in-memory React state.
export async function gatherBundle() {
  const readJson = async (k, fallback) => {
    try {
      const r = await window.storage.get(k);
      return r && r.value ? JSON.parse(r.value) : fallback;
    } catch {
      return fallback;
    }
  };

  const progress = await readJson("fidel:v1", null);
  const audIndex = await readJson("aud:index", []);
  const audMeta = await readJson("aud:meta", {});

  const audClips = {};
  const seenFams = new Set();
  for (const k of audIndex) {
    const storageKey = "aud:f" + k.split(".")[0];
    if (seenFams.has(storageKey)) continue;
    seenFams.add(storageKey);
    const r = await window.storage.get(storageKey);
    if (r && r.value) audClips[storageKey] = r.value;
  }

  return { progress, audIndex, audClips, audMeta };
}

export async function applyBundle(bundle) {
  if (!bundle) return;
  if (bundle.progress) await window.storage.set("fidel:v1", JSON.stringify(bundle.progress));
  if (bundle.audIndex) await window.storage.set("aud:index", JSON.stringify(bundle.audIndex));
  if (bundle.audMeta) await window.storage.set("aud:meta", JSON.stringify(bundle.audMeta));
  if (bundle.audClips) {
    for (const [k, v] of Object.entries(bundle.audClips)) {
      await window.storage.set(k, v);
    }
  }
}

/* ============================================================
   MERGING
   Two linked devices each keep their own copy, so syncing has to
   combine them rather than let the last one to open win. Every sync
   is pull -> merge -> push, never a blind push. (The first version
   only pulled once, at link time, and then pushed on every open,
   so opening an older device erased newer progress on the server.)
   ============================================================ */

// todayStamp() is "YYYY-M-D" with a 0-based month, which doesn't sort as
// a string, so compare day stamps as numbers.
function dayNum(stamp) {
  if (!stamp) return -1;
  const [y, m, d] = String(stamp).split("-").map(Number);
  return y * 10000 + m * 100 + d;
}

function prevStamp(stamp) {
  const [y, m, d] = String(stamp).split("-").map(Number);
  const p = new Date(y, m, d - 1);
  return `${p.getFullYear()}-${p.getMonth()}-${p.getDate()}`;
}

// Streaks: bring both devices' streaks up to the later of their two days,
// then keep the longer. A device last used the day before still counts
// as continuing: say the phone was used yesterday (10 days) and the
// tablet, idle for weeks, is opened today and rolls itself back to 1.
// The phone's streak carries on to 11 today instead of being replaced
// by the tablet's 1.
function mergeStreak(local, remote) {
  const ld = dayNum(local.lastDay);
  const rd = dayNum(remote.lastDay);
  const later = ld >= rd ? local.lastDay : remote.lastDay;
  if (!later) {
    return { streakDays: Math.max(local.streakDays || 0, remote.streakDays || 0), streakFreezes: local.streakFreezes || 0, lastDay: null };
  }
  const yesterday = prevStamp(later);
  const asOfLater = (side) => {
    if (side.lastDay === later) return side.streakDays || 0;
    if (side.lastDay === yesterday) return (side.streakDays || 0) + 1;
    return 0;
  };
  const lc = asOfLater(local);
  const rc = asOfLater(remote);
  const win = lc >= rc ? local : remote;
  return { streakDays: Math.max(lc, rc), streakFreezes: win.streakFreezes || 0, lastDay: later };
}

const union = (a, b) => [...new Set([...(a || []), ...(b || [])])];

// Per letter, keep the copy that has been practiced more (higher `seen`);
// a tie goes to the later due date. XP and best speed take the max, so
// XP earned separately on two devices the same day isn't added together
// -- a small undercount, never a loss of mastery.
export function mergeProgress(local, remote) {
  if (!remote) return local;
  if (!local) return remote;
  // "Start over" on either device defines a new beginning: whichever side
  // reset most recently wins outright, so a reset isn't undone by sync.
  const lr = local.resetAt || 0;
  const rr = remote.resetAt || 0;
  if (lr > rr) return local;
  if (rr > lr) return { ...remote, track: local.track ?? remote.track };

  const cards = { ...(remote.cards || {}) };
  for (const [k, c] of Object.entries(local.cards || {})) {
    const o = cards[k];
    if (!o || (c.seen || 0) > (o.seen || 0) || ((c.seen || 0) === (o.seen || 0) && (c.due || 0) >= (o.due || 0))) {
      cards[k] = c;
    }
  }

  const streak = mergeStreak(local, remote);

  let today = local.today;
  const lt = dayNum(local.today && local.today.day);
  const rt = dayNum(remote.today && remote.today.day);
  if (rt > lt) today = remote.today;
  else if (rt === lt && local.today && remote.today) {
    today = { ...remote.today, ...local.today };
    for (const f of ["xp", "lessonsDone", "correct", "speedPlayed"]) {
      today[f] = Math.max(local.today[f] || 0, remote.today[f] || 0);
    }
    today.claimed = union(local.today.claimed, remote.today.claimed);
  }

  const starts = [local.startDate, remote.startDate].filter(Boolean);

  return {
    ...remote,
    ...local,
    cards,
    xp: Math.max(local.xp || 0, remote.xp || 0),
    bestSpeed: Math.max(local.bestSpeed || 0, remote.bestSpeed || 0),
    unitsDone: union(local.unitsDone, remote.unitsDone),
    basesDone: union(local.basesDone, remote.basesDone),
    sweepsDone: union(local.sweepsDone, remote.sweepsDone),
    numeralsDone: union(local.numeralsDone, remote.numeralsDone),
    seenIntro: union(local.seenIntro, remote.seenIntro),
    startDate: starts.length ? Math.min(...starts) : null,
    ...streak,
    today,
    ...(lr ? { resetAt: lr } : {}),
  };
}

function parseMap(v) {
  try {
    return (v && JSON.parse(v)) || {};
  } catch {
    return {};
  }
}

// Clip by clip, the newer change (recorded or deleted, per aud:meta)
// wins. A clip with no recorded time on either side is kept: it predates
// aud:meta, and keeping it is safer than dropping someone's recording.
export function mergeAudio(local, remote) {
  const lMeta = local.audMeta || {};
  const rMeta = remote.audMeta || {};
  const lHave = new Set(local.audIndex || []);
  const rHave = new Set(remote.audIndex || []);
  const keys = new Set([...lHave, ...rHave, ...Object.keys(lMeta), ...Object.keys(rMeta)]);

  const lMaps = {};
  const rMaps = {};
  const mapOf = (maps, clips, fam) => (maps[fam] ??= parseMap((clips || {})["aud:f" + fam]));

  const audMeta = {};
  const outMaps = {};
  const audIndex = [];
  for (const k of keys) {
    const [fam, order] = k.split(".");
    const lm = lMeta[k];
    const rm = rMeta[k];
    const useLocal = (lm ? lm.t : 0) >= (rm ? rm.t : 0);
    const winMeta = useLocal ? lm : rm;
    if (winMeta) audMeta[k] = winMeta;
    outMaps[fam] ??= {};
    if (winMeta && winMeta.del) continue;

    const lClip = lHave.has(k) ? mapOf(lMaps, local.audClips, fam)[order] : undefined;
    const rClip = rHave.has(k) ? mapOf(rMaps, remote.audClips, fam)[order] : undefined;
    const clip = useLocal ? lClip ?? rClip : rClip ?? lClip;
    if (clip) {
      outMaps[fam][order] = clip;
      audIndex.push(k);
    }
  }

  const audClips = {};
  for (const [fam, m] of Object.entries(outMaps)) audClips["aud:f" + fam] = JSON.stringify(m);
  return { audIndex, audClips, audMeta };
}

export function mergeBundle(local, remote) {
  if (!remote) return local;
  return { progress: mergeProgress(local.progress, remote.progress), ...mergeAudio(local, remote) };
}

// Key order and index order don't mean anything here, so compare sorted
// forms; otherwise every merge would look like a change and sync would
// rewrite and re-push on every pass.
function canon(v) {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === "object") {
    const out = {};
    for (const k of Object.keys(v).sort()) out[k] = canon(v[k]);
    return out;
  }
  return v;
}
const sameJson = (a, b) => JSON.stringify(canon(a ?? null)) === JSON.stringify(canon(b ?? null));
const sameSet = (a, b) => sameJson([...(a || [])].sort(), [...(b || [])].sort());

// One full sync for a linked device: pull, merge with what's saved here,
// write the merge back here if it brought anything new, and push it up if
// the server was missing anything. Returns what changed locally so the
// caller can refresh in-memory state.
let syncing = null;
export function syncNow(code) {
  if (syncing) return syncing;
  syncing = (async () => {
    try {
      const local = await gatherBundle();
      const remote = await pullBundle(code);
      const merged = mergeBundle(local, remote);
      const progressChanged = !sameJson(merged.progress, local.progress);
      const audioChanged = !sameSet(merged.audIndex, local.audIndex) || !sameJson(merged.audMeta, local.audMeta);
      if (progressChanged || audioChanged) {
        await applyBundle({
          progress: progressChanged ? merged.progress : null,
          ...(audioChanged ? { audIndex: merged.audIndex, audClips: merged.audClips, audMeta: merged.audMeta } : {}),
        });
      }
      if (!remote || !sameJson(merged.progress, remote.progress) || !sameSet(merged.audIndex, remote.audIndex) || !sameJson(merged.audMeta, remote.audMeta)) {
        await pushBundle(code, merged);
      }
      return { progress: progressChanged ? merged.progress : null, audioChanged, audIndex: merged.audIndex };
    } finally {
      syncing = null;
    }
  })();
  return syncing;
}
