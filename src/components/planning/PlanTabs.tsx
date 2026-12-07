"use client";
import { useEffect, useState } from "react";
import { CalendarPlus, Plus, Trash2, Wand2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errMsg, fmtDate } from "@/lib/utils";
import { Explain, Loading, PartCell, Pill, Table, daysFromToday, td } from "./common";

type Toast = (m: string, ok?: boolean) => void;

interface PlanPart {
  qty: number;
  parts: { id: number; code: string; description: string | null; image_path: string | null; qty_on_hand: number; qty_unknown: boolean };
}
interface Plan {
  id: number;
  title: string;
  machine_id: number | null;
  planned_on: string;
  notes: string | null;
  status: string;
  is_demo: boolean;
  service_plan_parts: PlanPart[];
}

export function ServiceTab({ toast }: { toast: Toast }) {
  const { can, machines, machineName } = useApp();
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [form, setForm] = useState({ title: "", machine_id: "", planned_on: "" });
  const editable = can("storekeeper", "buyer", "admin");

  const load = async () => {
    const { data } = await supabaseBrowser()
      .from("service_plans")
      .select("*, service_plan_parts(qty, parts(id, code, description, image_path, qty_on_hand, qty_unknown))")
      .order("planned_on");
    setPlans((data as Plan[]) ?? []);
  };
  useEffect(() => {
    load();
  }, []);

  async function create() {
    if (!form.title || !form.planned_on) return toast("Give the service a title and date", false);
    const { error } = await supabaseBrowser()
      .from("service_plans")
      .insert({ title: form.title, planned_on: form.planned_on, machine_id: form.machine_id ? Number(form.machine_id) : null });
    if (error) return toast(errMsg(error), false);
    setForm({ title: "", machine_id: "", planned_on: "" });
    load();
  }

  async function autofill(p: Plan) {
    const sb = supabaseBrowser();
    const until = new Date(new Date(p.planned_on).getTime() + 30 * 86400000).toISOString().slice(0, 10);
    let q = sb.from("part_wear_cycles").select("part_id, avg_qty").lte("next_due", until);
    if (p.machine_id) q = q.eq("machine_id", p.machine_id);
    const { data } = await q;
    const rows = (data ?? []).map((r) => ({ plan_id: p.id, part_id: r.part_id, qty: Math.max(1, Math.round(r.avg_qty)) }));
    if (!rows.length) return toast("No wear parts fall due around that date");
    const { error } = await sb.from("service_plan_parts").upsert(rows, { onConflict: "plan_id,part_id", ignoreDuplicates: true });
    if (error) return toast(errMsg(error), false);
    toast(`Added ${rows.length} parts due around the service`);
    load();
  }

  async function removePart(planId: number, partId: number) {
    await supabaseBrowser().from("service_plan_parts").delete().eq("plan_id", planId).eq("part_id", partId);
    load();
  }
  async function removePlan(id: number) {
    if (!confirm("Delete this service plan?")) return;
    await supabaseBrowser().from("service_plans").delete().eq("id", id);
    load();
  }

  if (!plans) return <Loading />;
  return (
    <div>
      <Explain>
        Before a planned service or shutdown, check that every part needed is on the shelf. “Fill from wear cycles” adds parts
        predicted to fall due within 30 days of the service date.
      </Explain>
      {editable && (
        <div className="card mb-4 grid gap-2 p-3 sm:grid-cols-[1fr_auto_auto_auto]">
          <input className="input" placeholder="Service title, e.g. A3S annual service" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <select className="input" value={form.machine_id} onChange={(e) => setForm({ ...form, machine_id: e.target.value })}>
            <option value="">Any machine</option>
            {machines.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          <input className="input" type="date" value={form.planned_on} onChange={(e) => setForm({ ...form, planned_on: e.target.value })} />
          <button className="btn-primary" onClick={create}>
            <Plus className="size-4" /> Plan service
          </button>
        </div>
      )}
      <div className="space-y-4">
        {plans.map((p) => {
          const short = p.service_plan_parts.filter((x) => x.parts.qty_unknown || x.parts.qty_on_hand < x.qty);
          const inDays = daysFromToday(p.planned_on)!;
          return (
            <div key={p.id} className="card p-4">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{p.title}</div>
                  <div className="text-xs text-slate-500">
                    {machineName(p.machine_id)} · {fmtDate(p.planned_on)} ({inDays >= 0 ? `in ${inDays} days` : `${-inDays} days ago`})
                    {p.is_demo && " · demo"}
                  </div>
                </div>
                {p.service_plan_parts.length === 0 ? (
                  <Pill tone="slate">No parts listed</Pill>
                ) : short.length === 0 ? (
                  <Pill tone="green">Ready: all {p.service_plan_parts.length} parts in stock</Pill>
                ) : (
                  <Pill tone="red">
                    {short.length} of {p.service_plan_parts.length} parts short
                  </Pill>
                )}
                {editable && (
                  <>
                    <button className="btn-secondary" onClick={() => autofill(p)}>
                      <Wand2 className="size-4" /> Fill from wear cycles
                    </button>
                    <button className="rounded p-1.5 text-slate-400 hover:text-red-600" onClick={() => removePlan(p.id)} aria-label="Delete plan">
                      <Trash2 className="size-4" />
                    </button>
                  </>
                )}
              </div>
              {p.notes && <p className="mb-2 text-xs text-slate-500">{p.notes}</p>}
              <div className="space-y-1">
                {p.service_plan_parts
                  .sort((a, b) => Number(a.parts.qty_on_hand >= a.qty) - Number(b.parts.qty_on_hand >= b.qty))
                  .map((x) => {
                    const ok = !x.parts.qty_unknown && x.parts.qty_on_hand >= x.qty;
                    return (
                      <div key={x.parts.id} className="flex items-center gap-2">
                        <div className="min-w-0 flex-1">
                          <PartCell id={x.parts.id} code={x.parts.code} description={x.parts.description} image={x.parts.image_path} />
                        </div>
                        <span className={ok ? "text-xs text-emerald-700" : "text-xs font-semibold text-red-600"}>
                          need {x.qty} · have {x.parts.qty_unknown ? "?" : x.parts.qty_on_hand}
                        </span>
                        {editable && (
                          <button className="p-1 text-slate-300 hover:text-red-600" onClick={() => removePart(p.id, x.parts.id)} aria-label="Remove part">
                            <Trash2 className="size-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
              </div>
            </div>
          );
        })}
        {plans.length === 0 && <div className="card p-8 text-center text-sm text-slate-500">No services planned.</div>}
      </div>
    </div>
  );
}

interface Claim {
  movement_id: number;
  part_id: number;
  code: string;
  description: string | null;
  image_path: string | null;
  machine_id: number | null;
  failed_on: string;
  installed_on: string;
  days_in_service: number;
  warranty_months: number;
  supplier_name: string | null;
  reason: string | null;
  claim_status: string;
}
interface Quality {
  supplier_id: number;
  supplier_name: string;
  early_failures: number;
  parts_affected: number;
  avg_days_in_service: number;
}

const CLAIM_TONE: Record<string, "amber" | "blue" | "green" | "slate" | "red"> = {
  claimable: "amber",
  claimed: "blue",
  approved: "green",
  rejected: "red",
  not_claimed: "slate",
};

export function WarrantyTab({ toast }: { toast: Toast }) {
  const { can, machineName } = useApp();
  const [rows, setRows] = useState<Claim[] | null>(null);
  const [quality, setQuality] = useState<Quality[]>([]);
  const load = async () => {
    const sb = supabaseBrowser();
    const [c, q] = await Promise.all([
      sb.from("warranty_candidates").select("*").order("failed_on", { ascending: false }),
      sb.from("supplier_quality").select("*"),
    ]);
    setRows((c.data as Claim[]) ?? []);
    setQuality((q.data as Quality[]) ?? []);
  };
  useEffect(() => {
    load();
  }, []);

  async function setStatus(r: Claim, status: string) {
    const { error } = await supabaseBrowser()
      .from("warranty_claims")
      .upsert({ movement_id: r.movement_id, status, updated_at: new Date().toISOString() });
    if (error) toast(errMsg(error), false);
    else load();
  }

  if (!rows) return <Loading />;
  return (
    <div className="space-y-6">
      <div>
        <Explain>
          A part replaced on the same machine before its warranty ran out probably failed early. Each one is money the supplier
          may owe back. Track the claim here.
        </Explain>
        <Table head={["Part", "Machine", "Installed", "Failed", "Lasted", "Supplier", "Claim"]} empty={rows.length === 0}>
          {rows.map((r) => (
            <tr key={r.movement_id}>
              <td className={td}>
                <PartCell id={r.part_id} code={r.code} description={r.description} image={r.image_path} />
              </td>
              <td className={`${td} text-xs`}>{machineName(r.machine_id)}</td>
              <td className={`${td} whitespace-nowrap`}>{fmtDate(r.installed_on)}</td>
              <td className={`${td} whitespace-nowrap`}>
                {fmtDate(r.failed_on)}
                {r.reason && <div className="text-xs text-slate-500">{r.reason}</div>}
              </td>
              <td className={`${td} whitespace-nowrap`}>
                {r.days_in_service} d <span className="text-xs text-slate-500">of {r.warranty_months * 30}</span>
              </td>
              <td className={`${td} max-w-36 truncate text-xs`}>{r.supplier_name ?? "—"}</td>
              <td className={td}>
                {can("buyer", "admin") ? (
                  <select className="input w-auto py-1 text-xs" value={r.claim_status} onChange={(e) => setStatus(r, e.target.value)}>
                    <option value="claimable">Claimable</option>
                    <option value="claimed">Claim sent</option>
                    <option value="approved">Approved</option>
                    <option value="rejected">Rejected</option>
                    <option value="not_claimed">Not claiming</option>
                  </select>
                ) : (
                  <Pill tone={CLAIM_TONE[r.claim_status] ?? "slate"}>{r.claim_status.replace("_", " ")}</Pill>
                )}
              </td>
            </tr>
          ))}
        </Table>
      </div>
      <div>
        <h3 className="mb-2 font-semibold">Supplier quality</h3>
        <Table head={["Supplier", "Early failures", "Parts affected", "Average life"]} empty={quality.length === 0}>
          {quality.map((q) => (
            <tr key={q.supplier_id}>
              <td className={td}>{q.supplier_name}</td>
              <td className={td}>{q.early_failures}</td>
              <td className={td}>{q.parts_affected}</td>
              <td className={td}>{q.avg_days_in_service} days</td>
            </tr>
          ))}
        </Table>
      </div>
    </div>
  );
}

interface CalEvent {
  id: number;
  title: string;
  kind: string;
  supplier_id: number | null;
  machine_id: number | null;
  starts_on: string;
  ends_on: string;
  is_demo: boolean;
}
const KIND_LABEL: Record<string, string> = {
  holiday: "Public holiday",
  supplier_holiday: "Supplier closed",
  shutdown: "Planned shutdown",
};

export function CalendarTab({ toast }: { toast: Toast }) {
  const { can, suppliers, machines, machineName } = useApp();
  const [rows, setRows] = useState<CalEvent[] | null>(null);
  const [form, setForm] = useState({ title: "", kind: "holiday", starts_on: "", ends_on: "", supplier_id: "", machine_id: "" });
  const editable = can("storekeeper", "buyer", "admin");
  const load = async () => {
    const { data } = await supabaseBrowser().from("calendar_events").select("*").order("starts_on");
    setRows((data as CalEvent[]) ?? []);
  };
  useEffect(() => {
    load();
  }, []);

  async function add() {
    if (!form.title || !form.starts_on) return toast("Title and start date are needed", false);
    const { error } = await supabaseBrowser()
      .from("calendar_events")
      .insert({
        title: form.title,
        kind: form.kind,
        starts_on: form.starts_on,
        ends_on: form.ends_on || form.starts_on,
        supplier_id: form.kind === "supplier_holiday" && form.supplier_id ? Number(form.supplier_id) : null,
        machine_id: form.kind === "shutdown" && form.machine_id ? Number(form.machine_id) : null,
      });
    if (error) return toast(errMsg(error), false);
    setForm({ title: "", kind: "holiday", starts_on: "", ends_on: "", supplier_id: "", machine_id: "" });
    load();
  }
  async function remove(id: number) {
    await supabaseBrowser().from("calendar_events").delete().eq("id", id);
    load();
  }

  if (!rows) return <Loading />;
  const supName = (id: number | null) => suppliers.find((s) => s.id === id)?.name ?? "";
  return (
    <div>
      <Explain>
        Holidays and supplier shutdowns that fall inside a supplier’s lead time push the arrival date back, so reorder points
        rise ahead of them. Planned shutdowns show when services happen.
      </Explain>
      {editable && (
        <div className="card mb-4 grid gap-2 p-3 sm:grid-cols-3 lg:grid-cols-6">
          <input className="input sm:col-span-2" placeholder="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <select className="input" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            {Object.entries(KIND_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          {form.kind === "supplier_holiday" ? (
            <select className="input" value={form.supplier_id} onChange={(e) => setForm({ ...form, supplier_id: e.target.value })}>
              <option value="">All suppliers</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          ) : form.kind === "shutdown" ? (
            <select className="input" value={form.machine_id} onChange={(e) => setForm({ ...form, machine_id: e.target.value })}>
              <option value="">Whole plant</option>
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          ) : (
            <div className="hidden lg:block" />
          )}
          <input className="input" type="date" value={form.starts_on} onChange={(e) => setForm({ ...form, starts_on: e.target.value })} aria-label="Start" />
          <div className="flex gap-2">
            <input className="input" type="date" value={form.ends_on} onChange={(e) => setForm({ ...form, ends_on: e.target.value })} aria-label="End" />
            <button className="btn-primary" onClick={add} aria-label="Add">
              <CalendarPlus className="size-4" />
            </button>
          </div>
        </div>
      )}
      <Table head={["When", "What", "Type", ""]} empty={rows.length === 0}>
        {rows.map((e) => {
          const past = daysFromToday(e.ends_on)! < 0;
          return (
            <tr key={e.id} className={past ? "opacity-50" : ""}>
              <td className={`${td} whitespace-nowrap`}>
                {fmtDate(e.starts_on)}
                {e.ends_on !== e.starts_on && ` – ${fmtDate(e.ends_on)}`}
              </td>
              <td className={td}>
                {e.title}
                <div className="text-xs text-slate-500">
                  {e.supplier_id ? supName(e.supplier_id) : e.machine_id ? machineName(e.machine_id) : ""}
                  {e.is_demo && " · demo"}
                </div>
              </td>
              <td className={td}>
                <Pill tone={e.kind === "shutdown" ? "blue" : e.kind === "supplier_holiday" ? "amber" : "slate"}>{KIND_LABEL[e.kind] ?? e.kind}</Pill>
              </td>
              <td className={td}>
                {editable && (
                  <button className="p-1 text-slate-300 hover:text-red-600" onClick={() => remove(e.id)} aria-label="Delete">
                    <Trash2 className="size-4" />
                  </button>
                )}
              </td>
            </tr>
          );
        })}
      </Table>
    </div>
  );
}
