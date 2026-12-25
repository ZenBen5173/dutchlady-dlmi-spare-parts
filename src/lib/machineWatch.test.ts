import { describe, expect, it } from "vitest";
import { machineWarnings, normalText, warningText, type WatchMove } from "./machineWatch";

const NOW = Date.parse("2026-12-01T08:00:00Z");
let id = 0;
const take = (daysAgo: number, over: Partial<WatchMove> = {}): WatchMove => ({
  id: ++id, part_id: 1, machine_id: 1, type: "take", qty: -1, reason: "Wear replacement", created_at: new Date(NOW - daysAgo * 86_400_000).toISOString(), ...over,
});
/** Other parts used now and then, as in any store. */
const store = () => Array.from({ length: 60 }, (_, i) => take(5 + i * 6, { part_id: 100 + (i % 30) }));
const steady = (every: number, from = every) => Array.from({ length: Math.floor((360 - from) / every) }, (_, i) => take(from + i * every));
const find = (moves: WatchMove[], checks = [] as Parameters<typeof machineWarnings>[1]) => machineWarnings([...store(), ...moves], checks, NOW).filter((w) => w.part_id === 1);

describe("machine warnings", () => {
  it("stays quiet at the normal pace", () => {
    expect(find(steady(30, 10))).toEqual([]);
    expect(machineWarnings([...store(), ...steady(10)], [], NOW)).toEqual([]);
  });

  it("warns when a machine uses far more than normal, whatever other machines do", () => {
    const moves = [...steady(45, 40), take(0, { qty: -4 })];
    const [w] = find(moves);
    expect(w).toMatchObject({ kind: "often", machine_id: 1, used: 4 });
    expect(w.normal).toBeLessThan(1.2);
    expect(find([...steady(45, 40), take(0, { qty: -4, machine_id: 2 })])).toEqual([]);
  });

  it("does not count what came back", () => {
    expect(find([...steady(45, 40), take(1, { qty: -4 }), take(0, { type: "return", qty: 3 })]).filter((w) => w.kind === "often")).toEqual([]);
  });

  it("warns when a part fails long before its time, but not when it was changed on schedule", () => {
    const [w] = find([...steady(60, 6), take(0)]);
    expect(w).toMatchObject({ kind: "early", lasted: 6, usual: 60 });
    expect(warningText(w)).toBe("Replaced after 6 days, normally 60 days");
    expect(find([...steady(60, 6), take(0, { reason: "Planned maintenance" })])).toEqual([]);
  });

  it("needs a history to compare with", () => {
    expect(machineWarnings([take(20), take(10), take(0, { qty: -5 })], [], NOW)).toEqual([]);
    expect(find([take(0, { qty: -5 })])).toEqual([]);
  });

  it("goes away when checked, until the part is used there again", () => {
    const moves = [...steady(45, 40), take(2, { qty: -4 })];
    const check = [{ machine_id: 1, part_id: 1, checked_at: new Date(NOW - 86_400_000).toISOString() }];
    expect(find(moves)).toHaveLength(1);
    expect(find(moves, check)).toEqual([]);
    expect(find([...moves, take(0)], check)).toHaveLength(1);
  });

  it("says rare use in words", () => {
    expect([normalText(2.2), normalText(0.8), normalText(0.25)]).toEqual(["normally 2", "normally 1", "normally 1 every 4 months"]);
  });
});
