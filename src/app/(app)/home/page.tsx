"use client";
import { CommandBar } from "@/components/home/CommandBar";
import { MorningBand } from "@/components/home/MorningBand";
import { RunoutList } from "@/components/stock/RunoutList";
import { StockDonuts, useStockKpis } from "@/components/stock/StockDonuts";

/** What needs action today. The full view is in Reports. */
export default function HomePage() {
  const kpi = useStockKpis();
  return (
    <div className="space-y-6 pt-2 md:pt-6">
      <MorningBand stock={kpi && { out: kpi.out_of_stock, low: kpi.at_risk }} />
      <CommandBar />
      <div className="space-y-4">
        <RunoutList />
        <StockDonuts kpi={kpi} />
      </div>
    </div>
  );
}
