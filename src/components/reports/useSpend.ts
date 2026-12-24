"use client";
import { useEffect, useState } from "react";
import { useLastSeen } from "@/lib/lastSeen";
import type { PricedPart, Usage } from "@/lib/spend";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errMsg } from "@/lib/utils";

const PART_COLS = "id, code, description, category, standard, size, qty_on_hand, qty_unknown, is_food_contact, sourcing, supplier_id, unit_price, price_estimated, image_path";
export type SpendPart = PricedPart & { image_path: string | null };
export type SpendMove = Usage & { is_simulated: boolean };
export interface Spend {
  parts: SpendPart[];
  moves: SpendMove[];
}

/** Every row: the API gives at most 1,000 at a time. Two pages are asked for together, so most lists need one wait. */
export async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 2000) {
    for (const { data, error } of await Promise.all([page(from, from + 999), page(from + 1000, from + 1999)])) {
      if (error) throw error;
      const rows = (data ?? []) as T[];
      out.push(...rows);
      if (rows.length < 1000) return out;
    }
  }
}

/**
 * Active parts with their prices, and the takes and returns of the last 12 months. ABC analysis and Savings share them,
 * so moving between the two shows the last figures at once while they are fetched again.
 */
export function useSpend(): { spend: Spend | null; error: string | null } {
  const [spend, setSpend] = useLastSeen<Spend | null>("spend", null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const sb = supabaseBrowser();
    const since = new Date();
    since.setFullYear(since.getFullYear() - 1);
    Promise.all([
      all<SpendPart>((a, b) => sb.from("parts").select(PART_COLS).eq("active", true).order("id").range(a, b)),
      all<SpendMove>((a, b) =>
        sb.from("stock_movements").select("part_id, qty, type, is_simulated").in("type", ["take", "return"]).gte("created_at", since.toISOString()).order("id").range(a, b),
      ),
    ]).then(
      ([parts, moves]) => live && setSpend({ parts: parts.map((p) => ({ ...p, unit_price: p.unit_price == null ? null : Number(p.unit_price) })), moves }),
      (e) => live && setError(errMsg(e)),
    );
    return () => {
      live = false;
    };
  }, [setSpend]);
  return { spend, error };
}
