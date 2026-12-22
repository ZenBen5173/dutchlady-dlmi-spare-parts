import type { Part } from "@/lib/types";

/** What the ABC analysis and the savings view need to know about a part. */
export type PricedPart = Pick<Part, "id" | "code" | "description" | "category" | "standard" | "size" | "qty_on_hand" | "qty_unknown" | "is_food_contact" | "sourcing" | "supplier_id"> & {
  unit_price: number | null;
  /** The price is a typical one for this kind of part, not a price found for this exact part. */
  price_estimated: boolean;
};
export interface Usage {
  part_id: number;
  /** Signed change to stock: takes are negative, returns positive. */
  qty: number;
  type: string;
}

/** Units used per part: takes minus what came back unused, never below zero. */
export function unitsUsed(moves: Usage[]) {
  const by = new Map<number, number>();
  for (const m of moves) by.set(m.part_id, (by.get(m.part_id) ?? 0) - m.qty);
  for (const [id, n] of by) if (n <= 0) by.delete(id);
  return by;
}

export type AbcClass = "A" | "B" | "C";
export interface AbcRow<P extends PricedPart = PricedPart> {
  part: P;
  units: number;
  value: number;
  /** This part's share of all the money, 0 to 1. */
  share: number;
  cls: AbcClass;
}

/**
 * Ranks parts by money (units × price). A holds the parts that make up the first 80% of the money, B the next 15% and
 * C the rest. The part that crosses a line belongs to the class it started in, so A is never empty. Parts without a
 * price or without units are left out.
 */
export function abc<P extends PricedPart>(parts: P[], unitsOf: (p: P) => number): AbcRow<P>[] {
  const rows = parts
    .map((part) => ({ part, units: unitsOf(part), value: unitsOf(part) * (part.unit_price ?? 0) }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value || a.part.id - b.part.id);
  const total = rows.reduce((s, r) => s + r.value, 0);
  let before = 0;
  return rows.map((r) => {
    // a hair under the line counts as over it, so rounding can't move a part up a class
    const done = before / total + 1e-9;
    before += r.value;
    return { ...r, share: r.value / total, cls: done < 0.8 ? "A" : done < 0.95 ? "B" : "C" };
  });
}

export interface Swap<P extends PricedPart = PricedPart> {
  part: P;
  cheaper: P;
  match: "Same standard and size" | "Same type and size";
  /** RM saved on each unit. */
  perUnit: number;
  /** RM saved in a year at the last 12 months' usage. */
  perYear: number;
  /** Both prices were found for the exact part. */
  exact: boolean;
  /** The part is not marked OEM only and does not touch food, so an equivalent may be used. */
  allowed: boolean;
}

/**
 * For each part, the cheaper part in the catalogue with the same size and the same standard or type. Exact prices are
 * preferred to typical ones: two typical prices differing says little about the real parts.
 */
export function cheaperSwaps<P extends PricedPart>(parts: P[], used: Map<number, number>): Swap<P>[] {
  const norm = (s: string | null) => s?.trim().toLowerCase() || null;
  const bySize = new Map<string, P[]>();
  for (const p of parts) {
    const size = norm(p.size);
    if (size && p.unit_price) bySize.set(size, [...(bySize.get(size) ?? []), p]);
  }
  const out: Swap<P>[] = [];
  for (const group of bySize.values())
    for (const part of group) {
      const best = group
        .filter((o) => o.unit_price! < part.unit_price!)
        .map((o) => ({ o, std: !!norm(part.standard) && norm(o.standard) === norm(part.standard), type: !!norm(part.category) && norm(o.category) === norm(part.category) }))
        // two different standards of one size are different parts, whatever their type
        .filter((x) => x.std || (x.type && !(norm(part.standard) && norm(x.o.standard))))
        .sort((a, b) => Number(a.o.price_estimated) - Number(b.o.price_estimated) || a.o.unit_price! - b.o.unit_price!)[0];
      if (!best) continue;
      const perUnit = part.unit_price! - best.o.unit_price!;
      out.push({
        part,
        cheaper: best.o,
        match: best.std ? "Same standard and size" : "Same type and size",
        perUnit,
        perYear: perUnit * (used.get(part.id) ?? 0),
        exact: !part.price_estimated && !best.o.price_estimated,
        allowed: part.sourcing !== "oem_only" && !part.is_food_contact,
      });
    }
  return out.sort((a, b) => b.perYear - a.perYear || Number(b.exact) - Number(a.exact) || b.perUnit - a.perUnit);
}
