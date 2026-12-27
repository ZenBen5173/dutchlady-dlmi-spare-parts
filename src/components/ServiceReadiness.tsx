"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Trash2, Wand2, Wrench } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Modal, Toast } from "@/components/ui";
import { HelpPopover } from "@/components/ui/help-popover";
import { StatusBadge, type Status } from "@/components/ui/status-badge";
import { checkServices, type Checked } from "@/lib/readiness";
import { supabaseBrowser } from "@/lib/supabase/client";
import { cn, errMsg, fmtDate } from "@/lib/utils";
import { isDemo } from "@/lib/demo/flag";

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

type Stock = Map<number, Checked<PlanPart>[]>;

/** Service readiness for one machine, from the plans attached to it. */
function machineStatus(plans: Plan[], stock: Stock): { status: Status; missing: Checked<PlanPart>[] } {
  if (plans.length === 0) return { status: { key: "none", label: "No service planned", tone: "grey" }, missing: [] };
  const missing = plans.flatMap((p) => (stock.get(p.id) ?? []).filter((x) => x.short));
  if (missing.length > 0) return { status: { key: "missing", label: `Missing ${missing.length} ${missing.length === 1 ? "part" : "parts"}`, tone: "red" }, missing };
  if (plans.some((p) => !p.service_plan_parts.length)) return { status: { key: "none", label: "No parts listed", tone: "grey" }, missing: [] };
  return { status: { key: "ready", label: "Ready", tone: "green" }, missing: [] };
}

/**
 * The Reports page "Service readiness" strip: each machine's readiness for its next planned service,
 * and a dialog (for admin / storekeeper / buyer) to plan services and fill their parts.
 */
export function ServiceReadiness() {
  const { can, machines, machineName } = useApp();
  const editable = can("storekeeper", "buyer", "admin");
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const say = (msg: string, ok = true) => setToast({ msg, ok });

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

  const stock: Stock = useMemo(() => checkServices(plans ?? []), [plans]);

  if (!plans) return null;

  // machines that have a plan, plus any plans not tied to a machine
  const withPlans = machines
    .map((m) => ({ machine: m, plans: plans.filter((p) => p.machine_id === m.id) }))
    .filter((x) => x.plans.length > 0);
  const anyMachine = plans.filter((p) => p.machine_id === null);

  return (
    <section className="card p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="section-title">Service readiness</h2>
        <HelpPopover label="What does service readiness mean?">
          <p><strong>Ready</strong>: every part the machine&apos;s planned service needs is in stock. Services share the same stock, and the earliest one gets it first.</p>
          <p><strong>Missing N parts</strong>: some service parts are short — order them before the service day. Click to see which.</p>
          <p><strong>No service planned</strong>: no upcoming service is set for this machine.</p>
        </HelpPopover>
        {editable && (
          <button className="btn-secondary ml-auto" onClick={() => setOpen(true)}>
            <Wrench className="size-4" /> Plan services
          </button>
        )}
      </div>

      {withPlans.length === 0 && anyMachine.length === 0 ? (
        <p className="text-sm text-slate-500">No services planned yet.{editable && " Use “Plan services” to add one."}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {withPlans.map(({ machine, plans: mp }) => {
            const { status, missing } = machineStatus(mp, stock);
            const canOpen = missing.length > 0;
            return (
              <div key={machine.id} className="rounded-xl border border-slate-200 p-2.5">
                <button
                  className={cn("flex items-center gap-2 text-left", canOpen && "cursor-pointer")}
                  onClick={() => canOpen && setExpanded(expanded === machine.id ? null : machine.id)}
                >
                  <span className="text-sm font-medium">{machine.name}</span>
                  <StatusBadge status={status} />
                </button>
                {canOpen && expanded === machine.id && (
                  <ul className="mt-2 space-y-1 border-t border-slate-100 pt-2 text-sm">
                    {missing.map((x, i) => (
                      <li key={i} className="flex items-center justify-between gap-3">
                        <Link href={`/parts/${x.parts.id}`} className="min-w-0 truncate hover:underline">
                          {x.parts.description ?? x.parts.code}
                        </Link>
                        <span className="shrink-0 text-xs font-medium text-red-600">
                          need {x.qty} · have {x.parts.qty_unknown ? "?" : x.have}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
          {anyMachine.length > 0 &&
            (() => {
              const { status } = machineStatus(anyMachine, stock);
              return (
                <div className="rounded-xl border border-slate-200 p-2.5">
                  <span className="mr-2 text-sm font-medium">Any machine</span>
                  <StatusBadge status={status} />
                </div>
              );
            })()}
        </div>
      )}

      <ServicesDialog open={open} onClose={() => setOpen(false)} plans={plans} stock={stock} editable={editable} machines={machines} machineName={machineName} reload={load} say={say} />
      <Toast msg={toast?.msg ?? null} kind={toast?.ok === false ? "err" : "ok"} onDone={() => setToast(null)} />
    </section>
  );
}

function ServicesDialog({
  open,
  onClose,
  plans,
  stock,
  editable,
  machines,
  machineName,
  reload,
  say,
}: {
  open: boolean;
  onClose: () => void;
  plans: Plan[];
  stock: Stock;
  editable: boolean;
  machines: { id: number; name: string }[];
  machineName: (id: number | null) => string;
  reload: () => void;
  say: (m: string, ok?: boolean) => void;
}) {
  const [form, setForm] = useState({ title: "", machine_id: "", planned_on: "" });

  async function create() {
    if (!form.title || !form.planned_on) return say("Give the service a title and date", false);
    const { error } = await supabaseBrowser()
      .from("service_plans")
      .insert({ title: form.title, planned_on: form.planned_on, machine_id: form.machine_id ? Number(form.machine_id) : null });
    if (error) return say(errMsg(error), false);
    setForm({ title: "", machine_id: "", planned_on: "" });
    reload();
  }
  async function autofill(p: Plan) {
    const sb = supabaseBrowser();
    const until = new Date(new Date(p.planned_on).getTime() + 30 * 86400000).toISOString().slice(0, 10);
    let q = sb.from("part_wear_cycles").select("part_id, avg_qty").lte("next_due", until);
    if (p.machine_id) q = q.eq("machine_id", p.machine_id);
    const { data } = await q;
    const rows = (data ?? []).map((r) => ({ plan_id: p.id, part_id: r.part_id, qty: Math.max(1, Math.round(r.avg_qty)) }));
    if (!rows.length) return say("No wear parts fall due around that date");
    const { error } = await sb.from("service_plan_parts").upsert(rows, { onConflict: "plan_id,part_id", ignoreDuplicates: true });
    if (error) return say(errMsg(error), false);
    say(`Added ${rows.length} parts due around the service`);
    reload();
  }
  async function removePart(planId: number, partId: number) {
    await supabaseBrowser().from("service_plan_parts").delete().eq("plan_id", planId).eq("part_id", partId);
    reload();
  }
  async function removePlan(id: number) {
    if (!confirm("Delete this service plan?")) return;
    await supabaseBrowser().from("service_plans").delete().eq("id", id);
    reload();
  }

  return (
    <Modal open={open} onClose={onClose} title="Plan services">
      <div className="space-y-4">
        {editable && (
          <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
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
              <Plus className="size-4" /> Add
            </button>
          </div>
        )}
        <div className="max-h-[50vh] space-y-3 overflow-y-auto">
          {plans.map((p) => {
            const needs = stock.get(p.id) ?? [];
            const short = needs.filter((x) => x.short);
            return (
              <div key={p.id} className="rounded-xl border border-slate-200 p-3">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{p.title}</div>
                    <div className="text-xs text-slate-500">
                      {machineName(p.machine_id)} · {fmtDate(p.planned_on)}
                      {p.is_demo && !isDemo() && " · demo"}
                    </div>
                  </div>
                  {p.service_plan_parts.length === 0 ? (
                    <StatusBadge status={{ key: "none", label: "No parts listed", tone: "slate" }} />
                  ) : short.length === 0 ? (
                    <StatusBadge status={{ key: "ready", label: `Ready · ${p.service_plan_parts.length} parts`, tone: "green" }} />
                  ) : (
                    <StatusBadge status={{ key: "short", label: `${short.length} of ${p.service_plan_parts.length} short`, tone: "red" }} />
                  )}
                  {editable && (
                    <>
                      <button className="btn-secondary px-2.5 py-1 text-xs" onClick={() => autofill(p)}>
                        <Wand2 className="size-3.5" /> Fill from wear cycles
                      </button>
                      <button className="rounded p-1.5 text-slate-400 hover:text-red-600" onClick={() => removePlan(p.id)} aria-label="Delete plan">
                        <Trash2 className="size-4" />
                      </button>
                    </>
                  )}
                </div>
                <div className="space-y-1">
                  {[...needs]
                    .sort((a, b) => Number(b.short) - Number(a.short))
                    .map((x) => {
                      const ok = !x.short;
                      return (
                        <div key={x.parts.id} className="flex items-center gap-2 text-sm">
                          <Link href={`/parts/${x.parts.id}`} className="min-w-0 flex-1 truncate hover:underline">
                            {x.parts.description ?? x.parts.code}
                          </Link>
                          <span className={ok ? "text-xs text-emerald-700" : "text-xs font-semibold text-red-600"}>
                            need {x.qty} · have {x.parts.qty_unknown ? "?" : x.have}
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
          {plans.length === 0 && <p className="py-6 text-center text-sm text-slate-500">No services planned.</p>}
        </div>
      </div>
    </Modal>
  );
}
