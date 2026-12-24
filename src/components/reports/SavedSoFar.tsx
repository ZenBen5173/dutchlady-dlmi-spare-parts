"use client";
import Link from "next/link";
import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { BadgePercent, PackageCheck, ShieldCheck } from "lucide-react";
import { SampleChip } from "@/components/SampleChip";
import { Skeleton } from "@/components/ui/skeleton";
import { EASE } from "@/lib/motion";
import { fmtDay } from "@/lib/orders";
import { savedByMonth, sumOf, type SavingKind } from "@/lib/saved";
import { cn } from "@/lib/utils";
import { LoadError, ReportTitle, signedRm } from "./common";
import { SavedChart } from "./SavedChart";
import { useSaved } from "./useSaved";

const KINDS: { kind: SavingKind; label: string; start: string; icon: React.ElementType; href: string }[] = [
  { kind: "price", label: "Lower prices", start: "Add the price paid on a part's Price history", icon: BadgePercent, href: "/parts" },
  { kind: "shipping", label: "Combined orders", start: "Order several parts together", icon: PackageCheck, href: "/planning?tab=combined" },
  { kind: "warranty", label: "Warranty claims", start: "Mark a claim as approved", icon: ShieldCheck, href: "/planning?tab=warranty" },
];
const SHOWN = 5;

/** What has really been saved since the first record, kept apart from what could still be saved. */
export function SavedSoFar() {
  const reduce = useReducedMotion();
  const { saved, error } = useSaved();
  const [picked, setPicked] = useState<SavingKind | null>(null);
  const [more, setMore] = useState(false);
  if (error) return <LoadError msg={error} />;
  if (!saved) return <Skeleton className="h-80 rounded-2xl" />;

  const months = savedByMonth(saved);
  const since = saved.at(-1)?.on;
  const rows = picked ? saved.filter((s) => s.kind === picked) : saved;

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-2">
        <ReportTitle title="Saved so far">
          <p>Only things that really happened are counted.</p>
          <p>
            <strong>Lower prices:</strong> the price paid against the usual price before it. Paying more is taken off.
          </p>
          <p>
            <strong>Combined orders:</strong> one delivery for each order with several parts. This is an estimate (~).
          </p>
          <p>
            <strong>Warranty claims:</strong> the price of parts in approved claims.
          </p>
        </ReportTitle>
        <SampleChip />
      </div>

      <div className="card space-y-6 p-6">
        <p className="flex flex-wrap items-baseline gap-x-2.5">
          <span className={cn("font-display text-4xl font-semibold tracking-tight tabular-nums md:text-5xl", !saved.length && "text-muted-foreground")}>{signedRm(sumOf(saved), saved.some((s) => s.estimated))}</span>
          <span className="text-lg text-muted-foreground">{since ? `since ${fmtDay(since)}` : "nothing recorded yet"}</span>
        </p>
        {months.length > 0 && <SavedChart months={months} />}
        <div className="grid gap-3 sm:grid-cols-3">
          {KINDS.map(({ kind, label, start, icon: Icon, href }, i) => {
            const list = saved.filter((s) => s.kind === kind);
            const body = (
              <>
                <Icon className="size-5 shrink-0 text-emerald-600 transition-transform duration-200 group-hover:-rotate-6 group-hover:scale-110" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-muted-foreground">{label}</span>
                  {list.length ? (
                    <span className="block font-display text-lg font-semibold tabular-nums">{signedRm(sumOf(list), list.some((s) => s.estimated))}</span>
                  ) : (
                    <span className="block text-sm font-medium">{start}</span>
                  )}
                </span>
              </>
            );
            const look = "group flex w-full items-center gap-3 rounded-xl p-4 text-left ring-1 ring-border transition-colors hover:bg-muted/60";
            return (
              <motion.div key={kind} initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.1 + i * 0.07, ease: EASE.expressive }}>
                {list.length ? (
                  <button aria-pressed={picked === kind} onClick={() => setPicked(picked === kind ? null : kind)} className={cn(look, picked === kind && "bg-muted ring-2 ring-emerald-500")}>
                    {body}
                  </button>
                ) : (
                  <Link href={href} className={look}>
                    {body}
                  </Link>
                )}
              </motion.div>
            );
          })}
        </div>
      </div>

      {rows.length > 0 && (
        <>
          <ul className="card divide-y divide-border overflow-hidden">
            {rows.slice(0, more ? 100 : SHOWN).map((s) => (
              <li key={s.key}>
                <Link href={s.href} className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-muted/50 sm:px-5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{s.title}</span>
                    <span className="block truncate text-sm text-muted-foreground">{s.detail}</span>
                  </span>
                  <span className="hidden text-sm whitespace-nowrap text-muted-foreground sm:block">{fmtDay(s.on)}</span>
                  <span className={cn("w-24 shrink-0 text-right font-semibold tabular-nums", s.amount > 0 ? "text-emerald-700" : "text-muted-foreground")}>{signedRm(s.amount, s.estimated)}</span>
                </Link>
              </li>
            ))}
          </ul>
          {rows.length > SHOWN && (
            <button className="btn-secondary mx-auto flex" aria-expanded={more} onClick={() => setMore(!more)}>
              {more ? "Show less" : rows.length > 100 ? "Show the latest 100" : `Show all ${rows.length}`}
            </button>
          )}
        </>
      )}
    </section>
  );
}
