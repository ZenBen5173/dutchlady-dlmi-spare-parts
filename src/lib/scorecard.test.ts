import { describe, expect, it } from "vitest";
import { grade, scoreSuppliers, type EarlyFailure, type ScoredOrder } from "./scorecard";

const now = new Date(2026, 5, 15, 12);
const order = (id: number, supplier_id: number, expected_on: string | null, arrived: string | null, status = arrived ? "shelved" : "ordered"): ScoredOrder => ({
  id, supplier_id, status, ordered_at: "2026-01-01T04:00:00Z", expected_on, arrived_at: arrived && `${arrived}T04:00:00Z`,
});
const price = (part_id: number, supplier_id: number, unit_price: number, priced_on = "2026-02-01") => ({ part_id, supplier_id, unit_price, priced_on });
const fail = (supplier_id: number): EarlyFailure => ({ part_id: 1, code: "P", description: null, supplier_id, days_in_service: 9 });
const run = (o: Partial<Parameters<typeof scoreSuppliers>[0]>) => scoreSuppliers({ supplierIds: [1, 2], orders: [], prices: [], fitted: new Map(), failures: [], now, ...o });
const three = [order(1, 1, "2026-02-10", "2026-02-10"), order(2, 1, "2026-03-10", "2026-03-08"), order(3, 1, "2026-04-10", "2026-04-14")];

describe("scoreSuppliers", () => {
  it("counts late, overdue and due orders", () => {
    const [s] = run({ orders: [...three, order(4, 1, "2026-06-10", null), order(5, 1, "2026-06-20", null), order(6, 1, null, "2026-02-02"), order(7, 1, "2026-02-01", null, "cancelled")] });
    expect(s.delivery).toEqual({ good: 2, of: 4, pct: 50 });
    expect(s.late).toEqual([{ id: 4, days: 5, waiting: true }, { id: 3, days: 4, waiting: false }]);
  });
  it("compares each supplier's newest price for the same part", () => {
    const prices = [1, 2, 3].flatMap((p) => [price(p, 1, 500, "2026-01-01"), price(p, 1, 102), price(p, 2, 100 + p * 10)]);
    prices.push(price(4, 1, 1), price(1, 3, 1, "2020-01-01"));
    const by = new Map(run({ prices }).map((s) => [s.supplierId, s]));
    expect(by.get(1)).toMatchObject({ price: { good: 3, of: 3, pct: 100 }, above: 0 });
    expect(by.get(2)!.price).toEqual({ good: 0, of: 3, pct: 0 });
  });
  it("averages what is known and never scores without deliveries", () => {
    const list = run({ orders: three, fitted: new Map([[1, 10], [2, 10]]), failures: [fail(1), fail(2)] });
    expect(list[0]).toMatchObject({ supplierId: 1, score: 79, quality: { good: 9, of: 10, pct: 90 } });
    expect(list[1]).toMatchObject({ supplierId: 2, score: null });
  });
  it("gives no score on one measure or too few orders", () => {
    expect(run({ orders: three })[0].score).toBeNull();
    expect(run({ orders: three.slice(1), fitted: new Map([[1, 10]]) })[0].score).toBeNull();
  });
});

it("names the score", () => expect([80, 79, 60, 59].map((n) => grade(n).label)).toEqual(["Good", "Fair", "Fair", "Weak"]));
