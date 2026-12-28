"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePredictions } from "@/components/model/AiPrediction";
import { all } from "@/components/reports/useSpend";
import { isoInDays } from "@/lib/orders";
import { byUrgency, planReorder } from "@/lib/reorder";
import { daysToOrder, type Prediction } from "@/lib/stockModel";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { StockStatus } from "@/lib/types";
import { useStockModel } from "@/lib/useStockModel";

/** What the database knows about a part to reorder. */
interface Facts {
  part_id: number;
  code: string;
  description: string | null;
  image_path: string | null;
  qty_on_hand: number;
  stock_status: StockStatus;
  is_critical: boolean;
  unit: string;
  supplier_id: number | null;
  supplier_name: string | null;
  shipping_cost: number | null;
  unit_price: number | null;
  price_estimated: boolean;
  lead_time_days: number;
  holiday_days: number;
  effective_lead_days: number;
  manual_reorder_point: number | null;
  shelf_life_months: number | null;
}
type Limits = { id: number; threshold: number; restock_qty: number };

/** A part with its reorder plan: the quantity limit and the prediction model together. */
export interface Suggestion extends Facts {
  pred: Prediction;
  days_of_cover: number | null;
  runout_date: string | null;
  effective_reorder_point: number;
  suggested_order_qty: number;
  /** On the list: at its limit, or likely to run out before a delivery. */
  needs_order: boolean;
  /** Days until the order should go out: 0 is today, null is not within 3 years. */
  order_in: number | null;
  order_by_date: string | null;
}

const COLS =
  "part_id, code, description, image_path, qty_on_hand, stock_status, is_critical, unit, supplier_id, supplier_name, shipping_cost, unit_price, price_estimated, lead_time_days, holiday_days, effective_lead_days, manual_reorder_point, shelf_life_months";
type Loaded = { facts: (Facts & Limits & { qty_unknown: boolean })[]; lead: Map<number, number> };
const NONE: Loaded = { facts: [], lead: new Map() };

/**
 * Every part with its reorder plan, most urgent first, or only the part given. Undefined while loading, null if it fails.
 * It loads again when `version` changes. `aiDown` means the model could not learn the history, so only the quantity limits count.
 */
export function useReorderPlan(partId?: number, version?: unknown) {
  const [data, setData] = useState<Loaded | null | undefined>(undefined);
  const { model, nParts, error } = useStockModel();
  const asked = useRef(0);
  const reload = useCallback(async () => {
    const ask = ++asked.current;
    const sb = supabaseBrowser();
    try {
      const [facts, limits] = await Promise.all([
        all<Facts>((a, b) => {
          const q = sb.from("reorder_suggestions").select(COLS).neq("stock_status", "unknown");
          return (partId == null ? q : q.eq("part_id", partId)).order("part_id").range(a, b);
        }),
        all<Limits>((a, b) => {
          const q = sb.from("parts").select("id, threshold, restock_qty").eq("active", true);
          return (partId == null ? q : q.eq("id", partId)).order("id").range(a, b);
        }),
      ]);
      if (ask !== asked.current) return; // a newer load is on its way
      const limit = new Map(limits.map((l) => [l.id, l]));
      setData({
        facts: facts.flatMap((f) => (limit.has(f.part_id) ? [{ ...f, ...limit.get(f.part_id)!, qty_unknown: false }] : [])),
        // the same lead time as Reports and the part's own page, so all three show the same risk
        lead: new Map(facts.map((f) => [f.part_id, f.lead_time_days])),
      });
    } catch {
      if (ask === asked.current) setData(null);
    }
  }, [partId]);
  useEffect(() => {
    reload();
  }, [reload, version]);

  const { facts, lead } = data ?? NONE;
  const { predictions, ready } = usePredictions(facts, lead);
  const rows = useMemo<Suggestion[] | null | undefined>(() => {
    if (!data) return data;
    if (!ready) return undefined;
    return data.facts
      .flatMap((f) => {
        const pred = predictions.get(f.part_id);
        if (!pred) return [];
        // holidays make the delivery slower, so the order has to go out earlier
        const plan = planReorder(f, pred, daysToOrder(model, f, f.effective_lead_days, { nParts }));
        return [{ f, pred, plan, risk: pred.risk, orderIn: plan.orderIn, daysLeft: pred.daysLeft }];
      })
      .sort(byUrgency)
      .map(({ f, pred, plan }) => ({
        ...f,
        pred,
        days_of_cover: pred.daysLeft,
        runout_date: pred.stockOutDate,
        effective_reorder_point: plan.reorderAt,
        suggested_order_qty: plan.orderQty,
        needs_order: plan.onList,
        order_in: plan.orderIn,
        order_by_date: plan.orderIn == null ? null : isoInDays(plan.orderIn),
      }));
    // predictions changes whenever the model learns
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, predictions, ready]);
  return { rows, reload, aiDown: !!error && model.learned === 0 };
}
