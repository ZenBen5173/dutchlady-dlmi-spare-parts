"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { ArrowRight, CheckCircle2, ClipboardCheck, Lock, PenLine, Plus, XCircle } from "lucide-react";
import { useCountEnv } from "./CountEnv";
import { HelpPopover } from "@/components/ui/help-popover";
import { countTitle, type CountSummary } from "@/lib/counts";
import { tween } from "@/lib/motion";
import { cn, errMsg, fmtDate, timeAgo } from "@/lib/utils";

/** A ring that fills as the parts are counted. */
function Ring({ done, total }: { done: number; total: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const frac = total ? done / total : 0;
  return (
    <div className="relative grid size-16 shrink-0 place-items-center">
      <svg viewBox="0 0 64 64" className="absolute inset-0 -rotate-90">
        <circle cx="32" cy="32" r={r} className="fill-none stroke-muted" strokeWidth="6" />
        <motion.circle
          cx="32"
          cy="32"
          r={r}
          className="fill-none stroke-primary"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - frac) }}
          transition={tween("slow")}
        />
      </svg>
      <span className="text-sm font-semibold tabular-nums">{Math.round(frac * 100)}%</span>
    </div>
  );
}

export function CountList() {
  const { base, store } = useCountEnv();
  const [counts, setCounts] = useState<CountSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setCounts(await store.list());
      setError(null);
    } catch (e) {
      setError(errMsg(e));
      setCounts([]);
    }
  }, [store]);
  useEffect(() => {
    load();
  }, [load]);

  const waiting = counts?.filter((c) => c.status === "open" && c.submitted_at) ?? [];
  const open = counts?.filter((c) => c.status === "open" && !c.submitted_at) ?? [];
  const past = counts?.filter((c) => c.status !== "open") ?? [];

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title flex items-center gap-2">
            Stock count
            <HelpPopover label="How does a stock count work?">
              <p>
                <strong>1. Start</strong>: pick a few shelves, or the whole store. Those parts are locked, so nobody can take or receive them.
              </p>
              <p>
                <strong>2. Count</strong>: go bin by bin and type what you see. The system number stays hidden.
              </p>
              <p>
                <strong>3. Check</strong>: only the differences are listed. Big ones are counted again and get a reason.
              </p>
              <p>
                <strong>4. Sign off</strong>: a second person checks the count and signs. Only then does the stock change.
              </p>
            </HelpPopover>
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">Check that the shelves hold what the system says.</p>
        </div>
        <Link href={`${base}/new`} className="btn-primary">
          <Plus className="size-4" /> New count
        </Link>
      </div>

      {error && <p className="mb-4 text-sm text-red-600">{error}</p>}

      {waiting.length > 0 && (
        <section className="mb-8">
          <h2 className="section-title mb-3">Waiting for sign-off</h2>
          <div className="grid gap-3">
            {waiting.map((c) => {
              const diffs = c.lines.filter((l) => l.variance !== 0).length;
              return (
                <Link key={c.id} href={`${base}/${c.id}`} className="card group flex items-center gap-4 border-primary/40 p-4 transition-shadow hover:shadow-card-lg">
                  <span className="grid size-12 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                    <PenLine className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{countTitle(c)}</span>
                    <span className="block text-sm text-muted-foreground">
                      Counted by {c.submitter?.full_name ?? "someone"}, {timeAgo(c.submitted_at!)} · {diffs ? `${diffs} of ${c.lines.length} parts will change` : `all ${c.lines.length} parts match`}
                    </span>
                  </span>
                  <ArrowRight className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <section className="mb-8">
        <h2 className="section-title mb-3">In progress</h2>
        {counts === null ? (
          <div className="h-24 animate-pulse rounded-xl bg-muted" />
        ) : open.length === 0 ? (
          <Link
            href={`${base}/new`}
            className="group flex items-center gap-4 rounded-xl border-2 border-dashed border-border px-5 py-6 text-sm text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
          >
            <ClipboardCheck className="size-8 shrink-0 text-muted-foreground/60 group-hover:text-primary" />
            <span>
              <span className="block font-medium text-foreground">No count running</span>
              Pick a few shelves, or the whole store. The parts stay locked until the count is signed off.
            </span>
          </Link>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {open.map((c, i) => {
              const done = c.lines.filter((l) => l.counted_qty !== null).length;
              return (
                <motion.div key={c.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...tween("base"), delay: i * 0.04 }}>
                  <Link href={`${base}/${c.id}`} className="card group flex items-center gap-4 p-4 transition-shadow hover:shadow-card-lg">
                    <Ring done={done} total={c.lines.length} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{countTitle(c)}</span>
                      <span className="block text-sm tabular-nums text-muted-foreground">
                        {done} of {c.lines.length} counted
                      </span>
                      <span className="mt-1 flex items-center gap-1 text-xs text-amber-700">
                        <Lock className="size-3" /> {c.lines.length} parts locked · {c.starter?.full_name ?? "Someone"} · {timeAgo(c.created_at)}
                      </span>
                    </span>
                    <ArrowRight className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </motion.div>
              );
            })}
          </div>
        )}
      </section>

      {past.length > 0 && (
        <section>
          <h2 className="section-title mb-3">Finished</h2>
          <ol className="relative ml-3 border-l border-border">
            {past.map((c) => {
              const diffs = c.lines.filter((l) => l.variance !== null && l.variance !== 0).length;
              const posted = c.status === "posted";
              return (
                <li key={c.id} className="relative pb-3 pl-6">
                  <span className={cn("absolute -left-[9px] top-3 grid size-4 place-items-center rounded-full bg-background")}>
                    {posted ? <CheckCircle2 className="size-4 text-emerald-600" /> : <XCircle className="size-4 text-muted-foreground" />}
                  </span>
                  <Link href={`${base}/${c.id}`} className="flex flex-wrap items-baseline justify-between gap-x-4 rounded-lg px-3 py-2 hover:bg-muted">
                    <span className="min-w-0">
                      <span className={cn("font-medium", !posted && "text-muted-foreground line-through")}>{countTitle(c)}</span>
                      <span className="ml-2 text-xs text-muted-foreground">
                        {posted ? `Signed off by ${c.signer?.full_name ?? c.starter?.full_name ?? "—"}` : "Cancelled"} · {fmtDate(c.posted_at ?? c.cancelled_at ?? c.created_at)}
                      </span>
                    </span>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {c.lines.length} parts
                      {posted && (
                        <>
                          {" · "}
                          <span className={diffs ? "font-medium text-red-600" : "text-emerald-600"}>{diffs ? `${diffs} adjusted` : "all matched"}</span>
                        </>
                      )}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </div>
  );
}
