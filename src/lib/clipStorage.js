// Personal recorded-clip storage (Voice) -- record a letter or word once
// and it plays back everywhere that letter/word appears (HearButton,
// Chant, Chart, Reader). Keyed the same way progress cards are: "fam.order".
// No React here; used by several components, so factored out on its own
// rather than tied to Voice specifically.

const audCache = new Map();
const AUD_IDX_KEY = "aud:index";
// When each clip was last recorded or deleted, per "fam.order" key:
// { t: ms timestamp, del: true if the latest change was a delete }.
// Sync uses this to merge two devices' recordings clip by clip (newest
// change wins) so a deleted clip doesn't come back from the server.
export const AUD_META_KEY = "aud:meta";

async function touchMeta(k, del) {
  let meta = {};
  try {
    const r = await window.storage.get(AUD_META_KEY);
    meta = (r && r.value && JSON.parse(r.value)) || {};
  } catch (e) {
    meta = {};
  }
  meta[k] = del ? { t: Date.now(), del: true } : { t: Date.now() };
  await window.storage.set(AUD_META_KEY, JSON.stringify(meta));
}

// After sync writes merged clips straight to storage, drop anything
// cached from before so playback picks up the new versions.
export function clearClipCache() {
  audCache.clear();
}

// have = Set of "fam.order" strings with a personal recording saved.
export async function loadAudIndex() {
  try {
    const r = await window.storage.get(AUD_IDX_KEY);
    return new Set(JSON.parse(r.value));
  } catch (e) {
    return new Set();
  }
}

async function readMap(f) {
  try {
    const r = await window.storage.get("aud:f" + f);
    return JSON.parse(r.value) || {};
  } catch (e) {
    return {};
  }
}

export async function getClip(f, o) {
  const ck = `${f}.${o}`;
  if (audCache.has(ck)) return audCache.get(ck);
  const m = await readMap(f);
  Object.entries(m).forEach(([oo, v]) => audCache.set(`${f}.${oo}`, v));
  return m[o] || null;
}

// Recordings and lesson progress share this browser's one small storage
// area (about 5MB, and on iPhone effectively closer to half that). If
// recordings filled it, progress would quietly stop saving too, so
// recordings get a budget well under the limit and a new clip that
// would exceed it is refused with a clear message instead.
export const CLIP_BUDGET_CHARS = 1_800_000;

export function clipStorageChars() {
  let n = 0;
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.includes(":aud:f")) n += (window.localStorage.getItem(k) || "").length;
    }
  } catch {
    // Storage unreadable: report 0 and let the save itself fail loudly.
  }
  return n;
}

export class ClipBudgetError extends Error {}

export async function putClip(f, o, url) {
  const m = await readMap(f);
  const replacing = (m[o] || "").length;
  if (clipStorageChars() - replacing + url.length > CLIP_BUDGET_CHARS) {
    throw new ClipBudgetError("Recording space is full. Delete a few recordings to make room.");
  }
  m[o] = url;
  await window.storage.set("aud:f" + f, JSON.stringify(m));
  audCache.set(`${f}.${o}`, url);
  const idx = await loadAudIndex();
  idx.add(`${f}.${o}`);
  await window.storage.set(AUD_IDX_KEY, JSON.stringify([...idx]));
  await touchMeta(`${f}.${o}`, false);
  return idx;
}

// Anyone should be able to pull back something they recorded — including by
// mistake, or a clip they've decided they don't want anymore.
export async function deleteClip(f, o) {
  const m = await readMap(f);
  delete m[o];
  await window.storage.set("aud:f" + f, JSON.stringify(m));
  audCache.delete(`${f}.${o}`);
  const idx = await loadAudIndex();
  idx.delete(`${f}.${o}`);
  await window.storage.set(AUD_IDX_KEY, JSON.stringify([...idx]));
  await touchMeta(`${f}.${o}`, true);
  return idx;
}
