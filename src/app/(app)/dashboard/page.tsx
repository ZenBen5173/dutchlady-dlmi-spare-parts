"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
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
import { CatalogueGrid, ViewTabs, type CatalogueView } from "@/components/gustflow-table/components/CatalogueGrid";
import type { CatalogueDef, ColumnDef } from "@/components/gustflow-table/types";
import { PageHeader, PartImage } from "@/components/ui";
import { SheenRing } from "@/components/ui/sheen-ring";
import { signImageUrls } from "@/lib/images";
import { tween } from "@/lib/motion";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Part, PartRisk } from "@/lib/types";
import { cn, downloadCsv, fmtDate } from "@/lib/utils";

interface Kpis {
  out_of_stock: number;
  at_risk: number;
  in_stock: number;
}
type RiskCounts = Record<(typeof RISK_LEVELS)[number], number>;
interface ByMachine {
  machine: string;
  parts: number;
  out_of_stock: number;
  at_risk: number;
  in_stock: number;
}
interface TopPart {
  part_id: number;
  code: string;
  description: string | null;
  qty_out: number;
  image_path: string | null;
  photo?: string;
  stock: string;
}
const RISK_LEVELS = ["out", "high", "medium", "low"] as const;
const COLORS = { out: "#dc2626", high: "#f97316", medium: "#facc15", risk: "#f59e0b", ok: "#10b981" };

const TICK = { fontSize: 12, fill: "var(--muted-foreground)" };

const TOP_VIEW_KEY = "dlmi-top-parts-view";
const TOP_COLUMNS: ColumnDef[] = [{ key: "name", label: "Part", type: "title" }];
const TOP_CARD: CatalogueDef = {
  image: (row) => row.photo as string | undefined,
  chips: (row) => [{ label: `${(row.qty_out as number).toLocaleString()} taken` }],
};

/** The eight parts with the most units taken, with their photos and stock (the usage view has neither). */
async function loadTopParts(): Promise<TopPart[]> {
  const sb = supabaseBrowser();
  const { data } = await sb
    .from("usage_by_part")
    .select("part_id, code, description, qty_out")
    .order("qty_out", { ascending: false })
    .limit(8);
  const top = (data ?? []) as TopPart[];
  if (!top.length) return [];
  const { data: parts } = await sb
    .from("parts")
    .select("id, image_path, qty_on_hand, qty_unknown, unit")
    .in("id", top.map((p) => p.part_id));
  const byId = new Map((parts ?? []).map((p) => [p.id as number, p as Pick<Part, "image_path" | "qty_on_hand" | "qty_unknown" | "unit">]));
  const urls = await signImageUrls([...byId.values()].map((p) => p.image_path).filter((x): x is string => !!x));
  return top.map((t) => {
    const p = byId.get(t.part_id);
    return {
      ...t,
      image_path: p?.image_path ?? null,
      photo: urls.get(p?.image_path ?? ""),
      stock: !p ? "—" : p.qty_unknown ? "Unknown" : `${p.qty_on_hand} ${p.unit}`,
    };
  });
}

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

/** A table row that opens its part: photo and name first, the other cells as children. */
function PartRow({ id, name, image, index, children }: { id: number; name: string; image: string | null; index: number; children: React.ReactNode }) {
  const router = useRouter();
  return (
    <motion.tr
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...tween("base"), delay: index * 0.03 }}
      onClick={() => router.push(`/parts/${id}`)}
      className="group cursor-pointer border-b border-border/60 transition-colors last:border-0 hover:bg-muted/50"
    >
      <td className="w-full max-w-0 py-2 pr-2 pl-4">
        <div className="flex items-center gap-3">
          <PartImage path={image} className="size-12 transition-transform duration-300 group-hover:scale-105" />
          <Link href={`/parts/${id}`} onClick={(e) => e.stopPropagation()} className="line-clamp-2 font-medium hover:underline">
            {name}
          </Link>
        </div>
      </td>
      {children}
    </motion.tr>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  // Bars grow in when the data arrives, each series a beat after the one before. Off for "reduce motion".
  const reduceMotion = useReducedMotion();
  const grow = (step: number) => ({
    isAnimationActive: !reduceMotion,
    animationBegin: step * 180,
    animationDuration: 900,
    animationEasing: "ease-out" as const,
  });
  const [kpi, setKpi] = useState<Kpis | null>(null);
  const [risk, setRisk] = useState<RiskCounts | null>(null);
  const [byMachine, setByMachine] = useState<ByMachine[]>([]);
  const [topParts, setTopParts] = useState<TopPart[]>([]);
  const [runout, setRunout] = useState<Runout[] | null>(null);
  const [topView, setTopView] = useState<CatalogueView>("catalogue");
  // remembered while the app is open, like the other Catalogue / Table pages; read after mount because the server has no storage
  useEffect(() => {
    try {
      if (sessionStorage.getItem(TOP_VIEW_KEY) === "table") setTopView("table");
    } catch {
      // storage unavailable: keep the catalogue
    }
  }, []);
  const pickTopView = (v: CatalogueView) => {
    setTopView(v);
    try {
      sessionStorage.setItem(TOP_VIEW_KEY, v);
    } catch {
      // storage unavailable: it lasts until the page closes
    }
  };

  useEffect(() => {
    const sb = supabaseBrowser();
    Promise.all([
      sb.from("dashboard_kpis").select("out_of_stock, at_risk, in_stock").single(),
      sb.from("stock_by_machine").select("*"),
      loadTopParts(),
      loadRunout(),
      // counted in the database: the API returns at most 1,000 rows
      Promise.all(RISK_LEVELS.map((l) => sb.from("part_risk").select("part_id", { count: "exact", head: true }).eq("risk_level", l))),
    ]).then(([k, m, tp, r, levels]) => {
      setKpi(k.data);
      if (levels.every((x) => x.count !== null))
        setRisk(Object.fromEntries(RISK_LEVELS.map((l, i) => [l, levels[i].count])) as RiskCounts);
      setByMachine(m.data ?? []);
      setTopParts(tp);
      setRunout(r);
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

  return (
    <div className="space-y-4">
      <PageHeader
        title="Dashboard"
        actions={
          <button className="btn-secondary" onClick={exportForecast}>
            <Download className="size-4" /> Forecast CSV
          </button>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card min-w-0 p-5">
          <h2 className="mb-4 section-title">Stock quantity status</h2>
          <SheenRing
            caption="parts"
            segments={[
              { label: "Out of stock", value: kpi.out_of_stock, tint: COLORS.out },
              { label: "1 left", value: kpi.at_risk, tint: COLORS.risk },
              { label: "In stock", value: kpi.in_stock, tint: COLORS.ok },
            ]}
          />
        </section>
        <section className="card min-w-0 p-5">
          <h2 className="mb-4 section-title">Risk level</h2>
          {risk ? (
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

      {/* charts wait 250 ms before redrawing on resize (debounce), so sliding the sidebar doesn't redraw them every frame;
          overflow-hidden clips them while they briefly keep the old width */}
      <div className="card min-w-0 overflow-hidden p-4">
        <h2 className="mb-4 section-title">Stock health by machine</h2>
        <ResponsiveContainer width="100%" height={240} debounce={250}>
          <BarChart data={byMachine} layout="vertical" margin={{ left: 8 }}>
            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--border)" />
            <XAxis type="number" tick={TICK} stroke="var(--border)" />
            <YAxis type="category" dataKey="machine" width={120} tick={TICK} stroke="var(--border)" />
            <Tooltip cursor={{ fill: "var(--muted)" }} contentStyle={{ background: "var(--popover)", borderColor: "var(--border)", borderRadius: 10, fontSize: 12 }} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar {...grow(0)} dataKey="out_of_stock" name="Out" stackId="a" fill={COLORS.out} />
            <Bar {...grow(1)} dataKey="at_risk" name="High risk" stackId="a" fill={COLORS.risk} />
            <Bar {...grow(2)} dataKey="in_stock" name="OK" stackId="a" fill={COLORS.ok} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <section className="card p-4">
        <h2 className="mb-2 section-title">Likely to run out next</h2>
        {runout === null ? (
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

      <section className="card p-4">
        <h2 className="mb-2 section-title">Most used parts</h2>
        {topParts.length > 0 && (
          <div className="mb-4 border-b border-border">
            <ViewTabs id="top-parts" view={topView} onView={pickTopView} />
          </div>
        )}
        {topParts.length && topView === "table" ? (
          <div className="-mx-4 -mt-2 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="table-head">
                  <th className="py-2 pr-2 pl-4">Part</th>
                  <th className="px-4 py-2 whitespace-nowrap">Taken</th>
                  <th className="px-4 py-2 whitespace-nowrap">In stock</th>
                </tr>
              </thead>
              <tbody>
                {topParts.map((p, i) => (
                  <PartRow key={p.part_id} id={p.part_id} name={p.description ?? p.code} image={p.image_path} index={i}>
                    <td className="px-4 py-2 whitespace-nowrap tabular-nums">{p.qty_out.toLocaleString()}</td>
                    <td className="px-4 py-2 whitespace-nowrap tabular-nums">{p.stock}</td>
                  </PartRow>
                ))}
              </tbody>
            </table>
          </div>
        ) : topParts.length ? (
          <CatalogueGrid
            className="grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(220px,1fr))]"
            rows={topParts.map((p) => ({ ...p, name: p.description ?? p.code }))}
            columns={TOP_COLUMNS}
            def={TOP_CARD}
            rowId={(row) => String(row.part_id)}
            onRowClick={(row) => router.push(`/parts/${row.part_id}`)}
          />
        ) : (
          <p className="text-sm text-slate-500">No withdrawals yet.</p>
        )}
      </section>
    </div>
  );
}
