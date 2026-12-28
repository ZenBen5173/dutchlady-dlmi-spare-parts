"use client";
import { useEffect } from "react";
import { HelpPopover } from "@/components/ui/help-popover";
import { SheenRing } from "@/components/ui/sheen-ring";
import { Skeleton } from "@/components/ui/skeleton";
import { useLastSeen } from "@/lib/lastSeen";
import { MODEL_CONFIG, type RiskClass } from "@/lib/stockModel";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { useStoreRisk } from "@/lib/useStoreRisk";

function RiskHelp() {
  return (
    <HelpPopover label="What do the risk levels mean?">
      <p><strong>Out of stock</strong>: none left on the shelf.</p>
      <p>The other levels come from the prediction model, the same as on each part&apos;s page: the chance the part runs out before a new order could arrive.</p>
      <p><strong>High</strong>: {MODEL_CONFIG.highP * 100}% or more.</p>
      <p><strong>Medium</strong>: {MODEL_CONFIG.mediumP * 100}% or more.</p>
      <p><strong>Low</strong>: less than that.</p>
    </HelpPopover>
  );
}

const COLORS = { out: "#dc2626", high: "#f97316", medium: "#facc15", risk: "#f59e0b", ok: "#10b981" };


export interface Kpis {
  out_of_stock: number;
  at_risk: number;
  in_stock: number;
  stock_value: number | null;
}

/** Parts by stock level. Undefined while loading, null when it could not be read. */
export function useStockKpis() {
  const [kpi, setKpi] = useLastSeen<Kpis | null | undefined>("stock-kpis", undefined);
  useEffect(() => {
    supabaseBrowser()
      .from("dashboard_kpis")
      .select("out_of_stock, at_risk, in_stock, stock_value")
      .single()
      .then(({ data }) => setKpi(data));
  }, [setKpi]);
  return kpi;
}

/** Stock status and risk level, on the home page and in Reports. */
export function StockDonuts({ kpi, store }: { kpi: Kpis | null | undefined; store: ReturnType<typeof useStoreRisk> }) {
  const count = (level: RiskClass) => store?.filter((x) => x.pred.risk === level).length ?? 0;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="card min-w-0 p-5">
        <h2 className="mb-4 section-title">Stock quantity status</h2>
        {kpi === undefined ? (
          <Skeleton className="h-44" />
        ) : kpi ? (
          <SheenRing
            caption="parts"
            segments={[
              { label: "Out of stock", value: kpi.out_of_stock, tint: COLORS.out },
              { label: "At risk", value: kpi.at_risk, tint: COLORS.risk },
              { label: "In stock", value: kpi.in_stock, tint: COLORS.ok },
            ]}
          />
        ) : (
          <p className="text-sm text-slate-500">Couldn&apos;t load stock levels. Refresh to try again.</p>
        )}
      </section>
      <section className="card min-w-0 p-5">
        <div className="mb-4 flex items-center gap-1.5">
          <h2 className="section-title">Risk level</h2>
          <RiskHelp />
        </div>
        {store === undefined ? (
          <Skeleton className="h-44" />
        ) : store ? (
          <SheenRing
            caption="parts"
            segments={[
              { label: "Out of stock", value: count("out"), tint: COLORS.out },
              { label: "High", value: count("high"), tint: COLORS.high },
              { label: "Medium", value: count("medium"), tint: COLORS.medium },
              { label: "Low", value: count("low"), tint: COLORS.ok },
            ]}
          />
        ) : (
          <p className="text-sm text-slate-500">Couldn&apos;t load risk levels. Refresh to try again.</p>
        )}
      </section>
    </div>
  );
}
