"use client";
import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, CheckCircle2, Loader2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { SampleChip } from "@/components/SampleChip";
import { Empty, PartImage, Toast } from "@/components/ui";
import { normalText, WATCH } from "@/lib/machineWatch";
import { EASE } from "@/lib/motion";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useMachineRisk, type MachineAlertRow } from "@/lib/useMachineRisk";
import { cn, errMsg } from "@/lib/utils";
import { LoadError, Loading, ReportTitle } from "./common";

const DAY = 86_400_000;
const days = (n: number) => (n === 0 ? "under a day" : `${n} day${n === 1 ? "" : "s"}`);

/** often: units used in each 30 days of the last year. early: how many days each one lasted. The last bar is the odd one. */
function history(w: MachineAlertRow) {
  if (w.kind === "often") {
    const bars = Array<number>(12).fill(0);
    const now = Date.now();
    for (const u of w.uses) {
      const i = 11 - Math.floor((now - Date.parse(u.at)) / (WATCH.windowDays * DAY));
      if (i >= 0) bars[i] += u.qty;
    }
    return { bars, line: w.normal, caption: "Used every 30 days, last 12 months" };
  }
  const on = [...new Set(w.uses.map((u) => Math.floor(Date.parse(u.at) / DAY)))];
  return { bars: on.slice(1).map((d, i) => d - on[i]).slice(-12), line: w.usual!, caption: "Days each one lasted" };
}

function Bars({ w, delay }: { w: MachineAlertRow; delay: number }) {
  const { bars, line, caption } = history(w);
  const max = Math.max(...bars, line, 1);
  return (
    <figure className="w-full sm:w-56">
      <div className="relative flex h-16 items-end gap-1" role="img" aria-label={`${caption}: ${bars.join(", ")}`}>
        {bars.map((v, i) => (
          <motion.span
            key={i}
            title={String(v)}
            className={cn("flex-1 origin-bottom rounded-sm", i === bars.length - 1 ? "bg-red-500" : "bg-slate-300")}
            style={{ height: `${Math.max(3, (v / max) * 100)}%` }}
            initial={{ scaleY: 0 }}
            animate={{ scaleY: 1 }}
            transition={{ duration: 0.5, delay: delay + i * 0.03, ease: EASE.expressive }}
          />
        ))}
        <span className="absolute inset-x-0 border-t border-dashed border-foreground/50" style={{ bottom: `${(line / max) * 100}%` }} aria-hidden />
      </div>
      <figcaption className="mt-1.5 text-xs text-muted-foreground">{caption}</figcaption>
    </figure>
  );
}

/** Machines that use a part far more often than they normally do. */
export function MachineChecks() {
  const { machineName } = useApp();
  const { risk, reload } = useMachineRisk();
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  if (risk === undefined) return <Loading what="machines" />;
  if (risk === null) return <LoadError msg="no answer from the database" />;

  async function done(w: MachineAlertRow, key: string) {
    setBusy(key);
    const { error } = await supabaseBrowser()
      .from("machine_checks")
      .upsert({ machine_id: w.machine_id, part_id: w.part_id, checked_at: new Date().toISOString() }, { onConflict: "machine_id,part_id" });
    if (error) setToast({ msg: errMsg(error), ok: false });
    else {
      await reload();
      setToast({ msg: `${machineName(w.machine_id)} is checked`, ok: true });
    }
    setBusy(null);
  }

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-2">
        <ReportTitle title="Machines to check">
          <p>The model learns how often each machine normally uses each part. A machine is listed when:</p>
          <p>
            <strong>Too many:</strong> it used at least {WATCH.times} times the normal number in {WATCH.windowDays} days, and {WATCH.minUsed} or more.
          </p>
          <p>
            <strong>Too early:</strong> a part that is replaced at a steady pace had to be replaced long before its time.
          </p>
          <p>It says something is unusual, not what is broken. Checked hides it until the part is used there again.</p>
        </ReportTitle>
        <SampleChip />
      </div>
      {risk.warnings.length === 0 && <Empty icon={CheckCircle2} title="Every machine is normal" />}
      <ul className="space-y-3">
        <AnimatePresence initial>
          {risk.warnings.map((w, i) => {
            const key = `${w.machine_id}|${w.part_id}`;
            return (
              <motion.li
                key={key}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: 24 }}
                transition={{ duration: 0.4, delay: Math.min(i, 8) * 0.05, ease: EASE.expressive }}
                className="card flex flex-col gap-5 rounded-2xl p-5 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1">
                  <h3 className="section-title">{machineName(w.machine_id)}</h3>
                  <Link href={`/parts/${w.part_id}`} className="group mt-2 flex items-center gap-3">
                    <PartImage path={w.part.image_path} className="size-11" />
                    <span className="min-w-0">
                      <span className="line-clamp-2 text-sm font-medium group-hover:underline">{w.part.description ?? w.part.code}</span>
                      <span className="block truncate text-xs text-muted-foreground">{w.part.code}</span>
                    </span>
                  </Link>
                </div>
                <p className="shrink-0 sm:w-44">
                  <span className="block figure text-red-700">{w.kind === "often" ? `${w.used} used` : days(w.lasted!)}</span>
                  <span className="block text-sm text-muted-foreground">
                    {w.kind === "often" ? `in ${WATCH.windowDays} days, ${normalText(w.normal)}` : `lasted, normally ${days(w.usual!)}`}
                  </span>
                </p>
                <Bars w={w} delay={0.15 + i * 0.05} />
                <button type="button" className="btn-secondary min-h-11 shrink-0" disabled={busy !== null} onClick={() => done(w, key)}>
                  {busy === key ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Checked
                </button>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
      <Toast msg={toast?.msg ?? null} kind={toast?.ok === false ? "err" : "ok"} onDone={() => setToast(null)} />
    </section>
  );
}
