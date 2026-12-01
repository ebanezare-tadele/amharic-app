import { describe, it, expect } from "vitest";
import { isDue, reviewOrder, key, DAY } from "./state.js";

const NOW = 1_800_000_000_000;

describe("isDue", () => {
  it("is false for a letter never graded", () => {
    expect(isDue(undefined, NOW)).toBe(false);
  });

  it("counts a missed letter (level 0) as due right away", () => {
    expect(isDue({ lvl: 0, seen: 3, due: NOW }, NOW)).toBe(true);
  });

  it("is false while the interval hasn't run out", () => {
    expect(isDue({ lvl: 3, seen: 5, due: NOW + DAY }, NOW)).toBe(false);
  });

  it("is true once the interval has run out", () => {
    expect(isDue({ lvl: 3, seen: 5, due: NOW - 1 }, NOW)).toBe(true);
  });
});

describe("reviewOrder", () => {
  const pool = Array.from({ length: 10 }, (_, i) => ({ fam: i, order: 0 }));

  it("puts every due letter ahead of every non-due letter", () => {
    const cards = {
      [key(7, 0)]: { lvl: 2, seen: 4, due: NOW - DAY },
      [key(3, 0)]: { lvl: 0, seen: 1, due: NOW },
      [key(1, 0)]: { lvl: 5, seen: 9, due: NOW + 10 * DAY },
    };
    for (let run = 0; run < 20; run++) {
      const out = reviewOrder(pool, cards, NOW);
      expect(out).toHaveLength(pool.length);
      expect(new Set(out.slice(0, 2).map((p) => p.fam))).toEqual(new Set([3, 7]));
    }
  });

  it("puts the weakest due letter first", () => {
    const cards = {
      [key(2, 0)]: { lvl: 4, seen: 6, due: NOW - 5 * DAY },
      [key(8, 0)]: { lvl: 1, seen: 2, due: NOW - DAY },
    };
    expect(reviewOrder(pool, cards, NOW)[0].fam).toBe(8);
  });

  it("still returns the whole pool when nothing is due", () => {
    expect(reviewOrder(pool, {}, NOW)).toHaveLength(pool.length);
  });
});
