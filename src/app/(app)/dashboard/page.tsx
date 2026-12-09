"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { useReducedMotion } from "motion/react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { PageHeader, Stat } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { PartRisk } from "@/lib/types";
import { cn, downloadCsv, fmtDate } from "@/lib/utils";

interface Kpis {
  total_parts: number;
  out_of_stock: number;
  at_risk: number;
  in_stock: number;
  qty_unknown: number;
  units_on_hand: number;
  open_tasks: number;
  pending_logs: number;
  open_issues: number;
  parts_without_photo: number;
  parts_without_machine: number;
}
interface Weekly {
  week: string;
  qty_out: number | null;
  qty_in: number | null;
  withdrawals: number;
}
interface ByMachine {
  machine: string;
  parts: number;
  out_of_stock: number;
  at_risk: number;
  in_stock: number;
  qty_unknown: number;
}
interface TopPart {
  part_id: number;
  code: string;
  description: string | null;
  qty_out: number;
  withdrawals: number;
  qty_on_hand: number;
}
interface TopStation {
  machine: string;
  station: string;
  qty_out: number;
  withdrawals: number;
}

const COLORS = { out: "#dc2626", risk: "#f59e0b", ok: "#10b981", taken: "#3e63dd", added: "#94a3b8" };

export default function DashboardPage() {
  // Bars grow in when the data arrives, each series a beat after the one before. Off for "reduce motion".
  const reduceMotion = useReducedMotion();
  const grow = (step: number) => ({
    isAnimationActive: !reduceMotion,
    animationBegin: step * 180,
    animationDuration: 900,
    animationEasing: "ease-out" as const,
  });
  const [kpi, setKpi] = useState<Kpis | null>(null);
  const [weekly, setWeekly] = useState<Weekly[]>([]);
  const [byMachine, setByMachine] = useState<ByMachine[]>([]);
  const [topParts, setTopParts] = useState<TopPart[]>([]);
  const [topStations, setTopStations] = useState<TopStation[]>([]);
  const [runout, setRunout] = useState<PartRisk[]>([]);

  useEffect(() => {
    const sb = supabaseBrowser();
    Promise.all([
      sb.from("dashboard_kpis").select("*").single(),
      sb.from("weekly_usage").select("*"),
      sb.from("stock_by_machine").select("*"),
      sb.from("usage_by_part").select("*").limit(8),
      sb.from("usage_by_station").select("*").limit(8),
      sb
        .from("part_risk")
        .select("*")
        .gt("events", 0)
        .in("risk_level", ["out", "high", "medium"])
        .order("days_of_cover", { ascending: true, nullsFirst: true })
        .limit(15),
    ]).then(([k, w, m, tp, ts, r]) => {
      setKpi(k.data);
      setWeekly(
        (w.data ?? []).map((x: Weekly) => ({
          ...x,
          week: new Date(x.week).toLocaleDateString("en-MY", { day: "numeric", month: "short" }),
        })),
      );
      setByMachine(m.data ?? []);
      setTopParts(tp.data ?? []);
      setTopStations(ts.data ?? []);
      setRunout(r.data ?? []);
    });
  }, []);

  async function exportForecast() {
    const { data } = await supabaseBrowser().from("part_risk").select("*").gt("events", 0).order("days_of_cover");
    downloadCsv("dlmi-runout-forecast.csv", data ?? []);
  }

  if (!kpi)
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="size-6 animate-spin text-slate-400" />
      </div>
    );

  const pct = (n: number) => `${Math.round((n / Math.max(kpi.total_parts, 1)) * 100)}%`;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Dashboard"
        subtitle="Live stock health, weekly usage and parts likely to run out next"
        actions={
          <button className="btn-secondary" onClick={exportForecast}>
            <Download className="size-4" /> Forecast CSV
          </button>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Parts tracked" value={kpi.total_parts.toLocaleString()} hint={`${kpi.units_on_hand.toLocaleString()} units on shelves`} />
        <Stat label="Out of stock" value={kpi.out_of_stock} tone="red" hint={pct(kpi.out_of_stock)} />
        <Stat label="High risk (1 left)" value={kpi.at_risk} tone="amber" hint={pct(kpi.at_risk)} />
        <Stat label="Open restock tasks" value={kpi.open_tasks} tone="blue" hint={`${kpi.pending_logs} logs pending`} />
      </div>

      {/* charts wait 250 ms before redrawing on resize (debounce), so sliding the sidebar doesn't redraw them every frame;
          overflow-hidden clips them while they briefly keep the old width */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card min-w-0 overflow-hidden p-4">
          <h2 className="mb-1 font-semibold">Weekly usage vs restock</h2>
          <p className="mb-3 text-xs text-slate-500">Units taken out and added back each week</p>
          {weekly.length ? (
            <ResponsiveContainer width="100%" height={240} debounce={250}>
              <BarChart data={weekly}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="week" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={28} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar {...grow(0)} dataKey="qty_out" name="Taken" fill={COLORS.taken} radius={[4, 4, 0, 0]} />
                <Bar {...grow(1)} dataKey="qty_in" name="Added" fill={COLORS.added} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className="text-sm text-slate-500">No movements yet.</p>
          )}
        </div>

        <div className="card min-w-0 overflow-hidden p-4">
          <h2 className="mb-1 font-semibold">Stock health by machine</h2>
          <p className="mb-3 text-xs text-slate-500">Number of parts at each stock level</p>
          <ResponsiveContainer width="100%" height={240} debounce={250}>
            <BarChart data={byMachine} layout="vertical" margin={{ left: 8 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
              <XAxis type="number" tick={{ fontSize: 11 }} />
              <YAxis type="category" dataKey="machine" width={120} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar {...grow(0)} dataKey="out_of_stock" name="Out" stackId="a" fill={COLORS.out} />
              <Bar {...grow(1)} dataKey="at_risk" name="High risk" stackId="a" fill={COLORS.risk} />
              <Bar {...grow(2)} dataKey="in_stock" name="OK" stackId="a" fill={COLORS.ok} />
              <Bar {...grow(3)} dataKey="qty_unknown" name="Qty unknown" stackId="a" fill="#cbd5e1" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card p-4">
        <div className="mb-3">
          <h2 className="font-semibold">Likely to run out next</h2>
          <p className="text-xs text-slate-500">
            Croston/SBA average usage from logged withdrawals, compared with supplier lead time. Accuracy grows as more withdrawals are logged
            in the app.
          </p>
        </div>
        {runout.length ? (
          <div className="-mx-4 overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500 uppercase">
                  <th className="px-4 py-2">Part</th>
                  <th className="px-2 py-2 text-right">On hand</th>
                  <th className="px-2 py-2 text-right">Use / week</th>
                  <th className="px-2 py-2 text-right">Days of cover</th>
                  <th className="px-2 py-2">Run-out</th>
                  <th className="px-2 py-2 text-right">Lead time</th>
                  <th className="px-2 py-2 text-right">Reorder at</th>
                  <th className="px-4 py-2">Risk</th>
                </tr>
              </thead>
              <tbody>
                {runout.map((r) => (
                  <tr key={r.part_id} className="border-b border-slate-100 last:border-0">
                    <td className="px-4 py-2">
                      <Link href={`/parts/${r.part_id}`} className="font-mono text-xs text-brand-600 hover:underline">
                        {r.code}
                      </Link>
                      <div className="line-clamp-1 text-xs text-slate-500">{r.description}</div>
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{r.qty_on_hand}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{(r.daily_rate * 7).toFixed(2)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{r.days_of_cover ?? "—"}</td>
                    <td className="px-2 py-2 whitespace-nowrap">{fmtDate(r.runout_date)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{r.lead_time_days}d</td>
                    <td className="px-2 py-2 text-right tabular-nums">{r.suggested_reorder_point}</td>
                    <td className="px-4 py-2">
                      <span
                        className={cn(
                          "chip capitalize",
                          r.risk_level === "out" || r.risk_level === "high"
                            ? "bg-red-100 text-red-800 ring-red-200"
                            : "bg-amber-100 text-amber-800 ring-amber-200",
                        )}
                      >
                        {r.risk_level}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-slate-500">Not enough withdrawals logged yet to predict run-outs.</p>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <h2 className="mb-3 font-semibold">Most used parts</h2>
          <ol className="space-y-2">
            {topParts.map((p, i) => (
              <li key={p.part_id} className="flex items-center gap-3 text-sm">
                <span className="w-5 text-right text-slate-400 tabular-nums">{i + 1}</span>
                <Link href={`/parts/${p.part_id}`} className="min-w-0 flex-1 hover:underline">
                  <div className="truncate font-medium">{p.description ?? p.code}</div>
                  <div className="font-mono text-xs text-slate-500">{p.code}</div>
                </Link>
                <span className="font-semibold tabular-nums">{p.qty_out}</span>
                <span className="w-16 text-right text-xs text-slate-500">{p.withdrawals}×</span>
              </li>
            ))}
            {!topParts.length && <p className="text-sm text-slate-500">No withdrawals yet.</p>}
          </ol>
        </div>
        <div className="card p-4">
          <h2 className="mb-3 font-semibold">Stations using the most parts</h2>
          <ol className="space-y-2">
            {topStations.map((s, i) => (
              <li key={`${s.machine}-${s.station}`} className="flex items-center gap-3 text-sm">
                <span className="w-5 text-right text-slate-400 tabular-nums">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{s.station}</div>
                  <div className="text-xs text-slate-500">{s.machine}</div>
                </div>
                <span className="font-semibold tabular-nums">{s.qty_out}</span>
                <span className="w-16 text-right text-xs text-slate-500">{s.withdrawals}×</span>
              </li>
            ))}
            {!topStations.length && <p className="text-sm text-slate-500">No withdrawals yet.</p>}
          </ol>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Link href="/admin/issues">
          <Stat label="Open data issues" value={kpi.open_issues} hint="From the Excel import" />
        </Link>
        <Stat label="Parts with no machine" value={kpi.parts_without_machine} hint="Need an owner" />
        <Stat label="Parts with no photo" value={kpi.parts_without_photo} hint="Add photos later" />
        <Link href="/count">
          <Stat label="Qty unknown" value={kpi.qty_unknown} hint="Blank in Excel — count these" />
        </Link>
      </div>
    </div>
  );
}
