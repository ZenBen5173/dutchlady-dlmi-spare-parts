"use client";
import { useCallback, useEffect } from "react";
import { all } from "@/components/reports/useSpend";
import { costsFrom, stopRisk, worthShowing, type CostRow, type Costs, type StopRisk } from "@/lib/downtime";
import { useLastSeen } from "@/lib/lastSeen";
import { machineWarnings, type MachineCheck, type MachineWarning, type WatchMove } from "@/lib/machineWatch";
import { daysUntil } from "@/lib/orders";
import { orderQty } from "@/lib/reorder";
import { emptyModel, learnAll, posterior, type ModelMovement } from "@/lib/stockModel";
import { supabaseBrowser } from "@/lib/supabase/client";

interface PartInfo {
  id: number;
  code: string;
  description: string | null;
  image_path: string | null;
  unit: string;
  qty_on_hand: number;
  machine_id: number | null;
  supplier_id: number | null;
  restock_qty: number;
  shelf_life_months: number | null;
}
export type MachineAlertRow = MachineWarning & { part: PartInfo };
export interface StopRow {
  part: PartInfo;
  risk: StopRisk;
  orderQty: number;
  /** The restock order that is already on its way. */
  order: { id: number; late: boolean } | null;
}
export interface MachineRisk {
  warnings: MachineAlertRow[];
  /** Parts that could stop a machine, the most costly first. */
  stops: StopRow[];
  costs: Costs;
}

const PART = "id, code, description, image_path, unit, qty_on_hand, machine_id, supplier_id, restock_qty, shelf_life_months";
type Critical = { part_id: number; effective_lead_days: number };
type OnOrder = { part_id: number; purchase_orders: { id: number; expected_on: string | null } };

/** An order that is late is given as many days again, because its date no longer means anything. */
const arrivesIn = (days: number) => Math.max(1, Math.abs(days));

async function load(): Promise<MachineRisk> {
  const sb = supabaseBrowser();
  const [moves, checks, settings, critical, onOrder, count, machines] = await Promise.all([
    all<WatchMove & ModelMovement>((a, b) => sb.from("stock_movements").select("id, part_id, machine_id, type, qty, balance_after, reason, created_at").order("id").range(a, b)),
    // the next two tables are not in the real database yet: without them nothing is checked off and the assumed costs count
    sb.from("machine_checks").select("machine_id, part_id, checked_at"),
    sb.from("downtime_settings").select("key, value"),
    sb.from("reorder_suggestions").select("part_id, effective_lead_days").eq("is_critical", true).neq("stock_status", "unknown").limit(1000),
    sb.from("purchase_order_lines").select("part_id, purchase_orders!inner(id, status, expected_on)").eq("purchase_orders.status", "ordered"),
    sb.from("parts").select("id", { count: "exact", head: true }).eq("active", true),
    sb.from("machines").select("id, in_use"),
  ]);
  if (critical.error) throw critical.error;
  const warnings = machineWarnings(moves, (checks.data as MachineCheck[]) ?? []);
  const needed = critical.data as Critical[];
  const ids = [...new Set([...warnings, ...needed].map((x) => x.part_id))];
  const info = new Map<number, PartInfo>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await sb.from("parts").select(PART).in("id", ids.slice(i, i + 200));
    if (error) throw error;
    for (const p of data as PartInfo[]) info.set(p.id, p);
  }

  const costs = costsFrom((settings.data as CostRow[]) ?? []);
  const parts = count.count || 1500;
  const model = learnAll(emptyModel(), moves, { nParts: parts, keepLog: 0 });
  const orders = new Map(((onOrder.data ?? []) as unknown as OnOrder[]).map((l) => [l.part_id, l.purchase_orders]));
  const idle = new Set((machines.data ?? []).filter((m) => !m.in_use).map((m) => m.id as number));
  const now = Date.now();
  const stops = needed.flatMap((c): StopRow[] => {
    const part = info.get(c.part_id);
    if (!part || part.machine_id == null || idle.has(part.machine_id)) return [];
    const order = orders.get(c.part_id);
    const due = order?.expected_on ? daysUntil(order.expected_on) : null;
    const usage = posterior(model, c.part_id, now, parts);
    const risk = stopRisk(usage, part.qty_on_hand, due === null ? c.effective_lead_days : arrivesIn(due), part.machine_id, costs);
    if (!worthShowing(risk)) return [];
    return [{ part, risk, orderQty: Math.max(1, orderQty({ ...part, effective_lead_days: c.effective_lead_days }, usage.unitsPerDay)), order: order ? { id: order.id, late: due !== null && due < 0 } : null }];
  });
  return {
    warnings: warnings.flatMap((w) => (info.has(w.part_id) ? [{ ...w, part: info.get(w.part_id)! }] : [])),
    stops: stops.sort((a, b) => b.risk.wait.expected - a.risk.wait.expected),
    costs,
  };
}

/** What could go wrong with a machine: used too many parts, or about to miss one. Undefined while loading, null when it failed. */
export function useMachineRisk() {
  const [risk, setRisk] = useLastSeen<MachineRisk | null | undefined>("machine-risk", undefined);
  const reload = useCallback(() => load().then(setRisk, () => setRisk((before) => before ?? null)), [setRisk]);
  useEffect(() => {
    reload();
    const sb = supabaseBrowser();
    let t: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(t);
      t = setTimeout(reload, 400);
    };
    const ch = sb.channel("machine-risk").on("postgres_changes", { event: "*", schema: "public", table: "stock_movements" }, soon).subscribe();
    return () => {
      clearTimeout(t);
      sb.removeChannel(ch);
    };
  }, [reload]);
  return { risk, reload };
}
