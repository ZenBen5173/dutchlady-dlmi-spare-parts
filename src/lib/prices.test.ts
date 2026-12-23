import { describe, expect, it } from "vitest";
import { cheapest, fairPrice, landed, latestBySupplier, priceEntries, verdict, type PartOrderLine, type PartPrice } from "./prices";
import { sameSpec } from "./sameSpec";

const price = (id: number, o: Partial<PartPrice> = {}): PartPrice => ({
  id, part_id: 1, supplier_id: 1, kind: "paid", unit_price: 100, qty: 1, shipping_total: null, priced_on: "2026-06-01", order_id: null, note: null, ...o,
});
const line = (id: number, o: Record<string, unknown> = {}, lines = 1, qty = 4) =>
  ({
    id, order_id: id, qty, received_qty: null,
    purchase_orders: { id, supplier_id: 1, status: "ordered", ordered_at: "2026-05-01T04:00:00Z", quoted_total: 400, purchase_order_lines: Array.from({ length: lines }, (_, i) => ({ id: i })), ...o },
  }) as unknown as PartOrderLine;
const now = new Date("2026-12-22T00:00:00Z");
const base = { reference: 50, referenceEstimated: true, supplierShipping: 0, qty: 4, now };

describe("priceEntries", () => {
  it("works out the price from a placed order that holds only this part", () => {
    expect(priceEntries([], [line(1)])).toMatchObject([{ unit: 100, qty: 4, orderId: 1, id: null, shipping: null }]);
  });
  it("leaves out orders that cannot tell the price, or are not placed", () => {
    expect(priceEntries([], [line(1, {}, 2), line(2, { quoted_total: null }), line(3, { ordered_at: null }), line(4, { status: "cancelled" })])).toEqual([]);
  });
  it("prefers the recorded price of an order, and sorts newest first", () => {
    const e = priceEntries([price(1, { order_id: 1, unit_price: 90, priced_on: "2026-05-01" }), price(2)], [line(1)]);
    expect(e.map((x) => x.key)).toEqual(["p2", "p1"]);
  });
});

describe("fairPrice", () => {
  it("takes the middle of each supplier's newest price and adds the shipping share", () => {
    const e = priceEntries([price(1, { unit_price: 500, priced_on: "2026-01-01" }), price(2, { shipping_total: 40 }), price(3, { supplier_id: 2, unit_price: 120 })], []);
    expect(fairPrice({ ...base, entries: e })).toMatchObject({ base: 110, shippingEach: 10, total: 120, low: 110, high: 130, suppliers: 2, basis: "prices" });
  });
  it("falls back to the reference price when prices are missing or too old", () => {
    const e = priceEntries([price(1, { priced_on: "2023-01-01" })], []);
    expect(fairPrice({ ...base, entries: e })).toMatchObject({ base: 50, total: 50, shipping: null, basis: "reference", estimated: true });
    expect(fairPrice({ ...base, entries: [], reference: null })).toBeNull();
  });
});

it("compares prices", () => {
  expect(landed(10, 20, 4)).toBe(15);
  expect(landed(10, null, 4)).toBe(10);
  expect(verdict(102, 100).word).toBe("about the same");
  expect(verdict(90, 100)).toMatchObject({ word: "cheaper", tone: "green" });
  expect(verdict(110, 100).word).toBe("more expensive");
  expect(latestBySupplier(priceEntries([price(1), price(2, { priced_on: "2026-07-01", unit_price: 80 })], [])).get(1)?.unit).toBe(80);
});

describe("sameSpec", () => {
  const p = (id: number, description: string, o = {}) => ({ id, description, category: "Fastener/Key", brand: null, standard: "ISO 4035", size: null, ...o });
  it("does not match one standard in two sizes", () => {
    expect(sameSpec(p(1, "Nut, ISO4035 M10 A4"), p(2, "Nut, ISO4035 M27 A4"))).toBe(false);
  });
  it("matches the same ring under two numbers, unless the material differs", () => {
    const ring = { standard: "DIN 472", size: "42x1.75" };
    expect(sameSpec(p(1, "Retaining ring, 42.0x1.75mm DIN472", ring), p(2, "Ring 42x1.75 DIN 472", ring))).toBe(true);
    expect(sameSpec(p(1, "Ring, 42x1.75mm DIN472 A2", ring), p(2, "Ring, 42x1.75mm DIN472 A4", ring))).toBe(false);
  });
  it("needs the full bearing number and a different maker", () => {
    const b = (id: number, d: string, brand: string) => p(id, d, { category: "Bearing", standard: "Bearing 6204", brand });
    expect(sameSpec(b(1, "Bearing 6204-2RS", "SKF"), b(2, "Ball bearing 6204 2RS", "FAG"))).toBe(true);
    expect(sameSpec(b(1, "Bearing 6204-2RS", "SKF"), b(2, "Bearing 6204-ZZ", "FAG"))).toBe(false);
    expect(sameSpec(b(1, "Bearing 6204-2RS", "SKF"), b(2, "Bearing 6204-2RS", "SKF"))).toBe(false);
  });
});

it("names a cheapest supplier only when shipping cannot change it", () => {
  expect(cheapest([{ unit: 12, total: 16 }, { unit: 13, total: 15 }])).toBe(1);
  expect(cheapest([{ unit: 13, total: 15 }, { unit: 14, total: null }])).toBe(-1);
  expect(cheapest([{ unit: 13, total: 15 }, { unit: 16, total: null }])).toBe(0);
  expect(cheapest([{ unit: 10, total: null }, { unit: 12, total: null }])).toBe(0);
  expect(cheapest([{ unit: 10, total: null }, { unit: null, total: null }])).toBe(-1);
});
