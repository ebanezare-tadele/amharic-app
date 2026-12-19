import { FAMS, ORDERS, ANCHORS, PHRASES } from "../content.js";
import { VOCAB } from "../vocab.js";
import { WORD_FAM } from "../audio.js";

const has = (audio, k) => (audio.official && audio.official.has(k)) || audio.have.has(k);

// Pure, so it can be tested: what still has no audio at all.
export function missingAudio(audio) {
  const letters = FAMS.flatMap((f) =>
    f.chars.map((c, o) => ({ key: `${f.id}.${o}`, fam: f.id, order: o, text: c, rom: f.rom[o], gloss: `${ORDERS[o].am}, order ${o + 1}` }))
  ).filter((x) => !has(audio, x.key));
  const words = [
    ...FAMS.filter((f) => ANCHORS[f.id] && ANCHORS[f.id][0]).map((f) => {
      const a = ANCHORS[f.id];
      return { key: `${WORD_FAM.anchor}.${f.id}`, fam: WORD_FAM.anchor, order: f.id, text: a[0], rom: a[1], gloss: a[2] };
    }),
    ...PHRASES.map((p, i) => ({ key: `${WORD_FAM.phrase}.${i}`, fam: WORD_FAM.phrase, order: i, text: p[0], rom: p[1], gloss: p[2] })),
    ...VOCAB.flatMap((v) => v.words.map((w, i) => ({ key: `${v.fam}.${i}`, fam: v.fam, order: i, text: w[0], rom: w[1], gloss: w[2] }))),
  ].filter((x) => !has(audio, x.key));
  return { letters, words };
}
