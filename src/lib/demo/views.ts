import type { Row } from "./query";

// The database's calculated views (migrations 0001, 0003 and 0007), worked out from the demo rows with the same rules.

export type Tables = Record<string, Row[]>;

export const DAY = 86_400_000;
export const dayOf = (iso: string) => iso.slice(0, 10);
export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
const today = () => new Date().toISOString().slice(0, 10);
const round = (n: number, places = 0) => Math.round(n * 10 ** places) / 10 ** places;
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

function groupBy<K>(rows: Row[], key: (r: Row) => K) {
  const out = new Map<K, Row[]>();
  for (const r of rows) {
    const k = key(r);
    const g = out.get(k);
    if (g) g.push(r);
    else out.set(k, [r]);
  }
  return out;
}

const byId = (rows: Row[]) => new Map(rows.map((r) => [r.id, r]));
const takes = (t: Tables) => t.stock_movements.filter((m) => m.type === "take");
const active = (t: Tables) => t.parts.filter((p) => p.active);
const leadOf = (p: Row, suppliers: Map<number, Row>) => p.lead_time_days ?? suppliers.get(p.supplier_id)?.lead_time_days ?? 14;

function partRisk(t: Tables): Row[] {
  const suppliers = byId(t.suppliers);
  const used = groupBy(takes(t), (m) => m.part_id);
  const now = today();
  return active(t).map((p) => {
    const moves = used.get(p.id) ?? [];
    const days = moves.map((m) => dayOf(m.created_at)).sort();
    const events = moves.length;
    const total_out = sum(moves.map((m) => -m.qty));
    const first_out = days[0] ?? null;
    const last_out = days[events - 1] ?? null;
    // Croston: average amount over average gap, with a small correction
    const daily_rate =
      events >= 2
        ? round((total_out / events / Math.max(daysBetween(first_out!, last_out!) / (events - 1), 1)) * 0.95, 4)
        : events === 1
          ? round(total_out / Math.max(daysBetween(first_out!, now), 30), 4)
          : 0;
    const lead_time_days = leadOf(p, suppliers);
    const cover = daily_rate > 0 ? p.qty_on_hand / daily_rate : null;
    return {
      part_id: p.id, code: p.code, description: p.description, qty_on_hand: p.qty_on_hand, stock_status: p.stock_status,
      is_critical: p.is_critical, machine_id: p.machine_id, bin: p.bin, lead_time_days, events, total_out,
      out_90d: sum(moves.filter((m) => dayOf(m.created_at) > addDays(now, -90)).map((m) => -m.qty)),
      first_out, last_out, daily_rate,
      days_of_cover: cover === null ? null : round(cover),
      runout_date: cover === null ? null : addDays(now, round(cover)),
      suggested_reorder_point: Math.ceil(daily_rate * lead_time_days * 1.5),
      risk_level:
        p.stock_status === "unknown" ? "unknown"
        : p.qty_on_hand <= 0 ? "out"
        : (cover !== null && cover <= lead_time_days) || p.qty_on_hand <= 1 ? "high"
        : cover !== null && cover <= lead_time_days * 2 ? "medium"
        : "low",
    };
  });
}

function reorder(t: Tables): Row[] {
  const now = today();
  const parts = byId(t.parts);
  const suppliers = byId(t.suppliers);
  const holidays = t.calendar_events.filter((e) => e.kind === "holiday" || e.kind === "supplier_holiday");
  const daysOff = new Map<string, number>();
  const offFor = (supplier: number | null, lead: number) => {
    const key = `${supplier}:${lead}`;
    if (!daysOff.has(key)) {
      const days = new Set<string>();
      for (const e of holidays) {
        if (e.supplier_id != null && e.supplier_id !== supplier) continue;
        for (let d = e.starts_on > now ? e.starts_on : now; d <= e.ends_on && d <= addDays(now, lead); d = addDays(d, 1)) days.add(d);
      }
      daysOff.set(key, days.size);
    }
    return daysOff.get(key)!;
  };
  return partRisk(t).map((r) => {
    const p = parts.get(r.part_id)!;
    const s = suppliers.get(p.supplier_id);
    const holiday_days = offFor(p.supplier_id, r.lead_time_days);
    const effective_lead_days = r.lead_time_days + holiday_days;
    const demand = r.daily_rate * effective_lead_days;
    const suggested = Math.max(p.threshold, Math.ceil(demand + 1.65 * Math.sqrt(demand)));
    const point = p.reorder_point ?? suggested;
    const cap = p.shelf_life_months != null && r.daily_rate > 0 ? Math.max(1, Math.floor(r.daily_rate * p.shelf_life_months * 30)) : 100000;
    return {
      part_id: p.id, code: p.code, description: p.description, image_path: p.image_path, qty_on_hand: p.qty_on_hand,
      stock_status: p.stock_status, is_critical: p.is_critical, unit: p.unit, supplier_id: p.supplier_id,
      supplier_name: s?.name ?? null, shipping_cost: s?.shipping_cost ?? null, unit_price: p.unit_price, price_estimated: p.price_estimated,
      daily_rate: r.daily_rate, days_of_cover: r.days_of_cover, runout_date: r.runout_date, lead_time_days: r.lead_time_days,
      holiday_days, effective_lead_days, manual_reorder_point: p.reorder_point, suggested_reorder_point: suggested,
      effective_reorder_point: point,
      suggested_order_qty: Math.min(Math.max(p.restock_qty, Math.ceil(r.daily_rate * (effective_lead_days + 60)) - p.qty_on_hand), cap),
      shelf_life_months: p.shelf_life_months,
      needs_order: p.stock_status !== "unknown" && p.qty_on_hand <= point,
      order_by_date: r.daily_rate > 0 ? addDays(now, Math.max(0, Math.floor((p.qty_on_hand - point) / r.daily_rate))) : null,
    };
  });
}

function wearCycles(t: Tables): Row[] {
  const parts = byId(t.parts);
  const suppliers = byId(t.suppliers);
  const out: Row[] = [];
  for (const [id, moves] of groupBy(takes(t), (m) => m.part_id)) {
    const perDay = new Map<string, number>();
    for (const m of moves) perDay.set(dayOf(m.created_at), (perDay.get(dayOf(m.created_at)) ?? 0) - m.qty);
    const days = [...perDay.keys()].sort();
    const gaps = days.slice(1).map((d, i) => daysBetween(days[i], d));
    const p = parts.get(id);
    if (!p || gaps.length < 2) continue;
    const avg = sum(gaps) / gaps.length;
    const variability = Math.sqrt(sum(gaps.map((g) => (g - avg) ** 2)) / (gaps.length - 1)) / avg;
    if (avg < 7 || variability > 0.45) continue;
    const last = days[days.length - 1];
    const lead = leadOf(p, suppliers);
    const next_due = addDays(last, Math.round(avg));
    out.push({
      part_id: id, code: p.code, description: p.description, image_path: p.image_path, qty_on_hand: p.qty_on_hand,
      machine_id: p.machine_id, station_id: p.station_id, events: days.length, cycle_days: Math.round(avg),
      variability: round(variability, 2), avg_qty: round(sum([...perDay.values()]) / days.length, 1), last_replaced: last,
      next_due, order_by: addDays(next_due, -lead - 7), lead_time_days: lead,
    });
  }
  return out;
}

function pairs(t: Tables): Row[] {
  const parts = byId(t.parts);
  const visits = new Map<string, Set<number>>();
  for (const m of takes(t)) {
    const k = `${dayOf(m.created_at)}|${m.machine_id ?? 0}`;
    visits.set(k, (visits.get(k) ?? new Set()).add(m.part_id));
  }
  const events = new Map<number, number>();
  const together = new Map<string, number>();
  for (const set of visits.values()) {
    const ids = [...set].sort((a, b) => a - b);
    ids.forEach((a, i) => {
      events.set(a, (events.get(a) ?? 0) + 1);
      for (const b of ids.slice(i + 1)) together.set(`${a}|${b}`, (together.get(`${a}|${b}`) ?? 0) + 1);
    });
  }
  return [...together].flatMap(([key, n]) => {
    const [a, b] = key.split("|").map(Number);
    const [ea, eb] = [events.get(a)!, events.get(b)!];
    const [pa, pb] = [parts.get(a), parts.get(b)];
    const share = n / Math.min(ea, eb);
    if (n < 2 || share < 0.6 || !pa || !pb) return [];
    return [{
      part_a: a, code_a: pa.code, desc_a: pa.description, part_b: b, code_b: pb.code, desc_b: pb.description,
      together: n, events_a: ea, events_b: eb, confidence: round(share, 2), machine_id: pa.machine_id,
    }];
  });
}

function deadStock(t: Tables): Row[] {
  const now = today();
  const machines = byId(t.machines);
  const last = new Map<number, string>();
  for (const m of takes(t)) if (Date.parse(m.created_at) > Date.parse(last.get(m.part_id) ?? "1970-01-01")) last.set(m.part_id, m.created_at);
  return active(t)
    .filter((p) => p.qty_on_hand > 0 && !p.qty_unknown)
    .map((p) => {
      const last_used = last.get(p.id) ?? null;
      const m = machines.get(p.machine_id);
      return {
        part_id: p.id, code: p.code, description: p.description, image_path: p.image_path, qty_on_hand: p.qty_on_hand,
        unit: p.unit, bin: p.bin, machine_id: p.machine_id, machine: m?.name ?? null, machine_in_use: m?.in_use ?? true, last_used,
        days_idle: last_used && daysBetween(dayOf(last_used), now), unit_price: p.unit_price, price_estimated: p.price_estimated,
        value_tied_up: round(p.qty_on_hand * (p.unit_price ?? 0), 2),
      };
    });
}

function warranty(t: Tables): Row[] {
  const parts = byId(t.parts);
  const suppliers = byId(t.suppliers);
  const claims = new Map(t.warranty_claims.map((c) => [c.movement_id, c]));
  const out: Row[] = [];
  for (const moves of groupBy(takes(t), (m) => `${m.part_id}|${m.machine_id ?? 0}`).values()) {
    const p = parts.get(moves[0].part_id);
    if (p?.warranty_months == null) continue;
    moves.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
    moves.slice(1).forEach((m, i) => {
      const days = daysBetween(dayOf(moves[i].created_at), dayOf(m.created_at));
      if (days >= p.warranty_months * 30) return;
      const c = claims.get(m.id);
      out.push({
        movement_id: m.id, part_id: p.id, code: p.code, description: p.description, image_path: p.image_path,
        machine_id: m.machine_id, station_id: m.station_id, failed_on: m.created_at, installed_on: moves[i].created_at,
        days_in_service: days, warranty_months: p.warranty_months, supplier_id: p.supplier_id,
        supplier_name: suppliers.get(p.supplier_id)?.name ?? null, reason: m.reason,
        claim_status: c?.status ?? "claimable", claim_note: c?.note ?? null,
      });
    });
  }
  return out;
}

function supplierQuality(t: Tables): Row[] {
  return [...groupBy(warranty(t).filter((w) => w.supplier_id != null), (w) => w.supplier_id)]
    .map(([supplier_id, w]) => ({
      supplier_id, supplier_name: w[0].supplier_name, early_failures: w.length,
      parts_affected: new Set(w.map((x) => x.part_id)).size, avg_days_in_service: Math.round(sum(w.map((x) => x.days_in_service)) / w.length),
    }))
    .sort((a, b) => b.early_failures - a.early_failures);
}

const withStatus = (parts: Row[], s: string) => parts.filter((p) => p.stock_status === s).length;

function kpis(t: Tables): Row[] {
  const parts = active(t);
  return [{
    total_parts: parts.length, out_of_stock: withStatus(parts, "out"), at_risk: withStatus(parts, "risk"), in_stock: withStatus(parts, "ok"),
    qty_unknown: withStatus(parts, "unknown"), units_on_hand: sum(parts.map((p) => p.qty_on_hand)),
    open_tasks: t.restock_tasks.filter((r) => ["alerted", "registered_in_sap", "ordered"].includes(r.status)).length,
    pending_logs: t.stock_movements.filter((m) => m.status === "pending").length,
    parts_without_photo: parts.filter((p) => !p.image_path).length, parts_without_machine: parts.filter((p) => p.machine_id == null).length,
    stock_value: round(sum(parts.map((p) => p.qty_on_hand * (p.unit_price ?? 0))), 2),
  }];
}

function byMachine(t: Tables): Row[] {
  const machines = byId(t.machines);
  return [...groupBy(active(t), (p) => machines.get(p.machine_id)?.name ?? "Unassigned")]
    .map(([machine, parts]) => ({
      machine, parts: parts.length, out_of_stock: withStatus(parts, "out"), at_risk: withStatus(parts, "risk"),
      in_stock: withStatus(parts, "ok"), qty_unknown: withStatus(parts, "unknown"),
    }))
    .sort((a, b) => b.parts - a.parts);
}

function usageByPart(t: Tables): Row[] {
  const parts = byId(t.parts);
  return [...groupBy(takes(t), (m) => m.part_id)]
    .flatMap(([id, moves]) => {
      const p = parts.get(id);
      if (!p) return [];
      const last_used = moves.map((m) => m.created_at as string).sort((a, b) => Date.parse(b) - Date.parse(a))[0];
      return [{ part_id: id, code: p.code, description: p.description, qty_on_hand: p.qty_on_hand, qty_out: sum(moves.map((m) => -m.qty)), withdrawals: moves.length, last_used }];
    })
    .sort((a, b) => b.qty_out - a.qty_out);
}

export const VIEWS: Record<string, (t: Tables) => Row[]> = {
  part_risk: partRisk,
  reorder_suggestions: reorder,
  part_wear_cycles: wearCycles,
  part_pairs: pairs,
  dead_stock: deadStock,
  warranty_candidates: warranty,
  supplier_quality: supplierQuality,
  dashboard_kpis: kpis,
  stock_by_machine: byMachine,
  usage_by_part: usageByPart,
};
