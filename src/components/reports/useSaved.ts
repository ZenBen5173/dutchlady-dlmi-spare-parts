"use client";
import { useEffect, useState } from "react";
import { useLastSeen } from "@/lib/lastSeen";
import { priceSavings, shippingSavings, warrantySavings, type ApprovedClaim, type PaidPrice, type PlacedOrder, type Saving } from "@/lib/saved";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errMsg } from "@/lib/utils";
import { all } from "./useSpend";

/** Every saving that really happened, newest first. */
export function useSaved(): { saved: Saving[] | null; error: string | null } {
  const [saved, setSaved] = useLastSeen<Saving[] | null>("saved", null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const sb = supabaseBrowser();
    Promise.all([
      all<PaidPrice>((a, b) => sb.from("part_prices").select("*, parts(id, code, description)").order("id").range(a, b)),
      all<PlacedOrder>((a, b) => sb.from("purchase_orders").select("id, title, supplier_id, status, notes, arrived_at, purchase_order_lines(id)").not("arrived_at", "is", null).order("id").range(a, b)),
      all<ApprovedClaim>((a, b) =>
        sb.from("warranty_claims").select("movement_id, updated_at, stock_movements(qty, parts(id, code, description, unit_price, price_estimated))").eq("status", "approved").order("movement_id").range(a, b),
      ),
      all<{ id: number; shipping_cost: number | null }>((a, b) => sb.from("suppliers").select("id, shipping_cost").order("id").range(a, b)),
    ]).then(
      ([prices, orders, claims, suppliers]) => {
        if (!live) return;
        const usual = new Map(suppliers.map((s) => [s.id, Number(s.shipping_cost ?? 0)]));
        const paid = new Map(prices.flatMap((p) => (p.kind === "paid" && p.order_id != null && p.shipping_total != null ? [[p.order_id, Number(p.shipping_total)] as const] : [])));
        setSaved([...priceSavings(prices), ...shippingSavings(orders, usual, paid), ...warrantySavings(claims)].sort((a, b) => b.on.localeCompare(a.on) || b.amount - a.amount));
      },
      (e) => live && setError(errMsg(e)),
    );
    return () => {
      live = false;
    };
  }, [setSaved]);
  return { saved, error };
}
