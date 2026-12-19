"use client";
import Link from "next/link";
import { use, useCallback, useEffect, useState } from "react";
import { Flag, Loader2, Minus, Plus, Save, Trash2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { MovementModal } from "@/components/MovementModal";
import { PartImage, StatusChip, Toast } from "@/components/ui";
import { BackLink } from "@/components/ui/back-link";
import { HelpPopover } from "@/components/ui/help-popover";
import { StatusBadge, usageStatus, warrantyStatus } from "@/components/ui/status-badge";
import { MovementList } from "@/components/MovementList";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Movement, Part, PartRisk, RestockTask } from "@/lib/types";
import { cn, errMsg, fmtDate } from "@/lib/utils";
import { TASK_LABEL } from "@/lib/tasks";

interface Code {
  id: number;
  code: string;
  code_type: string;
}

export default function PartDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const partId = Number(id);
  const { can, machineName, stationName, suppliers, machines, stations } = useApp();
  const [part, setPart] = useState<Part | null>(null);
  const [codes, setCodes] = useState<Code[]>([]);
  const [moves, setMoves] = useState<Movement[]>([]);
  const [risk, setRisk] = useState<PartRisk | null>(null);
  const [task, setTask] = useState<RestockTask | null>(null);
  const [modal, setModal] = useState<"take" | "return" | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [form, setForm] = useState<Partial<Part>>({});
  const [saving, setSaving] = useState(false);
  const [newCode, setNewCode] = useState({ code: "", code_type: "maker" });

  const load = useCallback(async () => {
    const sb = supabaseBrowser();
    // Fire every query at once, but show each part of the page the moment its own query returns —
    // the header, photo and stock appear as soon as the part row is back, without waiting for the
    // history, risk view or open tasks. (Before, the whole page waited on the slowest of the five.)
    sb.from("parts").select("*").eq("id", partId).single().then(({ data }) => {
      setPart(data);
      setForm(data ?? {});
    });
    sb.from("part_codes").select("id, code, code_type").eq("part_id", partId).order("code_type").then(({ data }) => setCodes(data ?? []));
    sb.from("stock_movements").select("*").eq("part_id", partId).order("created_at", { ascending: false }).limit(50).then(({ data }) => setMoves(data ?? []));
    sb.from("part_risk").select("*").eq("part_id", partId).maybeSingle().then(({ data }) => setRisk(data));
    sb
      .from("restock_tasks")
      .select("*")
      .eq("part_id", partId)
      .in("status", ["alerted", "registered_in_sap", "ordered"])
      .maybeSingle()
      .then(({ data }) => setTask(data));
  }, [partId]);

  useEffect(() => {
    load();
    const sb = supabaseBrowser();
    const ch = sb
      .channel(`part-${partId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "parts", filter: `id=eq.${partId}` }, load)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "stock_movements", filter: `part_id=eq.${partId}` }, load)
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [load, partId]);

  if (!part)
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="size-6 animate-spin text-slate-400" />
      </div>
    );

  const editable = can("admin", "buyer");

  async function save() {
    setSaving(true);
    const { error } = await supabaseBrowser()
      .from("parts")
      .update({
        description: form.description,
        bin: form.bin,
        machine_id: form.machine_id,
        station_id: form.station_id,
        supplier_id: form.supplier_id,
        is_critical: form.is_critical,
        is_food_contact: form.is_food_contact,
        sourcing: form.sourcing,
        threshold: form.threshold,
        restock_qty: form.restock_qty,
        reorder_point: form.reorder_point,
        lead_time_days: form.lead_time_days,
        unit_price: form.unit_price,
        warranty_months: form.warranty_months,
        shelf_life_months: form.shelf_life_months,
      })
      .eq("id", partId);
    setSaving(false);
    setToast(error ? { msg: errMsg(error), ok: false } : { msg: "Settings saved", ok: true });
    load();
  }

  async function flag() {
    const note = prompt("Why does this part need restocking? (optional)") ?? undefined;
    const { error } = await supabaseBrowser().rpc("flag_restock", { p_part_id: partId, p_note: note || null });
    setToast(error ? { msg: errMsg(error), ok: false } : { msg: "Restock requested — buyers notified", ok: true });
    load();
  }

  async function addCode() {
    if (!newCode.code.trim()) return;
    const { error } = await supabaseBrowser()
      .from("part_codes")
      .insert({ part_id: partId, code: newCode.code.trim(), code_type: newCode.code_type });
    setToast(error ? { msg: errMsg(error), ok: false } : { msg: "Code linked", ok: true });
    setNewCode({ code: "", code_type: "maker" });
    load();
  }

  async function removeCode(cid: number) {
    await supabaseBrowser().from("part_codes").delete().eq("id", cid);
    load();
  }

  const num = (v: string) => (v === "" ? null : Number(v));

  return (
    <div className="flex flex-col gap-4">
      <div className="self-start">
        <BackLink fallback="/parts" label="Parts" />
      </div>

      <div className="card flex flex-col gap-4 p-4 sm:flex-row">
        <div className="flex min-w-0 flex-1 gap-4">
          <PartImage path={part.image_path} className="size-24 sm:size-40" />
          <div className="min-w-0 flex-1">
            <h1 className="page-title [overflow-wrap:anywhere]">{part.description ?? "(no description)"}</h1>
            <div className="text-sm text-muted-foreground">{part.code}</div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <StatusChip status={part.stock_status} />
              {part.is_critical && <span className="chip bg-purple-100 text-purple-800 ring-purple-200">Critical</span>}
              {part.is_food_contact && <span className="chip bg-sky-100 text-sky-800 ring-sky-200">Food contact</span>}
              {part.category && <span className="chip bg-slate-100 text-slate-700 ring-slate-200">{part.category}</span>}
            </div>
            <Facts part={part} machine={machineName(part.machine_id)} station={stationName(part.station_id)} className="mt-4 max-sm:hidden" />
          </div>
        </div>
        <div className="flex flex-col items-stretch gap-2 sm:w-48">
          <div className="flex items-baseline justify-between gap-2 rounded-xl bg-muted px-4 py-3 sm:flex-col sm:items-center sm:justify-center sm:gap-0">
            <span className="text-sm text-muted-foreground">On hand</span>
            <span className="text-3xl font-semibold tabular-nums">
              {part.qty_unknown ? "?" : part.qty_on_hand} <span className="text-sm font-normal text-muted-foreground">{part.unit}</span>
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-primary max-sm:h-11" disabled={part.qty_on_hand <= 0 || part.qty_unknown} onClick={() => setModal("take")}>
              <Minus className="size-4" /> Take
            </button>
            <button className="btn-secondary max-sm:h-11" onClick={() => setModal("return")}>
              <Plus className="size-4" /> Return
            </button>
          </div>
          {task ? (
            <Link href={`/purchasing/orders?part=${partId}`} className="rounded-lg bg-amber-50 p-2.5 text-center text-sm text-amber-800">
              Restock task: <b className="font-semibold">{TASK_LABEL[task.status]}</b>
            </Link>
          ) : (
            <button className="btn-secondary max-sm:h-11" onClick={flag}>
              <Flag className="size-4" /> Needs restock
            </button>
          )}
        </div>
        <Facts part={part} machine={machineName(part.machine_id)} station={stationName(part.station_id)} className="border-t border-border pt-4 sm:hidden" />
      </div>

      {/* on a phone these stack with the history, and the long settings form comes last */}
      <div className="contents lg:grid lg:grid-cols-3 lg:gap-4">
        <div className="card p-4">
          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            <h2 className="section-title">Usage & prediction</h2>
            {risk && <StatusBadge status={usageStatus({ stock_status: part.stock_status, risk_level: risk.risk_level, events: risk.events })} />}
            <HelpPopover label="What do these statuses mean?">
              <p><strong>Order now</strong> / <strong>Reorder soon</strong>: stock will run out before, or soon after, a new order could arrive.</p>
              <p><strong>On track</strong>: enough stock for the way it is used.</p>
              <p><strong>No movement</strong>: nothing taken yet and stock is sitting.</p>
              <p><strong>Out of stock</strong> / <strong>Qty unknown</strong>: none left, or it needs a stock count.</p>
            </HelpPopover>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <StatTile label="Lasts" value={risk?.days_of_cover != null ? `${Math.round(risk.days_of_cover)} days` : "—"} sub={risk?.runout_date ? fmtDate(risk.runout_date) : undefined} />
            <StatTile label="Used per week" value={risk && risk.events > 0 ? (risk.daily_rate * 7).toFixed(1) : "—"} sub={risk && risk.events > 0 ? part.unit : undefined} />
            <StatTile label="Lead time" value={`${risk?.lead_time_days ?? part.lead_time_days ?? "—"} days`} />
            <StatTile label="Reorder at" value={String(risk?.suggested_reorder_point ?? part.reorder_point ?? "—")} />
          </div>
          {risk && risk.events > 0 ? (
            <>
              <p className="mt-3 text-xs text-muted-foreground">
                {risk.events} withdrawal{risk.events === 1 ? "" : "s"} logged ({risk.total_out} {part.unit})
                {risk.last_out ? `, last used ${fmtDate(risk.last_out)}` : ""}.
              </p>
              <WeeklyUsage moves={moves} />
            </>
          ) : risk ? (
            <p className="mt-3 text-sm text-muted-foreground">No withdrawals logged yet.</p>
          ) : (
            <p className="mt-3 text-xs text-muted-foreground">Loading usage…</p>
          )}
          <Equivalents partId={partId} sourcing={part.sourcing} />
        </div>

        <div className="card p-4">
          <h2 className="mb-3 section-title">Codes</h2>
          <ul className="mb-3 space-y-1.5">
            {codes.map((c) => (
              <li key={c.id} className="flex items-center gap-2 text-sm">
                <span className="tabular-nums">{c.code}</span>
                <span className="chip bg-slate-100 text-slate-600 ring-slate-200">{c.code_type === "sap" ? "other" : c.code_type}</span>
                {editable && c.code !== part.code && (
                  <button className="ml-auto text-slate-400 hover:text-red-600" onClick={() => removeCode(c.id)} aria-label="Remove code">
                    <Trash2 className="size-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {editable && (
            <div className="flex gap-2">
              <input
                className="input"
                placeholder="Add a code"
                value={newCode.code}
                onChange={(e) => setNewCode({ ...newCode, code: e.target.value })}
              />
              <select className="input w-28 shrink-0" value={newCode.code_type} onChange={(e) => setNewCode({ ...newCode, code_type: e.target.value })}>
                <option value="maker">maker</option>
                <option value="supplier">supplier</option>
                <option value="other">other</option>
              </select>
              <button className="btn-secondary" onClick={addCode}>
                Add
              </button>
            </div>
          )}
        </div>

        <div className="card p-4 max-lg:order-last">
          <h2 className="mb-3 section-title">Settings</h2>
          <fieldset disabled={!editable} className="grid grid-cols-2 gap-3">
            <Field label="Alert threshold">
              <input className="input" type="number" value={form.threshold ?? ""} onChange={(e) => setForm({ ...form, threshold: Number(e.target.value) })} />
            </Field>
            <Field label="Restock amount">
              <input className="input" type="number" value={form.restock_qty ?? ""} onChange={(e) => setForm({ ...form, restock_qty: Number(e.target.value) })} />
            </Field>
            <Field label="Reorder point">
              <input
                className="input"
                type="number"
                placeholder={risk ? `Suggested ${risk.suggested_reorder_point}` : ""}
                value={form.reorder_point ?? ""}
                onChange={(e) => setForm({ ...form, reorder_point: num(e.target.value) })}
              />
            </Field>
            <Field label="Lead time (days)">
              <input className="input" type="number" value={form.lead_time_days ?? ""} onChange={(e) => setForm({ ...form, lead_time_days: num(e.target.value) })} />
            </Field>
            <Field label="Unit price (RM)">
              <input className="input" type="number" step="0.01" value={form.unit_price ?? ""} onChange={(e) => setForm({ ...form, unit_price: num(e.target.value) })} />
            </Field>
            <Field label="Warranty (months)">
              <input className="input" type="number" value={form.warranty_months ?? ""} onChange={(e) => setForm({ ...form, warranty_months: num(e.target.value) })} />
              <div className="mt-1.5">
                <StatusBadge status={warrantyStatus(part.warranty_months, risk?.last_out)} />
              </div>
            </Field>
            <Field label="Supplier" wide>
              <select className="input" value={form.supplier_id ?? ""} onChange={(e) => setForm({ ...form, supplier_id: num(e.target.value) })}>
                <option value="">—</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Machine">
              <select className="input" value={form.machine_id ?? ""} onChange={(e) => setForm({ ...form, machine_id: num(e.target.value), station_id: null })}>
                <option value="">—</option>
                {machines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Station">
              <select className="input" value={form.station_id ?? ""} onChange={(e) => setForm({ ...form, station_id: num(e.target.value) })}>
                <option value="">—</option>
                {stations
                  .filter((s) => !form.machine_id || s.machine_id === form.machine_id)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Bin">
              <input className="input" value={form.bin ?? ""} onChange={(e) => setForm({ ...form, bin: e.target.value })} />
            </Field>
            <Field label="Sourcing">
              <select className="input" value={form.sourcing} onChange={(e) => setForm({ ...form, sourcing: e.target.value as Part["sourcing"] })}>
                <option value="oem_only">OEM only</option>
                <option value="equivalent_ok">Equivalent allowed</option>
                <option value="generic_ok">Generic OK</option>
              </select>
            </Field>
            <label className="col-span-2 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={!!form.is_critical} onChange={(e) => setForm({ ...form, is_critical: e.target.checked })} /> Critical part
            </label>
            <label className="col-span-2 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={!!form.is_food_contact} onChange={(e) => setForm({ ...form, is_food_contact: e.target.checked })} /> Food
              contact (certified material only)
            </label>
          </fieldset>
          {editable && (
            <button className="btn-primary mt-3 w-full" onClick={save} disabled={saving}>
              {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save settings
            </button>
          )}
        </div>
      </div>

      <div className="card p-4">
        <h2 className="mb-3 section-title">History</h2>
        <MovementList moves={moves} hidePart />
      </div>

      <MovementModal
        open={!!modal}
        onClose={() => setModal(null)}
        parts={[part]}
        initialType={modal ?? "take"}
        onDone={(msg, ok) => setToast({ msg, ok })}
      />
      <Toast msg={toast?.msg ?? null} kind={toast?.ok === false ? "err" : "ok"} onDone={() => setToast(null)} />
    </div>
  );
}

function Facts({ part, machine, station, className }: { part: Part; machine: string; station: string; className?: string }) {
  const facts: [string, string | null][] = [
    ["Bin", part.bin],
    ["Machine", machine],
    ["Station", station],
    ["Maker", part.brand],
    ["Standard", part.standard],
    ["Size", part.size],
  ];
  return (
    <dl className={cn("grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3", className)}>
      {facts.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{k}</dt>
          <dd className="font-medium [overflow-wrap:anywhere]">{v || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
function StatTile({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="rounded-xl bg-muted/60 p-3">
      <div className="text-xl font-semibold tabular-nums">{value}</div>
      {sub && <div className="truncate text-xs text-muted-foreground">{sub}</div>}
      <div className="mt-0.5 text-xs text-muted-foreground">{label}</div>
    </div>
  );
}

/** A tiny bar chart of how much was taken each week, for the last 12 weeks, from recent movements. */
function WeeklyUsage({ moves }: { moves: Movement[] }) {
  const weeks = 12;
  const now = Date.now();
  const buckets = new Array(weeks).fill(0) as number[];
  for (const m of moves) {
    if (m.type !== "take") continue;
    const age = Math.floor((now - new Date(m.created_at).getTime()) / (7 * 86400000));
    if (age >= 0 && age < weeks) buckets[weeks - 1 - age] += Math.abs(m.qty);
  }
  if (buckets.every((b) => b === 0)) return null;
  const max = Math.max(1, ...buckets);
  return (
    <div className="mt-3">
      <div className="mb-1 text-xs text-muted-foreground">Taken per week (last 12 weeks)</div>
      <svg viewBox={`0 0 ${weeks * 10} 28`} preserveAspectRatio="none" className="h-8 w-full" aria-hidden>
        {buckets.map((b, i) => {
          const h = (b / max) * 26;
          return <rect key={i} x={i * 10 + 1} y={28 - h} width={8} height={Math.max(h, b > 0 ? 1.5 : 0)} rx={1} className="fill-brand-500" />;
        })}
      </svg>
    </div>
  );
}
function Field({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "col-span-2" : undefined}>
      <label className="label">{label}</label>
      {children}
    </div>
  );
}

interface Equivalent {
  part_id: number;
  code: string;
  description: string | null;
  qty_on_hand: number;
  sourcing: string;
  match: string;
}

function Equivalents({ partId, sourcing }: { partId: number; sourcing: string }) {
  const [rows, setRows] = useState<Equivalent[] | null>(null);
  useEffect(() => {
    supabaseBrowser()
      .rpc("part_equivalents", { p_part_id: partId })
      .then(({ data }) => setRows((data as Equivalent[]) ?? []));
  }, [partId]);
  if (!rows || rows.length === 0) return null;
  return (
    <div className="mt-4 border-t border-slate-100 pt-3">
      <h3 className="mb-1 text-sm font-semibold">Possible equivalents</h3>
      {sourcing === "oem_only" ? (
        <p className="mb-2 text-xs text-red-700">This part is marked OEM only. Do not substitute without engineering approval.</p>
      ) : (
        <p className="mb-2 text-xs text-slate-500">Check before fitting.</p>
      )}
      <ul className="space-y-1 text-sm">
        {rows.map((r) => (
          <li key={r.part_id} className="flex items-center gap-2">
            <Link href={`/parts/${r.part_id}`} className="min-w-0 flex-1 hover:underline">
              <span className="line-clamp-1">{r.description}</span>
              <span className="block truncate text-xs text-slate-500">
                {r.code} · {r.match}
              </span>
            </Link>
            <span className={r.qty_on_hand > 0 ? "text-xs text-emerald-700" : "text-xs text-red-600"}>{r.qty_on_hand} in stock</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
