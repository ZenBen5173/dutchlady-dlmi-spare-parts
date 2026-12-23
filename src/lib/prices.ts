import type { PurchaseOrder } from "./orders";

export type PriceKind = "paid" | "quote" | "list";

/** A row of part_prices (migration 0017). */
export interface PartPrice {
  id: number;
  part_id: number;
  supplier_id: number;
  kind: PriceKind;
  unit_price: number;
  qty: number;
  shipping_total: number | null;
  priced_on: string;
  order_id: number | null;
  note: string | null;
}

/** An order line of one part, with its order and how many lines that order has. */
export interface PartOrderLine {
  id: number;
  order_id: number;
  qty: number;
  received_qty: number | null;
  purchase_orders: PurchaseOrder & { purchase_order_lines: { id: number }[] };
}

/** One known price of a part, wherever it came from. */
export interface PriceEntry {
  key: string;
  /** The part_prices row, when there is one to remove. */
  id: number | null;
  date: string;
  supplierId: number | null;
  kind: PriceKind;
  unit: number;
  qty: number;
  /** Shipping of the whole delivery; null when not known. */
  shipping: number | null;
  orderId: number | null;
  note: string | null;
}

export const KIND_LABEL: Record<PriceKind, string> = { paid: "Paid", quote: "Quote", list: "List price" };

const round = (n: number) => Math.round(n * 100) / 100;
const dayOf = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * Every known price of a part, newest first. An order's own line price is only a copy of the part's reference price,
 * so it is never used as a price paid. A placed order that holds nothing but this part does tell us: its total ÷ quantity.
 */
export function priceEntries(prices: PartPrice[], lines: PartOrderLine[]): PriceEntry[] {
  const out: PriceEntry[] = prices.map((p) => ({
    key: `p${p.id}`,
    id: p.id,
    date: p.priced_on,
    supplierId: p.supplier_id,
    kind: p.kind,
    unit: Number(p.unit_price),
    qty: p.qty,
    shipping: p.shipping_total == null ? null : Number(p.shipping_total),
    orderId: p.order_id,
    note: p.note,
  }));
  const recorded = new Set(prices.filter((p) => p.kind === "paid" && p.order_id != null).map((p) => p.order_id));
  for (const l of lines) {
    const o = l.purchase_orders;
    if (!o.ordered_at || o.status === "cancelled" || recorded.has(o.id)) continue;
    if (o.purchase_order_lines.length !== 1 || !(Number(o.quoted_total) > 0)) continue;
    out.push({
      key: `o${o.id}`,
      id: null,
      date: dayOf(o.ordered_at),
      supplierId: o.supplier_id,
      kind: "paid",
      unit: round(Number(o.quoted_total) / l.qty),
      qty: l.qty,
      shipping: null,
      orderId: o.id,
      note: "Order total ÷ quantity",
    });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || (b.id ?? 0) - (a.id ?? 0));
}

/** Price each once its share of the shipping is added, for an order of `qty`. */
export const landed = (unit: number, shipping: number | null, qty: number) => round(unit + (shipping ?? 0) / Math.max(1, qty));

/** How far `now` is from `before`, in percent. */
export const pctChange = (now: number, before: number) => (before > 0 ? ((now - before) / before) * 100 : 0);

/** Each supplier's newest price. `entries` must be newest first. */
export function latestBySupplier(entries: PriceEntry[]): Map<number, PriceEntry> {
  const m = new Map<number, PriceEntry>();
  for (const e of entries) if (e.supplierId != null && !m.has(e.supplierId)) m.set(e.supplierId, e);
  return m;
}

const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

export const FRESH_MONTHS = 24;

export interface FairPrice {
  /** Price each before shipping. */
  base: number;
  /** Shipping of one delivery, null when not known. */
  shipping: number | null;
  shippingEach: number;
  /** What to expect to pay each, shipping included. */
  total: number;
  low: number;
  high: number;
  suppliers: number;
  /** "reference" when no price was ever recorded and only the part's own price is known. */
  basis: "prices" | "reference";
  estimated: boolean;
}

/**
 * A fair price to pay now: the middle of each supplier's newest price (at most 24 months old), plus this order's share of
 * the shipping. With no recorded price it falls back to the part's reference price.
 */
export function fairPrice(opts: {
  entries: PriceEntry[];
  reference: number | null;
  referenceEstimated: boolean;
  supplierShipping: number | null;
  qty: number;
  now?: Date;
}): FairPrice | null {
  const cut = new Date(opts.now ?? new Date());
  cut.setMonth(cut.getMonth() - FRESH_MONTHS);
  const fresh = opts.entries.filter((e) => e.date >= dayOf(cut.toISOString()));
  const each = [...latestBySupplier(fresh).values()].map((e) => e.unit);
  const known = fresh.filter((e) => e.shipping != null).map((e) => e.shipping!);
  const shipping = known.length ? median(known) : opts.supplierShipping && opts.supplierShipping > 0 ? opts.supplierShipping : null;
  const values = each.length ? each : opts.reference && opts.reference > 0 ? [Number(opts.reference)] : [];
  if (!values.length) return null;
  const base = round(median(values));
  const shippingEach = round((shipping ?? 0) / Math.max(1, opts.qty));
  return {
    base,
    shipping,
    shippingEach,
    total: round(base + shippingEach),
    low: round(Math.min(...values) + shippingEach),
    high: round(Math.max(...values) + shippingEach),
    suppliers: each.length,
    basis: each.length ? "prices" : "reference",
    estimated: !each.length && opts.referenceEstimated,
  };
}

/** Plain verdict for a price against another one. Within 3% counts as the same. */
export function verdict(now: number, before: number): { tone: "green" | "red" | "slate"; pct: number; word: "cheaper" | "more expensive" | "about the same" } {
  const pct = pctChange(now, before);
  if (Math.abs(pct) < 3) return { tone: "slate", pct, word: "about the same" };
  return pct < 0 ? { tone: "green", pct, word: "cheaper" } : { tone: "red", pct, word: "more expensive" };
}

/**
 * Which row is surely the cheapest, or -1 when that cannot be said. `total` includes shipping; without it a row's price
 * can only go up, so a row beats it only by being below its bare price.
 */
export function cheapest(rows: { unit: number | null; total: number | null }[]): number {
  const known = rows.filter((r) => r.unit != null);
  if (known.length < 2) return -1;
  const noShipping = known.every((r) => r.total == null);
  const floor = (r: { unit: number | null; total: number | null }) => r.total ?? r.unit!;
  return rows.findIndex((r) => r.unit != null && (r.total != null || noShipping) && known.every((o) => o === r || floor(r) < floor(o)));
}
