"use client";
import { useEffect, useMemo } from "react";
import { usePredictions } from "@/components/model/AiPrediction";
import { all } from "@/components/reports/useSpend";
import { useLastSeen } from "@/lib/lastSeen";
import type { Prediction } from "@/lib/stockModel";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Part } from "@/lib/types";

export type RiskPart = Pick<Part, "id" | "code" | "description" | "image_path" | "unit" | "qty_on_hand" | "qty_unknown" | "lead_time_days">;
type Loaded = { parts: RiskPart[]; lead: Map<number, number> };

const NO_PARTS: RiskPart[] = [];
const NO_LEAD = new Map<number, number>();

/** Every active part with the prediction model's risk, the same as on its own page. Undefined while loading, null if it fails. */
export function useStoreRisk(): { part: RiskPart; pred: Prediction }[] | null | undefined {
  const [data, setData] = useLastSeen<Loaded | null | undefined>("store-risk", undefined);
  useEffect(() => {
    const sb = supabaseBrowser();
    Promise.all([
      all<RiskPart>((a, b) => sb.from("parts").select("id, code, description, image_path, unit, qty_on_hand, qty_unknown, lead_time_days").eq("active", true).order("id").range(a, b)),
      all<{ part_id: number; lead_time_days: number }>((a, b) => sb.from("part_risk").select("part_id, lead_time_days").order("part_id").range(a, b)),
    ]).then(
      ([parts, risk]) => setData({ parts, lead: new Map(risk.map((r) => [r.part_id, r.lead_time_days])) }),
      () => setData(null),
    );
  }, [setData]);
  const { predictions, ready } = usePredictions(data?.parts ?? NO_PARTS, data?.lead ?? NO_LEAD);
  return useMemo(() => {
    if (!data) return data;
    if (!ready) return undefined;
    return data.parts.flatMap((part) => {
      const pred = predictions.get(part.id);
      return pred ? [{ part, pred }] : [];
    });
  }, [data, predictions, ready]);
}
