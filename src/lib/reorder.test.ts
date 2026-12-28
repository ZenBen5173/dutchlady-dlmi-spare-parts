import { describe, expect, it } from "vitest";
import { byUrgency, orderQty, partStatus, planReorder, type ReorderFacts } from "./reorder";
import { daysToOrder, emptyModel, learnAll, predict, type ModelMovement } from "./stockModel";

const facts = (p: Partial<ReorderFacts> = {}): ReorderFacts => ({
  qty_on_hand: 5, stock_status: "ok", threshold: 1, manual_reorder_point: null, restock_qty: 1, effective_lead_days: 14, shelf_life_months: null, ...p,
});
const slow = { weekly: 0.07, reorderPoint: 1 };

describe("what goes on the reorder list", () => {
  it("always lists a part at its limit, even when the AI sees no hurry", () => {
    expect(planReorder(facts({ qty_on_hand: 1, stock_status: "risk" }), slow, 200)).toMatchObject({ onList: true, orderIn: 200 });
    expect(planReorder(facts({ qty_on_hand: 1, stock_status: "risk" }), slow, null)).toMatchObject({ onList: true, orderIn: null });
    expect(planReorder(facts({ qty_on_hand: 0, stock_status: "out" }), slow, 0)).toMatchObject({ onList: true, orderIn: 0 });
  });
  it("lists a part above its limit as soon as the AI says it could run out", () => {
    expect(planReorder(facts(), { weekly: 4, reorderPoint: 9 }, 0)).toMatchObject({ onList: true, orderIn: 0, reorderAt: 9 });
    expect(planReorder(facts(), slow, 40).onList).toBe(false);
  });
  it("follows the buyer's own reorder point", () => {
    expect(planReorder(facts({ manual_reorder_point: 5 }), slow, 40)).toMatchObject({ onList: true, orderIn: 0, reorderAt: 5 });
    expect(planReorder(facts({ manual_reorder_point: 3 }), slow, null)).toMatchObject({ onList: false, orderIn: 200 });
  });
  it("leaves out a part whose count is not known", () => {
    expect(planReorder(facts({ qty_on_hand: 0, stock_status: "unknown" }), slow, 0).onList).toBe(false);
  });
});

describe("the status on the Parts page", () => {
  const status = (p: Partial<ReorderFacts>, pred: { weekly: number; reorderPoint: number }, aiDays: number | null, events = 3) => {
    const f = facts(p);
    const plan = planReorder(f, pred, aiDays);
    return partStatus({ stock_status: f.stock_status, events, plan: { needs_order: plan.onList, order_in: plan.orderIn } });
  };
  it("says the same as Planning's list", () => {
    expect(status({ qty_on_hand: 0, stock_status: "out" }, slow, 0)).toBe("out");
    // far above its limit, but used fast: the old status said "Reorder soon"
    expect(status({ qty_on_hand: 9 }, { weekly: 4, reorderPoint: 9 }, 0)).toBe("order");
    // down to its limit, but used slowly: the old status said "Order now"
    expect(status({ qty_on_hand: 1, stock_status: "risk" }, slow, 200)).toBe("soon");
    expect(status({ qty_on_hand: 1, stock_status: "risk" }, slow, null, 0)).toBe("soon");
    expect(status({}, slow, 40)).toBe("ontrack");
    expect(status({}, slow, null, 0)).toBe("nomove");
    expect(status({ manual_reorder_point: 5 }, slow, 40)).toBe("order");
    expect(status({ stock_status: "unknown" }, slow, 0)).toBe("unknown");
  });
  it("waits for the plan instead of guessing", () => {
    expect(partStatus({ stock_status: "ok", events: 3 })).toBeNull();
    expect(partStatus({ stock_status: "out" })).toBe("out");
  });
});

it("orders for the delivery time plus 60 days, at least the restock amount, within the shelf life", () => {
  expect(orderQty(facts({ qty_on_hand: 2 }), 0.5)).toBe(35);
  expect(orderQty(facts({ restock_qty: 4 }), 0.01)).toBe(4);
  expect(orderQty(facts({ qty_on_hand: 2, shelf_life_months: 1 }), 0.5)).toBe(15);
});

it("puts out first, then High, then Medium, then parts only at their limit by date", () => {
  const list = [
    { n: "limit, no date", risk: "low", orderIn: null, daysLeft: null },
    { n: "limit, 90 days", risk: "low", orderIn: 90, daysLeft: 200 },
    { n: "medium", risk: "medium", orderIn: 0, daysLeft: 30 },
    { n: "out", risk: "out", orderIn: 0, daysLeft: 0 },
    { n: "limit, 20 days", risk: "low", orderIn: 20, daysLeft: 90 },
    { n: "high, 9 days", risk: "high", orderIn: 0, daysLeft: 9 },
    { n: "high, 4 days", risk: "high", orderIn: 0, daysLeft: 4 },
  ] as const;
  expect([...list].sort(byUrgency).map((x) => x.n)).toEqual(["out", "high, 4 days", "high, 9 days", "medium", "limit, 20 days", "limit, 90 days", "limit, no date"]);
});

it("dates the order for the day the AI would turn the part Medium", () => {
  const now = Date.parse("2026-12-28T00:00:00Z");
  const moves: ModelMovement[] = Array.from({ length: 20 }, (_, i) => ({
    id: i + 1, part_id: 1, type: "take", qty: -1, balance_after: null, created_at: new Date(now - (i + 1) * 9 * 86400000).toISOString(),
  }));
  const m = learnAll(emptyModel(), moves, { nParts: 100 });
  const opts = { now, nParts: 100 };
  const risk = (qty: number, lead: number) => predict(m, { id: 1, qty_on_hand: qty, lead_time_days: lead }, opts).risk;
  const wait = daysToOrder(m, { id: 1, qty_on_hand: 8 }, 14, opts)!;
  expect(wait).toBeGreaterThan(0);
  expect(risk(8, 14 + wait)).toBe("medium");
  expect(risk(8, 14 + wait - 1)).toBe("low");
  expect(daysToOrder(m, { id: 1, qty_on_hand: 1 }, 14, opts)).toBe(0);
  expect(daysToOrder(m, { id: 1, qty_on_hand: 0 }, 14, opts)).toBe(0);
  expect(daysToOrder(m, { id: 1, qty_on_hand: 500 }, 14, opts)).toBeNull();
});
