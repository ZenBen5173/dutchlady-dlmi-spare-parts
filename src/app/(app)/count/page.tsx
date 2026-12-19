"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { ArrowRight, CheckCircle2, ClipboardCheck, Lock, Plus, XCircle } from "lucide-react";
import { CountGate } from "./gate";
import { PageHeader } from "@/components/ui";
import { COUNT_SELECT, countTitle, type StockCount } from "@/lib/counts";
import { tween } from "@/lib/motion";
import { supabaseBrowser } from "@/lib/supabase/client";
import { cn, fmtDate, timeAgo } from "@/lib/utils";

type Summary = StockCount & { lines: { counted_qty: number | null; variance: number | null }[] };

export default function CountPage() {
  return (
    <CountGate>
      <Counts />
    </CountGate>
  );
}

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

function Counts() {
  const [counts, setCounts] = useState<Summary[] | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabaseBrowser()
      .from("stock_counts")
      .select(`${COUNT_SELECT}, lines:stock_count_lines(counted_qty, variance)`)
      .order("created_at", { ascending: false })
      .limit(40);
    setCounts((data ?? []) as Summary[]);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const open = counts?.filter((c) => c.status === "open") ?? [];
  const past = counts?.filter((c) => c.status !== "open") ?? [];

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="Stock count"
        actions={
          <Link href="/count/new" className="btn-primary">
            <Plus className="size-4" /> New count
          </Link>
        }
      />

      <section className="mb-8">
        <h2 className="section-title mb-3">In progress</h2>
        {counts === null ? (
          <div className="h-24 animate-pulse rounded-xl bg-muted" />
        ) : open.length === 0 ? (
          <Link
            href="/count/new"
            className="group flex items-center gap-4 rounded-xl border-2 border-dashed border-border px-5 py-6 text-sm text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
          >
            <ClipboardCheck className="size-8 shrink-0 text-muted-foreground/60 group-hover:text-primary" />
            <span>
              <span className="block font-medium text-foreground">No count running</span>
              Pick a shelf or a set of parts to count. They stay locked until you sign the count off.
            </span>
          </Link>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {open.map((c, i) => {
              const done = c.lines.filter((l) => l.counted_qty !== null).length;
              return (
                <motion.div key={c.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...tween("base"), delay: i * 0.04 }}>
                  <Link href={`/count/${c.id}`} className="card group flex items-center gap-4 p-4 transition-shadow hover:shadow-card-lg">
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
                  <Link href={`/count/${c.id}`} className="flex flex-wrap items-baseline justify-between gap-x-4 rounded-lg px-3 py-2 hover:bg-muted">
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
