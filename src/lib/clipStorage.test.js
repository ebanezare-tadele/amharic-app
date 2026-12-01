// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import "./windowStorage.js";
import { putClip, clipStorageChars, CLIP_BUDGET_CHARS, ClipBudgetError } from "./clipStorage.js";

describe("recording budget", () => {
  beforeEach(() => localStorage.clear());

  it("counts only recording storage", async () => {
    await window.storage.set("fidel:v1", "x".repeat(5000));
    await putClip(1, 0, "a".repeat(1000));
    expect(clipStorageChars()).toBeGreaterThanOrEqual(1000);
    expect(clipStorageChars()).toBeLessThan(2000);
  });

  it("refuses a clip that would push recordings past the budget", async () => {
    const big = "a".repeat(300000);
    let saved = 0;
    await expect(
      (async () => {
        for (let i = 0; i < 20; i++) {
          await putClip(i, 0, big);
          saved++;
        }
      })()
    ).rejects.toBeInstanceOf(ClipBudgetError);
    expect(saved * big.length).toBeLessThanOrEqual(CLIP_BUDGET_CHARS);
  });

  it("allows re-recording the same letter when space is tight", async () => {
    const big = "a".repeat(300000);
    for (let i = 0; i < 5; i++) await putClip(i, 0, big);
    await expect(putClip(4, 0, big)).resolves.toBeDefined();
  });
});
