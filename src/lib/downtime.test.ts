import { describe, expect, it } from "vitest";
import { ASSUMED, costsFrom, expectedStop, machineKey, roughly, stopRisk, worthShowing } from "./downtime";

/** Used about once every 10 days, known well. */
const need = { alpha: 100, beta: 1000, size: 1 };
const costs = costsFrom([]);

describe("cost of downtime", () => {
  it("uses the assumed costs until a machine has its own", () => {
    const c = costsFrom([{ key: machineKey(4), value: 5000 }, { key: "hours_per_day", value: 20 }]);
    expect([c.rmPerHour(4), c.isAssumed(4), c.rmPerHour(1), c.isAssumed(1), c.hours_per_day]).toEqual([5000, false, ASSUMED.rm_per_hour, true, 20]);
  });

  it("is less likely to stop with more on the shelf or a faster delivery", () => {
    const chance = (qty: number, d: number) => expectedStop(need, qty, d, 3).chance;
    expect(chance(0, 14)).toBeCloseTo(1 - Math.exp(-1.4), 1);
    expect(chance(2, 14)).toBeLessThan(chance(0, 14));
    expect(chance(0, 3)).toBeLessThan(chance(0, 14));
    expect(expectedStop(need, 0, 0, 3)).toEqual({ chance: 0, days: 0 });
  });

  it("never counts more stopped days than an express delivery takes", () => {
    const s = expectedStop(need, 0, 200, 3);
    expect(s.days).toBeLessThanOrEqual(3 * s.chance + 1e-9);
    expect(s.days).toBeGreaterThan(2.9);
  });

  it("picks express when a stop would cost more, and waiting when it would not", () => {
    const r = stopRisk(need, 0, 14, 1, costs);
    expect(r.best).toBe("express");
    expect(r.wait.ifStopped).toBe(3 * 16 * 2000 + 500);
    expect(stopRisk(need, 0, 14, 1, costsFrom([{ key: machineKey(1), value: 1 }])).best).toBe("wait");
    expect(stopRisk(need, 0, 2, 1, costs).express).toBeNull();
  });

  it("keeps a small chance on the list when express clearly pays", () => {
    const rare = { alpha: 100, beta: 40000, size: 1 };
    const r = stopRisk(rare, 0, 14, 1, costsFrom([{ key: machineKey(1), value: 10000 }]));
    expect(r.wait.chance).toBeLessThan(0.1);
    expect(worthShowing(r)).toBe(true);
    expect(worthShowing(stopRisk(rare, 0, 14, 1, costs))).toBe(false);
  });

  it("rounds estimates to two figures", () => {
    expect([roughly(96_500), roughly(16_806), roughly(43), roughly(0)]).toEqual([97_000, 17_000, 40, 0]);
  });
});
