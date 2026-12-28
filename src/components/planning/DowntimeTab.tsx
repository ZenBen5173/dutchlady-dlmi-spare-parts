"use client";
import Link from "next/link";
import { useState } from "react";
import { motion } from "motion/react";
import { CircleCheckBig, Loader2, Pencil, ShoppingCart, Truck, Zap } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { NewOrderModal, type DraftLine } from "@/components/orders/NewOrderModal";
import { LoadError, rm } from "@/components/reports/common";
import { SampleChip } from "@/components/SampleChip";
import { Empty, Modal, PartImage } from "@/components/ui";
import { HelpPopover } from "@/components/ui/help-popover";
import { ASSUMED, machineKey, roughly, type Choice, type CostRow, type Costs } from "@/lib/downtime";
import { EASE } from "@/lib/motion";
import { orderRef } from "@/lib/orders";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useMachineRisk, type StopRow } from "@/lib/useMachineRisk";
import { cn, errMsg } from "@/lib/utils";
import { Loading } from "./common";

type Toast = (m: string, ok?: boolean) => void;
const about = (n: number) => rm(roughly(n), true);
const percent = (chance: number) => (chance < 0.01 ? "under 1%" : `${Math.round(chance * 100)}%`);
const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

/** One way to go: how long it takes, how likely the machine stops first, and the money. */
function Option({ choice, express, best, machine }: { choice: Choice; express?: boolean; best: boolean; machine: string }) {
  const Icon = express ? Zap : Truck;
  return (
    <div className={cn("relative rounded-xl p-4 ring-1", best ? "bg-emerald-50 ring-emerald-200" : "ring-border")}>
      <p className="flex items-center gap-1.5 text-sm font-medium">
        <Icon className="size-4 text-muted-foreground" aria-hidden />
        {express ? "Pay for express" : "Wait"}
        <span className="font-normal text-muted-foreground">{days(choice.days)}</span>
        {best && (
          <span className="ml-auto flex items-center gap-1 text-xs font-medium text-emerald-800">
            <CircleCheckBig className="size-3.5" aria-hidden /> Cheapest
          </span>
        )}
      </p>
      <p className={cn("mt-2 figure", !express && "text-red-700")}>{express ? rm(choice.fee, true) : about(choice.ifStopped)}</p>
      <p className="text-sm text-muted-foreground">
        {express ? `${percent(choice.chance)} chance ${machine} still stops` : `lost if ${machine} stops, ${percent(choice.chance)} chance`}
      </p>
    </div>
  );
}

function CostForm({ costs, onClose, onSaved, toast }: { costs: Costs; onClose: () => void; onSaved: () => Promise<unknown>; toast: Toast }) {
  const { machines } = useApp();
  const inUse = machines.filter((m) => m.in_use);
  const [form, setForm] = useState<Record<string, string>>(() => ({
    hours_per_day: String(costs.hours_per_day),
    express_days: String(costs.express_days),
    express_fee: String(costs.express_fee),
    ...Object.fromEntries(inUse.map((m) => [machineKey(m.id), costs.isAssumed(m.id) ? "" : String(costs.rmPerHour(m.id))])),
  }));
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const filled = Object.entries(form).filter(([, v]) => v.trim() !== "");
    const rows: CostRow[] = filled.map(([key, v]) => ({ key, value: Number(v) }));
    const cleared = inUse.map((m) => machineKey(m.id)).filter((k) => !form[k]?.trim() && !costs.isAssumed(Number(k.split(":")[1])));
    const table = () => supabaseBrowser().from("downtime_settings");
    let { error } = await table().upsert(rows, { onConflict: "key" });
    if (!error && cleared.length) ({ error } = await table().delete().in("key", cleared));
    if (!error) await onSaved();
    setBusy(false);
    if (error) return toast(errMsg(error), false);
    toast("Costs saved");
    onClose();
  }

  const field = (key: string, label: string, limits: { min: number; max?: number; step?: number }, placeholder?: string) => (
    <label key={key} className="block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      <input
        className="input tabular-nums"
        type="number"
        inputMode="decimal"
        required={!placeholder}
        placeholder={placeholder}
        step={limits.step ?? 1}
        min={limits.min}
        max={limits.max}
        value={form[key] ?? ""}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      />
    </label>
  );
  return (
    <form onSubmit={save} className="space-y-5">
      <fieldset>
        <legend className="mb-2 item-title text-muted-foreground">RM lost for each hour a machine stops</legend>
        <div className="grid gap-3 sm:grid-cols-2">{inUse.map((m) => field(machineKey(m.id), m.name, { min: 0, step: 50 }, `${ASSUMED.rm_per_hour.toLocaleString()} (assumed)`))}</div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-3">
        {field("hours_per_day", "Hours run a day", { min: 1, max: 24 })}
        {field("express_days", "Express days", { min: 1, max: 60 })}
        {field("express_fee", "Express cost (RM)", { min: 0, step: 10 })}
      </div>
      <button className="btn-primary min-h-11 w-full" disabled={busy}>
        {busy && <Loader2 className="size-4 animate-spin" />} Save
      </button>
    </form>
  );
}

/** Parts a machine can't run without that may run out first, and what waiting costs against paying for express. */
export function DowntimeTab({ toast }: { toast: Toast }) {
  const { machineName } = useApp();
  const { risk, reload } = useMachineRisk();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<{ lines: DraftLine[]; note?: string } | null>(null);
  if (risk === undefined) return <Loading />;
  if (risk === null) return <LoadError msg="no answer from the database" />;

  const { stops, costs } = risk;
  const assumed = stops.some((s) => costs.isAssumed(s.part.machine_id));
  const express = stops.filter((s) => s.risk.best === "express");
  // when express is the cheapest, the order has to say so, or it goes out as a normal delivery
  const order = (s: StopRow) =>
    setDraft({ lines: [{ part: s.part, qty: s.orderQty }], note: s.risk.best === "express" && s.risk.express ? `Express delivery, ${days(s.risk.express.days)}` : undefined });

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="section-title">Cost of downtime</h2>
        <HelpPopover label="How is this worked out?">
          <p>Only critical parts are listed: the ones a machine can&apos;t run without.</p>
          <p>
            <strong>Chance:</strong> from the prediction model, that one more is needed than there are on the shelf before the delivery.
          </p>
          <p>
            <strong>Lost:</strong> the machine then stands still until an express delivery comes: days × hours × RM an hour.
          </p>
          <p>
            <strong>Likely loss:</strong> every loss times its chance, added up.
          </p>
        </HelpPopover>
        <SampleChip />
        {assumed && (
          <HelpPopover label="Why are the costs assumed?" mark={<span className="chip bg-amber-100 text-amber-800 ring-amber-200">Assumed costs</span>}>
            <p>Nobody has given the real loss for an hour yet, so RM {ASSUMED.rm_per_hour.toLocaleString()} is used. Change it with Edit costs.</p>
          </HelpPopover>
        )}
        <button type="button" className="btn-secondary ml-auto min-h-11" onClick={() => setEditing(true)}>
          <Pencil className="size-4" /> Edit costs
        </button>
      </div>

      {stops.length === 0 ? (
        <Empty icon={CircleCheckBig} title="No machine is likely to stop" />
      ) : (
        <>
          <div className="card flex flex-col gap-x-12 gap-y-5 rounded-2xl p-6 sm:flex-row">
            <p>
              <span className="block figure-lg text-red-700">{about(stops.reduce((n, s) => n + s.risk.wait.expected, 0))}</span>
              <span className="text-sm text-muted-foreground">likely loss if you wait</span>
            </p>
            {express.length > 0 && (
              <p>
                <span className="block figure-lg text-emerald-700">{rm(express.length * costs.express_fee, true)}</span>
                <span className="text-sm text-muted-foreground">
                  for express on {express.length} {express.length === 1 ? "part" : "parts"}
                </span>
              </p>
            )}
          </div>
          <ul className="space-y-3">
            {stops.map((s, i) => {
              const machine = machineName(s.part.machine_id);
              return (
                <motion.li
                  key={s.part.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, delay: Math.min(i, 8) * 0.06, ease: EASE.expressive }}
                  className="card rounded-2xl p-5"
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <PartImage path={s.part.image_path} className="size-11" />
                    <div className="min-w-0 flex-1 basis-32">
                      <Link href={`/parts/${s.part.id}`} className="line-clamp-2 font-medium hover:underline">
                        {s.part.description ?? s.part.code}
                      </Link>
                      <p className="text-sm text-muted-foreground">
                        {machine} · {s.part.qty_on_hand ? `${s.part.qty_on_hand} left` : "none left"}
                      </p>
                    </div>
                    {s.order ? (
                      <Link href={`/purchasing/orders/${s.order.id}`} className="btn-secondary min-h-11">
                        <Truck className="size-4" /> {orderRef(s.order.id)} {s.order.late ? "is late" : "on the way"}
                      </Link>
                    ) : (
                      <button type="button" className="btn-primary min-h-11" onClick={() => order(s)}>
                        <ShoppingCart className="size-4" /> Order
                      </button>
                    )}
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <Option choice={s.risk.wait} best={s.risk.best === "wait"} machine={machine} />
                    {s.risk.express && <Option choice={s.risk.express} express best={s.risk.best === "express"} machine={machine} />}
                  </div>
                </motion.li>
              );
            })}
          </ul>
        </>
      )}

      <Modal open={editing} onClose={() => setEditing(false)} title="Edit costs">
        <CostForm costs={costs} onClose={() => setEditing(false)} onSaved={reload} toast={toast} />
      </Modal>
      <NewOrderModal open={!!draft} onClose={() => setDraft(null)} lines={draft?.lines} note={draft?.note} />
    </section>
  );
}
