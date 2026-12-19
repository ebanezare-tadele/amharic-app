import { describe, it, expect } from "vitest";
import { missingAudio } from "./missingAudio.js";
import { FAMS, PHRASES } from "../content.js";
import { WORD_FAM } from "../audio.js";

const none = { have: new Set(), official: new Set() };

describe("missingAudio", () => {
  it("lists every letter when nothing has audio", () => {
    const { letters } = missingAudio(none);
    expect(letters).toHaveLength(FAMS.length * 7);
    expect(letters[0]).toMatchObject({ key: "0.0", text: FAMS[0].chars[0], rom: FAMS[0].rom[0] });
  });

  it("drops a letter with a built-in clip or a recording", () => {
    const audio = { have: new Set(["0.1"]), official: new Set(["0.0"]) };
    const keys = missingAudio(audio).letters.map((x) => x.key);
    expect(keys).not.toContain("0.0");
    expect(keys).not.toContain("0.1");
    expect(keys).toContain("0.2");
  });

  it("covers phrases and words with the same keys the players use", () => {
    const { words } = missingAudio(none);
    expect(words.map((x) => x.key)).toContain(`${WORD_FAM.phrase}.0`);
    const recorded = { have: new Set([`${WORD_FAM.phrase}.0`]), official: new Set() };
    expect(missingAudio(recorded).words.map((x) => x.key)).not.toContain(`${WORD_FAM.phrase}.0`);
    expect(words.filter((x) => x.fam === WORD_FAM.phrase)).toHaveLength(PHRASES.length);
  });

  it("works before the built-in manifest has loaded", () => {
    expect(() => missingAudio({ have: new Set(), official: undefined })).not.toThrow();
  });
});
