import { describe, expect, it } from "vitest";
import { byMonth } from "./months";

describe("byMonth", () => {
  it("puts this month last and leaves out what is older than 12 months", () => {
    const now = new Date(2026, 1, 10);
    const at = (y: number, m: number, d: number) => new Date(y, m, d).toISOString();
    const got = byMonth(
      [
        { at: at(2026, 1, 1), n: 2 },
        { at: at(2026, 1, 9), n: 1 },
        { at: at(2025, 11, 31), n: 4 },
        { at: at(2025, 2, 1), n: 5 },
        { at: at(2025, 1, 28), n: 9 },
      ],
      now,
    );
    expect(got).toEqual([5, 0, 0, 0, 0, 0, 0, 0, 0, 4, 0, 3]);
  });
});
