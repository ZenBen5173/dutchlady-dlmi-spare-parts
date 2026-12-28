import type { Prediction, RiskClass } from "./stockModel";
import type { StockStatus } from "./types";

/** What the reorder plan needs to know about a part, besides what the prediction model says. */
export interface ReorderFacts {
  qty_on_hand: number;
  stock_status: StockStatus;
  /** "Alert threshold" in the part's settings: at or below this many, the part is At risk. */
  threshold: number;
  /** Reorder point typed in by a buyer, if any. */
  manual_reorder_point: number | null;
  restock_qty: number;
  effective_lead_days: number;
  shelf_life_months: number | null;
}

/** How many to order: enough for the delivery time plus 60 days, at least the restock amount, never more than its shelf life allows. */
export function orderQty(p: Pick<ReorderFacts, "qty_on_hand" | "restock_qty" | "effective_lead_days" | "shelf_life_months">, perDay: number) {
  const wanted = Math.max(p.restock_qty, Math.ceil(perDay * (p.effective_lead_days + 60)) - p.qty_on_hand);
  const cap = p.shelf_life_months != null && perDay > 0 ? Math.max(1, Math.floor(perDay * p.shelf_life_months * 30)) : Infinity;
  return Math.min(wanted, cap);
}

/**
 * The quantity limit and the prediction model together. A part is on the list when it is at its limit, or when the model
 * says it could run out before a delivery, whichever comes first. `aiDays` comes from daysToOrder.
 */
export function planReorder(p: ReorderFacts, pred: Pick<Prediction, "weekly" | "reorderPoint">, aiDays: number | null) {
  const perDay = pred.weekly / 7;
  const point = p.manual_reorder_point;
  const buyerDays = point == null ? null : p.qty_on_hand <= point ? 0 : perDay > 0 ? Math.floor((p.qty_on_hand - point) / perDay) : null;
  const days = p.qty_on_hand <= 0 ? 0 : aiDays == null ? buyerDays : buyerDays == null ? aiDays : Math.min(aiDays, buyerDays);
  const atLimit = p.stock_status === "out" || p.stock_status === "risk";
  return {
    onList: p.stock_status !== "unknown" && (atLimit || days === 0),
    /** Days until the order should be placed: 0 is now, null is not within 3 years. */
    orderIn: days,
    orderQty: orderQty(p, perDay),
    reorderAt: point ?? Math.max(p.threshold, pred.reorderPoint),
  };
}

/**
 * A part's status, from its place in the plan: "order" and "soon" are exactly the parts on Planning's list.
 * Null while the plan is not there yet.
 */
export function partStatus(p: { stock_status: StockStatus; events?: number | null; plan?: { needs_order: boolean; order_in: number | null } | null }) {
  if (p.stock_status === "unknown" || p.stock_status === "out") return p.stock_status;
  if (!p.plan) return null;
  if (p.plan.needs_order) return p.plan.order_in === 0 ? "order" : "soon";
  return (p.events ?? 0) > 0 ? "ontrack" : "nomove";
}

const RANK: Record<RiskClass, number> = { out: 0, high: 1, medium: 2, low: 3, unknown: 4 };
type Ranked = { risk: RiskClass; orderIn: number | null; daysLeft: number | null };
const by = (a: number | null, b: number | null) => (a === b ? 0 : (a ?? Infinity) - (b ?? Infinity));

/** Most urgent first: out of stock, High, Medium, then parts that are only at their limit, the soonest to order first. */
export const byUrgency = (a: Ranked, b: Ranked) => RANK[a.risk] - RANK[b.risk] || by(a.orderIn, b.orderIn) || by(a.daysLeft, b.daysLeft);
