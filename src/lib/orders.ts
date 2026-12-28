import type { Part } from "./types";

/** Where a restock order is: quotation requested, order placed, arrived at the warehouse, on the shelves. */
export type OrderStatus = "quotation" | "ordered" | "arrived" | "shelved" | "cancelled";

export interface PurchaseOrder {
  id: number;
  title: string;
  supplier_id: number | null;
  status: OrderStatus;
  notes: string | null;
  supplier_ref: string | null;
  quoted_total: number | null;
  expected_on: string | null;
  created_by: string | null;
  created_at: string;
  ordered_by: string | null;
  ordered_at: string | null;
  arrived_by: string | null;
  arrived_at: string | null;
  shelved_by: string | null;
  shelved_at: string | null;
  cancelled_by: string | null;
  cancelled_at: string | null;
}

export interface OrderLine {
  id: number;
  order_id: number;
  part_id: number;
  qty: number;
  unit_price: number | null;
  received_qty: number | null;
}

export type OrderLinePart = Pick<Part, "id" | "code" | "description" | "bin" | "unit" | "qty_on_hand" | "stock_status" | "image_path">;
export type OrderWithLines = PurchaseOrder & { purchase_order_lines: (OrderLine & { parts: OrderLinePart })[] };

export const OPEN_ORDER: OrderStatus[] = ["quotation", "ordered", "arrived"];

export const ORDER_LABEL: Record<OrderStatus, string> = {
  quotation: "Quotation requested",
  ordered: "Ordered",
  arrived: "Arrived, to shelve",
  shelved: "On the shelves",
  cancelled: "Cancelled",
};

export const ORDER_STYLE: Record<OrderStatus, string> = {
  quotation: "bg-amber-100 text-amber-800 ring-amber-200",
  ordered: "bg-sky-100 text-sky-800 ring-sky-200",
  arrived: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  shelved: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  cancelled: "bg-slate-100 text-slate-600 ring-slate-200",
};

/** The five steps shown on every order, in order. */
export const ORDER_STEPS = ["Request for quotation", "Purchase order placed", "Expected delivery", "Goods received", "On the shelves"] as const;

/** How many of the five steps are done. */
export function stepsDone(o: Pick<PurchaseOrder, "status">) {
  return { quotation: 1, ordered: 2, arrived: 4, shelved: 5, cancelled: 0 }[o.status];
}

/** Document numbers in the AutoCount style. One order carries the same number through RFQ, PO and GRN. */
const pad = (id: number) => String(id).padStart(4, "0");
export const orderRef = (id: number) => `PO-${pad(id)}`;
export const rfqRef = (id: number) => `RFQ-${pad(id)}`;
export const grnRef = (id: number) => `GRN-${pad(id)}`;
/** The newest document the order has reached: RFQ while quoting, PO once placed, GRN once goods arrive. */
export function docRef(o: Pick<PurchaseOrder, "id" | "status" | "ordered_at" | "arrived_at">) {
  if (o.arrived_at) return grnRef(o.id);
  if (o.ordered_at) return orderRef(o.id);
  return rfqRef(o.id);
}

/** Whole days from today to a yyyy-mm-dd date (negative = in the past). */
export function daysUntil(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  const target = new Date(y, m - 1, d).getTime();
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((target - today) / 86_400_000);
}

/** The note on an order that only brings what an earlier delivery left out. */
export const restNote = (from: number) => `Rest of ${orderRef(from)}`;
export const isRest = (notes: string | null | undefined) => /^Rest of PO-/.test(notes ?? "");

/** "Due in 3 days", "Due today", "2 days late" for an order still on its way. */
export function dueText(date: string) {
  const n = daysUntil(date);
  if (n === 0) return "Due today";
  if (n === 1) return "Due tomorrow";
  if (n > 1) return `Due in ${n} days`;
  return `${-n} day${n === -1 ? "" : "s"} late`;
}

/** "Arrived 2 days early" for a delivery that came, against the day it was expected. */
export function arrivedText(expected: string, arrivedAt: string) {
  const late = daysUntil(arrivedAt.slice(0, 10)) - daysUntil(expected);
  if (late === 0) return "Arrived on time";
  const n = Math.abs(late);
  return `Arrived ${n} day${n === 1 ? "" : "s"} ${late > 0 ? "late" : "early"}`;
}

/** yyyy-mm-dd for a date `days` from today, for date inputs. */
export function isoInDays(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const fmtDay = (date: string | null) => {
  if (!date) return "—";
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-MY", { day: "numeric", month: "short", year: "numeric" });
};

export const fmtRM = (n: number | null | undefined) =>
  n == null ? "—" : `RM ${Number(n).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const ORDER_SELECT =
  "*, purchase_order_lines(*, parts(id, code, description, bin, unit, qty_on_hand, stock_status, image_path))";

/** True when the database does not have the restock order tables yet (migration 0015 not run). */
export function notSetUp(err: unknown) {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: string; message?: string };
  return ["PGRST202", "PGRST204", "PGRST205", "42P01", "42703", "42883"].includes(e.code ?? "") || /purchase_order|order_id/.test(e.message ?? "");
}

export const NOT_SET_UP_MSG = "Restock orders are not set up in the database yet. An admin needs to run migration 0015 in Supabase first.";
