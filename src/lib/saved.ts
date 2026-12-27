import { isRest } from "./orders";
import { fairPrice, type PartPrice, type PriceEntry } from "./prices";

// What has really been saved, counted only from things that happened. Nothing here is a forecast.

export type SavingKind = "price" | "shipping" | "warranty";

export interface Saving {
  key: string;
  kind: SavingKind;
  /** yyyy-mm-dd */
  on: string;
  /** RM. Negative when more than the usual price was paid. */
  amount: number;
  /** Rests on a typical price or on a shipping cost, not on a bill. */
  estimated: boolean;
  title: string;
  detail: string;
  href: string;
}

type NamedPart = { id: number; code: string; description: string | null };
export type PaidPrice = PartPrice & { parts: NamedPart | null };
export interface PlacedOrder {
  id: number;
  title: string;
  supplier_id: number | null;
  status: string;
  arrived_at: string | null;
  notes?: string | null;
  purchase_order_lines: { id: number }[];
}
export interface ApprovedClaim {
  movement_id: number;
  updated_at: string;
  stock_movements: { qty: number; parts: (NamedPart & { unit_price: number | null; price_estimated: boolean }) | null } | null;
}

const cents = (n: number) => Math.round(n * 100) / 100;
const rm2 = (n: number) => `RM ${n.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** The day in the reader's own time zone. */
export const localDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const nameOf = (p: NamedPart | null) => p?.description ?? p?.code ?? "Part";

/**
 * Each price paid against the usual price just before it: the middle of every supplier's newest price from the 24 months
 * before that day. Paying more counts against the total. A first price has nothing to be compared with, so it is left out.
 */
export function priceSavings(prices: PaidPrice[]): Saving[] {
  const byPart = new Map<number, PaidPrice[]>();
  for (const p of prices) byPart.set(p.part_id, [...(byPart.get(p.part_id) ?? []), p]);
  const out: Saving[] = [];
  for (const list of byPart.values()) {
    const entries = list
      .map((p): PriceEntry => ({ key: `p${p.id}`, id: p.id, date: p.priced_on, supplierId: p.supplier_id, kind: p.kind, unit: Number(p.unit_price), qty: p.qty, shipping: null, orderId: p.order_id, note: null }))
      .sort((a, b) => b.date.localeCompare(a.date) || b.id! - a.id!);
    for (const p of list) {
      if (p.kind !== "paid") continue;
      const before = entries.filter((e) => e.date < p.priced_on);
      const usual = fairPrice({ entries: before, reference: null, referenceEstimated: false, supplierShipping: null, qty: 1, now: new Date(`${p.priced_on}T12:00:00`) });
      if (!usual) continue;
      const amount = cents((usual.base - Number(p.unit_price)) * p.qty);
      if (!amount) continue;
      out.push({
        key: `price-${p.id}`, kind: "price", on: p.priced_on, amount, estimated: false, title: nameOf(p.parts),
        detail: `${p.qty} bought at ${rm2(Number(p.unit_price))} each, usually ${rm2(usual.base)}`, href: `/parts/${p.part_id}`,
      });
    }
  }
  return out;
}

/**
 * One delivery saved for each order that came with several parts. The real number can't be known, as some parts would have
 * been ordered together anyway, so an order never counts for more than one. The shipping noted with the order's own
 * prices is used first, then the supplier's usual delivery cost.
 */
export function shippingSavings(orders: PlacedOrder[], shippingOf: Map<number, number>, paidShipping: Map<number, number> = new Map()): Saving[] {
  return orders.flatMap((o): Saving[] => {
    const n = o.purchase_order_lines.length;
    const cost = paidShipping.get(o.id) ?? shippingOf.get(o.supplier_id ?? -1) ?? 0;
    if (!o.arrived_at || isRest(o.notes) || n < 2 || cost <= 0) return [];
    return [{
      key: `ship-${o.id}`, kind: "shipping", on: localDay(o.arrived_at), amount: cents(cost), estimated: true, title: o.title,
      detail: `${n} parts in one delivery`, href: `/purchasing/orders/${o.id}`,
    }];
  });
}

/** Parts the supplier made good: the price of what was replaced. */
export function warrantySavings(claims: ApprovedClaim[]): Saving[] {
  return claims.flatMap((c): Saving[] => {
    const p = c.stock_movements?.parts;
    const amount = cents(Math.abs(c.stock_movements?.qty ?? 0) * Number(p?.unit_price ?? 0));
    if (!p || !amount) return [];
    return [{
      key: `claim-${c.movement_id}`, kind: "warranty", on: localDay(c.updated_at), amount, estimated: p.price_estimated, title: nameOf(p),
      detail: "Warranty claim approved", href: `/parts/${p.id}`,
    }];
  });
}

export interface SavedMonth {
  /** yyyy-mm */
  month: string;
  added: number;
  /** Everything saved up to the end of this month. */
  total: number;
}

/** The running total, from the first saving to this month and at most 12 months back. */
export function savedByMonth(savings: Saving[], now = new Date()): SavedMonth[] {
  if (!savings.length) return [];
  const first = savings.reduce((m, s) => (s.on < m ? s.on : m), savings[0].on).slice(0, 7);
  const out: SavedMonth[] = [];
  for (let ago = 11; ago >= 0; ago--) {
    const d = new Date(now.getFullYear(), now.getMonth() - ago, 1);
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    if (month < first) continue;
    const upTo = savings.filter((s) => s.on.slice(0, 7) <= month);
    out.push({ month, added: cents(sumOf(upTo.filter((s) => s.on.startsWith(month)))), total: cents(sumOf(upTo)) });
  }
  return out;
}

export const sumOf = (list: Saving[]) => list.reduce((t, s) => t + s.amount, 0);
