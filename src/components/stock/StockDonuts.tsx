"use client";
import { useEffect } from "react";
import { HelpPopover } from "@/components/ui/help-popover";
import { SheenRing } from "@/components/ui/sheen-ring";
import { Skeleton } from "@/components/ui/skeleton";
import { useLastSeen } from "@/lib/lastSeen";
import { supabaseBrowser } from "@/lib/supabase/client";

function RiskHelp() {
  return (
    <HelpPopover label="What do the risk levels mean?">
      <p><strong>Out of stock</strong>: none left on the shelf.</p>
      <p><strong>High</strong>: at the current usage rate it will run out before a new order can arrive (stock lasts no longer than the supplier lead time), or only 1 is left.</p>
      <p><strong>Medium</strong>: it will run out within twice the supplier lead time, so order soon.</p>
      <p><strong>Low</strong>: enough stock for more than twice the lead time, or no recent usage.</p>
    </HelpPopover>
  );
}

type RiskCounts = Record<(typeof RISK_LEVELS)[number], number>;
const RISK_LEVELS = ["out", "high", "medium", "low"] as const;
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
export function StockDonuts({ kpi }: { kpi: Kpis | null | undefined }) {
  const [risk, setRisk] = useLastSeen<RiskCounts | null | undefined>("risk-counts", undefined);
  useEffect(() => {
    const sb = supabaseBrowser();
    // counted in the database: the API returns at most 1,000 rows
    Promise.all(RISK_LEVELS.map((l) => sb.from("part_risk").select("part_id", { count: "exact", head: true }).eq("risk_level", l))).then((levels) =>
      setRisk(levels.every((x) => x.count !== null) ? (Object.fromEntries(RISK_LEVELS.map((l, i) => [l, levels[i].count])) as RiskCounts) : null),
    );
  }, [setRisk]);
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
              { label: "Low stock", value: kpi.at_risk, tint: COLORS.risk },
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
        {risk === undefined ? (
          <Skeleton className="h-44" />
        ) : risk ? (
          <SheenRing
            caption="parts"
            segments={[
              { label: "Out of stock", value: risk.out, tint: COLORS.out },
              { label: "High", value: risk.high, tint: COLORS.high },
              { label: "Medium", value: risk.medium, tint: COLORS.medium },
              { label: "Low", value: risk.low, tint: COLORS.ok },
            ]}
          />
        ) : (
          <p className="text-sm text-slate-500">Couldn&apos;t load risk levels. Refresh to try again.</p>
        )}
      </section>
    </div>
  );
}
