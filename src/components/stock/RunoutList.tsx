"use client";
import { useMemo } from "react";
import { AiMark, RiskBadge } from "@/components/model/AiPrediction";
import { PartRow } from "@/components/PartRow";
import { Skeleton } from "@/components/ui/skeleton";
import type { useStoreRisk } from "@/lib/useStoreRisk";
import { fmtDate } from "@/lib/utils";

const soon = (days: number | null) => {
  if (days === null) return "—";
  const d = Math.round(days);
  return d <= 0 ? "Today" : d === 1 ? "Tomorrow" : `In ${d} days`;
};

/** The ten parts most at risk: High before Medium, then the first to run out. Ones already at zero are in the donuts, not here. */
export function RunoutList({ store }: { store: ReturnType<typeof useStoreRisk> }) {
  const runout = useMemo(
    () =>
      store
        ?.filter((x) => x.pred.risk === "high" || x.pred.risk === "medium")
        .sort((a, b) => Number(b.pred.risk === "high") - Number(a.pred.risk === "high") || (a.pred.daysLeft ?? Infinity) - (b.pred.daysLeft ?? Infinity))
        .slice(0, 10) ?? (store as null | undefined),
    [store],
  );
  return (
    <section id="run-out" className="card scroll-mt-20 p-4">
      <h2 className="mb-2 flex items-center gap-1.5 section-title">
        Likely to run out next <AiMark />
      </h2>
      {runout === undefined ? (
        <Skeleton className="h-64" />
      ) : runout === null ? (
        <p className="text-sm text-slate-500">Couldn&apos;t load this list. Refresh to try again.</p>
      ) : runout.length ? (
        <div className="-mx-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="table-head">
                <th className="py-2 pr-2 pl-4">Part</th>
                <th className="px-4 py-2 whitespace-nowrap">In stock</th>
                <th className="px-4 py-2 whitespace-nowrap">Runs out</th>
                <th className="hidden px-4 py-2 sm:table-cell">Risk</th>
              </tr>
            </thead>
            <tbody>
              {runout.map(({ part: p, pred }, i) => (
                <PartRow key={p.id} id={p.id} name={p.description ?? p.code} image={p.image_path} index={i}>
                  <td className="px-4 py-2 whitespace-nowrap tabular-nums">
                    {p.qty_on_hand} {p.unit}
                  </td>
                  <td className="px-4 py-2 whitespace-nowrap">
                    <div className="font-medium">{soon(pred.daysLeft)}</div>
                    <div className="text-xs text-muted-foreground">{pred.stockOutDate ? fmtDate(pred.stockOutDate) : ""}</div>
                    {/* a phone has no room for a fourth column beside the name */}
                    <div className="mt-1 sm:hidden">
                      <RiskBadge pred={pred} />
                    </div>
                  </td>
                  <td className="hidden px-4 py-2 sm:table-cell">
                    <RiskBadge pred={pred} />
                  </td>
                </PartRow>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-slate-500">Nothing is expected to run out soon.</p>
      )}
    </section>
  );
}
