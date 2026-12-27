import { describe, expect, it } from "vitest";
import { emptyModel, evaluate, learn, learnAll, predict, type ModelMovement } from "./stockModel";

const day = (n: number) => new Date(Date.UTC(2026, 0, 1) + n * 86400000).toISOString();
let id = 0;
const mv = (part_id: number, type: string, qty: number, d: number, extra: Partial<ModelMovement> = {}): ModelMovement => ({
  id: ++id,
  part_id,
  type,
  qty,
  balance_after: null,
  created_at: day(d),
  ...extra,
});

describe("stock model", () => {
  it("learns one movement at a time and raises the usage of a part that is taken often", () => {
    const m = emptyModel();
    const now = Date.UTC(2026, 3, 1);
    learn(m, mv(2, "take", -1, 0)); // another part, so the store has a baseline
    const before = predict(m, { id: 1, qty_on_hand: 5 }, { now, nParts: 100 }).weekly;
    for (let d = 0; d < 90; d += 7) learn(m, mv(1, "take", -1, d));
    const after = predict(m, { id: 1, qty_on_hand: 5 }, { now, nParts: 100 });
    expect(after.weekly).toBeGreaterThan(before * 5);
    expect(after.weekly).toBeGreaterThan(0.5);
    expect(after.weekly).toBeLessThan(1.5);
    expect(m.learned).toBe(14);
  });

  it("gives the same model whether learned live or replayed in one go", () => {
    const rows = [mv(1, "take", -2, 1), mv(1, "return", 1, 2), mv(3, "receive", 5, 3, { balance_after: 5 }), mv(1, "take", -1, 9, { reason: "Damaged" })];
    const live = emptyModel();
    rows.forEach((r) => learn(live, r));
    const batch = learnAll(emptyModel(), rows);
    expect(batch.parts[1].U).toBeCloseTo(live.parts[1].U);
    expect(batch.parts[1].spoiled).toBe(1);
    expect(batch.parts[3].balance).toBe(5);
  });

  it("classifies risk and gives a stock-out date and reorder point", () => {
    const m = emptyModel();
    for (let d = 0; d < 120; d += 3) learn(m, mv(1, "take", -1, d));
    const now = Date.UTC(2026, 3, 30);
    const low = predict(m, { id: 1, qty_on_hand: 200, lead_time_days: 14 }, { now, nParts: 10 });
    const high = predict(m, { id: 1, qty_on_hand: 2, lead_time_days: 14 }, { now, nParts: 10 });
    expect(low.risk).toBe("low");
    expect(high.risk).toBe("high");
    expect(high.stockOutDate).not.toBeNull();
    expect(high.reorderPoint).toBeGreaterThanOrEqual(4);
    expect(predict(m, { id: 1, qty_on_hand: 0 }, { now }).risk).toBe("out");
    expect(predict(m, { id: 1, qty_on_hand: 3, qty_unknown: true }, { now }).risk).toBe("unknown");
  });

  it("scores itself only on movements it has not learned yet", () => {
    const rows: ModelMovement[] = [];
    for (let d = 0; d < 200; d += 5) rows.push(mv(1, "take", -1, d));
    const e = evaluate(rows, { nParts: 10 });
    expect(e.forecasts).toBeGreaterThan(10);
    expect(e.rmseModel).toBeLessThan(e.rmseNaive);
    // it says no until the first 30 days have played out, since the yes/no cut-off is learned from known outcomes only
    expect(e.usage.model.accuracy).toBeGreaterThan(0.7);
    expect(e.usage.model.recall).toBeGreaterThan(0.7);
  });

  it("looks over the whole lead time for stock-outs, not only the usage window", () => {
    const day = (d: number) => new Date(Date.parse("2026-01-01T00:00:00Z") + d * 86_400_000).toISOString();
    const row = (id: number, d: number, part_id: number, qty: number, balance_after: number) => ({ id, part_id, type: qty > 0 ? "receive" : "take", qty, balance_after, reason: null, created_at: day(d) }) as ModelMovement;
    const rows = [row(1, 0, 1, 20, 20), ...Array.from({ length: 20 }, (_, i) => row(2 + i, 5 * (i + 1), 1, -1, 19 - i)), row(99, 200, 2, 5, 5)];
    // it runs out on day 100, so the weekly checks on days 42 to 98 come within 60 days of it
    expect(evaluate(rows, { nParts: 10, leadDays: () => 60 }).stockout!.model.positives).toBe(9);
  });
});
