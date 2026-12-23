"use client";
import { useEffect } from "react";
import { PartRow } from "@/components/PartRow";
import { Skeleton } from "@/components/ui/skeleton";
import { useLastSeen } from "@/lib/lastSeen";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { PartRisk } from "@/lib/types";
import { cn, fmtDate } from "@/lib/utils";

type Runout = PartRisk & { image_path: string | null; unit: string };

/** The ten parts that will run out first. Ones already at zero are in the donuts, not here. Null if it fails. */
async function loadRunout(): Promise<Runout[] | null> {
  const sb = supabaseBrowser();
  const { data, error } = await sb
    .from("part_risk")
    .select("*")
    .in("risk_level", ["high", "medium"])
    .not("days_of_cover", "is", null)
    .order("days_of_cover")
    .limit(10);
  if (error) return null;
  const next = (data ?? []) as PartRisk[];
  if (!next.length) return [];
  const { data: parts } = await sb
    .from("parts")
    .select("id, image_path, unit")
    .in("id", next.map((p) => p.part_id));
  const byId = new Map((parts ?? []).map((p) => [p.id as number, p as { image_path: string | null; unit: string }]));
  return next.map((p) => ({ ...p, image_path: byId.get(p.part_id)?.image_path ?? null, unit: byId.get(p.part_id)?.unit ?? "" }));
}
const soon = (days: number | null) => (days === null ? "—" : days <= 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`);

/** The parts that run out first, on the home page and in Reports. */
export function RunoutList() {
  // undefined while loading
  const [runout, setRunout] = useLastSeen<Runout[] | null | undefined>("runout", undefined);
  useEffect(() => {
    loadRunout().then(setRunout, () => setRunout(null));
  }, [setRunout]);
  return (
    <section id="run-out" className="card scroll-mt-20 p-4">
      <h2 className="mb-2 section-title">Likely to run out next</h2>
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
              {runout.map((p, i) => (
                <PartRow key={p.part_id} id={p.part_id} name={p.description ?? p.code} image={p.image_path} index={i}>
                  <td className="px-4 py-2 whitespace-nowrap tabular-nums">
                    {p.qty_on_hand} {p.unit}
                  </td>
                  <td className="px-4 py-2 whitespace-nowrap">
                    <div className="font-medium">{soon(p.days_of_cover)}</div>
                    <div className="text-xs text-muted-foreground">{fmtDate(p.runout_date)}</div>
                  </td>
                  <td className="hidden px-4 py-2 sm:table-cell">
                    <span className={cn("chip capitalize", p.risk_level === "high" ? "bg-red-100 text-red-800 ring-red-200" : "bg-amber-100 text-amber-800 ring-amber-200")}>{p.risk_level}</span>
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
