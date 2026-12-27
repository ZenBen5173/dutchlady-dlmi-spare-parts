import { describe, expect, it } from "vitest";
import { priceSavings, savedByMonth, shippingSavings, sumOf, warrantySavings, type PaidPrice, type PlacedOrder } from "./saved";

let id = 0;
const price = (o: Partial<PaidPrice>): PaidPrice => ({
  id: ++id, part_id: 1, supplier_id: 1, kind: "quote", unit_price: 100, qty: 1, shipping_total: null, priced_on: "2026-01-10", order_id: null, note: null,
  parts: { id: 1, code: "P1", description: "Seal" }, ...o,
});
const order = (o: Partial<PlacedOrder> & { n: number }): PlacedOrder => ({
  id: 7, title: "Order", supplier_id: 1, status: "shelved", arrived_at: "2026-03-05T04:00:00Z", purchase_order_lines: Array.from({ length: o.n }, (_, i) => ({ id: i })), ...o,
});

describe("priceSavings", () => {
  it("compares a price paid with the usual price before it", () => {
    const list = [price({ unit_price: 100 }), price({ supplier_id: 2, unit_price: 120 }), price({ kind: "paid", unit_price: 90, qty: 3, priced_on: "2026-03-01" }), price({ unit_price: 10, priced_on: "2026-04-01" })];
    expect(priceSavings(list)).toMatchObject([{ amount: 60, on: "2026-03-01", kind: "price" }]);
  });
  it("counts paying more against the total", () => {
    expect(priceSavings([price({}), price({ kind: "paid", unit_price: 110, qty: 2, priced_on: "2026-02-01" })])[0].amount).toBe(-20);
  });
  it("leaves out a first price, and one with only old prices before it", () => {
    expect(priceSavings([price({ kind: "paid" })])).toEqual([]);
    expect(priceSavings([price({ priced_on: "2023-01-01" }), price({ kind: "paid", unit_price: 50 })])).toEqual([]);
  });
});

describe("shippingSavings", () => {
  const cost = new Map([[1, 50]]);
  it("counts one delivery for an order, however many parts it holds", () => expect(shippingSavings([order({ n: 30 })], cost)[0]).toMatchObject({ amount: 50, estimated: true }));
  it("uses the order's own shipping when it is known", () => expect(shippingSavings([order({ n: 3 })], cost, new Map([[7, 20]]))[0].amount).toBe(20));
  it("needs a delivered order, two parts and a known cost", () => {
    expect(shippingSavings([order({ n: 1 }), order({ n: 2, notes: "Rest of PO-0003" }), order({ n: 2, arrived_at: null }), order({ n: 2, supplier_id: 9 })], cost)).toEqual([]);
  });
});

it("values an approved claim at the price of the part", () => {
  const claim = { movement_id: 1, updated_at: "2026-05-02T04:00:00Z", stock_movements: { qty: -2, parts: { id: 1, code: "P1", description: null, unit_price: 30, price_estimated: true } } };
  expect(warrantySavings([claim, { ...claim, stock_movements: null }])).toMatchObject([{ amount: 60, estimated: true, title: "P1" }]);
});

describe("savedByMonth", () => {
  const s = shippingSavings([order({ n: 2 }), order({ id: 8, n: 3, arrived_at: "2026-05-05T04:00:00Z" })], new Map([[1, 10]]));
  it("runs from the first saving to now, through quiet months", () => {
    expect(savedByMonth(s, new Date(2026, 5, 15))).toEqual([
      { month: "2026-03", added: 10, total: 10 }, { month: "2026-04", added: 0, total: 10 }, { month: "2026-05", added: 10, total: 20 }, { month: "2026-06", added: 0, total: 20 },
    ]);
  });
  it("keeps older savings in the total after 12 months", () => {
    const m = savedByMonth(s, new Date(2027, 3, 15));
    expect(m).toHaveLength(12);
    expect(m[0]).toEqual({ month: "2026-05", added: 10, total: 20 });
    expect(m.at(-1)!.total).toBe(sumOf(s));
    expect(savedByMonth([])).toEqual([]);
  });
});
