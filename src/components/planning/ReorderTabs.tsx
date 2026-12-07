"use client";
import { useEffect, useMemo, useState } from "react";
import { Download, Flag, Truck } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { StatusChip } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { StockStatus } from "@/lib/types";
import { downloadCsv, errMsg, fmtDate } from "@/lib/utils";
import { Explain, Loading, PartCell, Pill, Table, daysFromToday, money, td } from "./common";

export interface Suggestion {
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
  daily_rate: number;
  days_of_cover: number | null;
  runout_date: string | null;
  lead_time_days: number;
  holiday_days: number;
  effective_lead_days: number;
  suggested_reorder_point: number;
  effective_reorder_point: number;
  suggested_order_qty: number;
  shelf_life_months: number | null;
  needs_order: boolean;
  order_by_date: string | null;
}

function useSuggestions(horizonDays: number) {
  const [rows, setRows] = useState<Suggestion[] | null>(null);
  const [openTasks, setOpenTasks] = useState<Set<number>>(new Set());
  const reload = async () => {
    const sb = supabaseBrowser();
    const until = new Date(Date.now() + horizonDays * 86400000).toISOString().slice(0, 10);
    const [s, t] = await Promise.all([
      sb
        .from("reorder_suggestions")
        .select("*")
        .or(`needs_order.eq.true,order_by_date.lte.${until}`)
        .neq("stock_status", "unknown")
        .order("days_of_cover", { ascending: true, nullsFirst: false })
        .limit(1000),
      sb.from("restock_tasks").select("part_id").in("status", ["alerted", "registered_in_sap", "ordered"]),
    ]);
    setRows((s.data as Suggestion[]) ?? []);
    setOpenTasks(new Set((t.data ?? []).map((x) => x.part_id)));
  };
  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [horizonDays]);
  return { rows, openTasks, reload };
}

export function ReorderTab({ toast }: { toast: (m: string, ok?: boolean) => void }) {
  const { can } = useApp();
  const [onlyUsed, setOnlyUsed] = useState(true);
  const { rows, openTasks, reload } = useSuggestions(14);

  const shown = useMemo(
    () => (rows ?? []).filter((r) => r.needs_order && (!onlyUsed || r.daily_rate > 0 || r.is_critical)),
    [rows, onlyUsed],
  );

  async function flag(r: Suggestion) {
    const { error } = await supabaseBrowser().rpc("flag_restock", {
      p_part_id: r.part_id,
      p_note: `Suggested order qty ${r.suggested_order_qty} (reorder point ${r.effective_reorder_point})`,
    });
    if (error) toast(errMsg(error), false);
    else {
      toast(`Restock task created for ${r.code}`);
      reload();
    }
  }

  if (!rows) return <Loading />;
  return (
    <div>
      <Explain>
        Parts at or below their reorder point. The reorder point covers demand during the supplier lead time plus a safety
        buffer, and the lead time is stretched when holidays fall inside it. Order quantity covers lead time plus 60 days, capped
        by shelf life.
      </Explain>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={onlyUsed} onChange={(e) => setOnlyUsed(e.target.checked)} />
          Only parts that are actually used, or critical
        </label>
        <span className="text-sm text-slate-500">{shown.length} parts</span>
        <button
          className="btn-secondary ml-auto"
          onClick={() =>
            downloadCsv(
              "reorder_suggestions.csv",
              shown.map((r) => ({
                code: r.code,
                description: r.description,
                on_hand: r.qty_on_hand,
                reorder_point: r.effective_reorder_point,
                order_qty: r.suggested_order_qty,
                supplier: r.supplier_name,
                unit_price: r.unit_price,
                price_estimated: r.price_estimated,
                lead_days: r.lead_time_days,
                holiday_days: r.holiday_days,
                runout_date: r.runout_date,
              })),
            )
          }
        >
          <Download className="size-4" /> CSV
        </button>
      </div>
      <Table
        head={["Part", "Stock", "Cover", "Lead time", "Reorder at", "Order qty", "Est. cost", "Supplier", ""]}
        empty={shown.length === 0}
      >
        {shown.map((r) => (
          <tr key={r.part_id}>
            <td className={td}>
              <PartCell id={r.part_id} code={r.code} description={r.description} image={r.image_path} />
            </td>
            <td className={td}>
              <StatusChip status={r.stock_status} qty={r.qty_on_hand} />
            </td>
            <td className={`${td} whitespace-nowrap`}>
              {r.days_of_cover == null ? "—" : `${Math.round(r.days_of_cover)} d`}
              {r.runout_date && <div className="text-xs text-slate-500">runs out {fmtDate(r.runout_date)}</div>}
            </td>
            <td className={`${td} whitespace-nowrap`}>
              {r.lead_time_days} d
              {r.holiday_days > 0 && <div className="text-xs text-amber-700">+{r.holiday_days} d holidays</div>}
            </td>
            <td className={td}>{r.effective_reorder_point}</td>
            <td className={`${td} font-semibold`}>
              {r.suggested_order_qty}
              {r.shelf_life_months && <div className="text-xs font-normal text-slate-500">shelf life {r.shelf_life_months} mo</div>}
            </td>
            <td className={`${td} whitespace-nowrap`}>
              {money(r.unit_price == null ? null : r.unit_price * r.suggested_order_qty, r.price_estimated)}
            </td>
            <td className={`${td} max-w-40 truncate text-xs`}>{r.supplier_name ?? "—"}</td>
            <td className={td}>
              {openTasks.has(r.part_id) ? (
                <Pill tone="blue">Task open</Pill>
              ) : (
                can("storekeeper", "buyer", "admin") && (
                  <button className="btn-secondary whitespace-nowrap" onClick={() => flag(r)}>
                    <Flag className="size-4" /> Restock
                  </button>
                )
              )}
            </td>
          </tr>
        ))}
      </Table>
    </div>
  );
}

export function CombinedTab() {
  const { rows } = useSuggestions(30);
  const groups = useMemo(() => {
    const m = new Map<string, { name: string; shipping: number; now: Suggestion[]; soon: Suggestion[] }>();
    for (const r of rows ?? []) {
      if (!r.needs_order && !(r.daily_rate > 0)) continue;
      const key = String(r.supplier_id ?? "none");
      if (!m.has(key)) m.set(key, { name: r.supplier_name ?? "No supplier set", shipping: Number(r.shipping_cost ?? 0), now: [], soon: [] });
      const g = m.get(key)!;
      if (r.needs_order && (r.daily_rate > 0 || r.is_critical)) g.now.push(r);
      else if (!r.needs_order) g.soon.push(r);
    }
    return [...m.values()].filter((g) => g.now.length > 0).sort((a, b) => b.now.length - a.now.length);
  }, [rows]);

  if (!rows) return <Loading />;
  const cost = (list: Suggestion[]) => list.reduce((s, r) => s + (r.unit_price ?? 0) * r.suggested_order_qty, 0);
  return (
    <div>
      <Explain>
        Parts that need ordering, grouped by supplier, so one order and one shipping charge covers them. Parts from the same
        supplier that will need ordering within 30 days are listed too, so they can ride on the same shipment.
      </Explain>
      {groups.length === 0 && <div className="card p-8 text-center text-sm text-slate-500">No parts need ordering right now.</div>}
      <div className="space-y-4">
        {groups.map((g) => {
          const saving = g.shipping * (g.now.length + g.soon.length - 1);
          return (
            <div key={g.name} className="card p-4">
              <div className="mb-3 flex flex-wrap items-center gap-3">
                <Truck className="size-5 text-brand-600" />
                <div className="font-semibold">{g.name}</div>
                <Pill tone="red">{g.now.length} order now</Pill>
                {g.soon.length > 0 && <Pill tone="amber">{g.soon.length} due within 30 days</Pill>}
                <div className="ml-auto text-right text-sm">
                  <div>
                    Parts ~<b>{money(cost(g.now) + cost(g.soon))}</b> + shipping {money(g.shipping)}
                  </div>
                  {saving > 0 && <div className="text-xs text-emerald-700">Saves ~{money(saving)} vs ordering each part separately</div>}
                </div>
              </div>
              <div className="grid gap-1 text-sm">
                {[...g.now, ...g.soon].slice(0, 25).map((r) => (
                  <div key={r.part_id} className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <PartCell id={r.part_id} code={r.code} description={r.description} image={r.image_path} />
                    </div>
                    {!r.needs_order && (
                      <span className="text-xs text-amber-700">order by {fmtDate(r.order_by_date)} ({daysFromToday(r.order_by_date)} d)</span>
                    )}
                    <span className="w-16 text-right font-semibold">× {r.suggested_order_qty}</span>
                  </div>
                ))}
                {g.now.length + g.soon.length > 25 && (
                  <div className="text-xs text-slate-500">…and {g.now.length + g.soon.length - 25} more (see the Reorder tab CSV)</div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
