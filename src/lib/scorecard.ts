import { FRESH_MONTHS, pctChange, type PartPrice } from "./prices";
import { localDay } from "./saved";

// One score for each supplier from three plain shares: orders on time, prices near the lowest, parts that did not fail early.

export interface ScoredOrder {
  id: number;
  supplier_id: number | null;
  status: string;
  ordered_at: string | null;
  expected_on: string | null;
  arrived_at: string | null;
}
export interface EarlyFailure {
  part_id: number;
  code: string;
  description: string | null;
  supplier_id: number | null;
  days_in_service: number;
}
export interface Measure {
  good: number;
  of: number;
  /** 0 to 100, or null while there is too little to go on. */
  pct: number | null;
}
export interface SupplierScore {
  supplierId: number;
  /** The average of the measures that have enough data. Null without deliveries and at least one other. */
  score: number | null;
  delivery: Measure;
  price: Measure;
  quality: Measure;
  /** Late orders, the latest first. */
  late: { id: number; days: number; waiting: boolean }[];
  /** How far their prices are above the lowest, on average, in percent. */
  above: number | null;
  failures: EarlyFailure[];
}

/** Fewer than this says more about luck than about the supplier. */
export const NEED = { delivery: 3, price: 3, quality: 5 } as const;
/** A price this close to the lowest is as good as the lowest. */
export const NEAR = 3;

const DAY = 86_400_000;
const daysAfter = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
const measure = (good: number, of: number, need: number): Measure => ({ good, of, pct: of >= need ? Math.round((good / of) * 100) : null });

export function scoreSuppliers(input: {
  supplierIds: number[];
  orders: ScoredOrder[];
  prices: Pick<PartPrice, "part_id" | "supplier_id" | "unit_price" | "priced_on">[];
  /** Times a part with a warranty was fitted, by the supplier it comes from. */
  fitted: Map<number, number>;
  failures: EarlyFailure[];
  now?: Date;
}): SupplierScore[] {
  const now = input.now ?? new Date();
  const today = localDay(now.toISOString());

  const deliveries = new Map<number, { of: number; late: SupplierScore["late"] }>();
  for (const o of input.orders) {
    if (o.supplier_id == null || !o.ordered_at || !o.expected_on || o.status === "cancelled") continue;
    // an order still on its way says something only once it is overdue
    const days = daysAfter(o.expected_on, o.arrived_at ? localDay(o.arrived_at) : today);
    if (!o.arrived_at && days <= 0) continue;
    const d = deliveries.get(o.supplier_id) ?? { of: 0, late: [] };
    d.of++;
    if (days > 0) d.late.push({ id: o.id, days, waiting: !o.arrived_at });
    deliveries.set(o.supplier_id, d);
  }

  const cut = new Date(now);
  cut.setMonth(cut.getMonth() - FRESH_MONTHS);
  const since = localDay(cut.toISOString());
  const newest = new Map<number, Map<number, { on: string; unit: number }>>();
  for (const p of input.prices) {
    if (p.priced_on < since) continue;
    const of = newest.get(p.part_id) ?? new Map<number, { on: string; unit: number }>();
    newest.set(p.part_id, of);
    if ((of.get(p.supplier_id)?.on ?? "") < p.priced_on) of.set(p.supplier_id, { on: p.priced_on, unit: Number(p.unit_price) });
  }
  const pricing = new Map<number, { good: number; of: number; above: number }>();
  for (const offers of newest.values()) {
    if (offers.size < 2) continue;
    const low = Math.min(...[...offers.values()].map((o) => o.unit));
    for (const [sid, o] of offers) {
      const above = pctChange(o.unit, low);
      const p = pricing.get(sid) ?? { good: 0, of: 0, above: 0 };
      pricing.set(sid, { good: p.good + (above <= NEAR ? 1 : 0), of: p.of + 1, above: p.above + above });
    }
  }

  return input.supplierIds
    .map((supplierId): SupplierScore => {
      const d = deliveries.get(supplierId) ?? { of: 0, late: [] };
      const p = pricing.get(supplierId) ?? { good: 0, of: 0, above: 0 };
      const failures = input.failures.filter((f) => f.supplier_id === supplierId);
      const fitted = Math.max(input.fitted.get(supplierId) ?? 0, failures.length);
      const delivery = measure(d.of - d.late.length, d.of, NEED.delivery);
      const price = measure(p.good, p.of, NEED.price);
      const quality = measure(fitted - failures.length, fitted, NEED.quality);
      const known = [delivery, price, quality].flatMap((m) => (m.pct === null ? [] : [m.pct]));
      return {
        supplierId, delivery, price, quality, failures,
        score: delivery.pct === null || known.length < 2 ? null : Math.round(known.reduce((a, b) => a + b, 0) / known.length),
        late: d.late.sort((a, b) => b.id - a.id),
        above: price.pct === null ? null : p.above / p.of,
      };
    })
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.delivery.of - a.delivery.of || a.supplierId - b.supplierId);
}

/** The word that goes with the score, so it never rests on colour alone. */
export function grade(score: number) {
  return score >= 80 ? ({ label: "Good", tone: "green" } as const) : score >= 60 ? ({ label: "Fair", tone: "amber" } as const) : ({ label: "Weak", tone: "red" } as const);
}
