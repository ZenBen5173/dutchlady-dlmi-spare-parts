"use client";
import { PartPrediction } from "@/components/model/AiPrediction";
import { TabHeader } from "@/components/planning/common";
import { StatusBadge, usageStatus, warrantyStatus } from "@/components/ui/status-badge";
import type { Movement, Part, PartRisk } from "@/lib/types";
import { useReorderPlan } from "@/lib/useReorderPlan";
import { fmtDate } from "@/lib/utils";

const NONE: Movement[] = [];

export function UsageTab({ part, risk, moves }: { part: Part; risk: PartRisk | null; moves: Movement[] | null }) {
  const { rows: plan } = useReorderPlan(part.id, part);
  const status = usageStatus({ stock_status: part.stock_status, events: risk?.events, plan: plan?.[0] });
  const facts: [string, React.ReactNode][] = [
    ["Status", status ? <StatusBadge key="s" status={status} /> : plan === undefined ? "…" : "—"],
    ["Times taken", risk?.events ?? 0],
    ["Total taken", `${risk?.total_out ?? 0} ${part.unit}`],
    ["Last taken", risk?.last_out ? fmtDate(risk.last_out) : "Never"],
    ["Lead time", risk ? `${risk.lead_time_days} days` : "—"],
    ["Warranty", <StatusBadge key="w" status={warrantyStatus(part.warranty_months, risk?.last_out)} />],
  ];
  return (
    <>
      <TabHeader title="Usage and prediction" line="How fast this part is used, and when it is likely to run out.">
        <p><strong>Order now</strong>: it could run out before a new order arrives.</p>
        <p><strong>Reorder soon</strong>: down to its quantity limit, but it is used slowly, so the order can wait a little.</p>
        <p><strong>On track</strong>: above its limit, and enough for the way it is used.</p>
        <p><strong>No movement</strong>: nothing taken yet and stock is sitting.</p>
        <p><strong>Out of stock</strong> / <strong>Qty unknown</strong>: none left, or it needs a stock count.</p>
      </TabHeader>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <PartPrediction part={part} leadDays={risk?.lead_time_days ?? null} moves={moves ?? NONE} />
        <dl className="divide-y divide-border text-sm lg:border-l lg:border-border lg:pl-6">
          {facts.map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="text-right font-medium tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </>
  );
}
