"use client";
import Link from "next/link";
import { ArrowLeft, ChevronRight, HandGrab, MapPin } from "lucide-react";
import { motion } from "motion/react";
import { PartImage, StatusChip } from "@/components/ui";
import { tween } from "@/lib/motion";
import { leftOn, spotsOf, statusOn, type Pace } from "@/lib/storeRoom";
import type { Part } from "@/lib/types";
import { STATUS_STYLE, cn } from "@/lib/utils";

/** The most rows a list draws; the count above it always says how many there are. */
const ROWS = 40;

type Ahead = { pace: Map<number, Pace>; day: number };

const nameOf = (p: Part) => p.description ?? p.code;
const runsOut = (p: Part, pace: Pace | undefined, day: number) => {
  if (pace?.days_of_cover == null || p.qty_unknown || p.qty_on_hand <= 0) return null;
  const d = pace.days_of_cover - day;
  // further ahead it changes nothing today
  return d <= 0 || d > 90 ? null : `Runs out in ${d} ${d === 1 ? "day" : "days"}`;
};

function Back({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="-ml-2 mb-1 inline-flex h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground">
      <ArrowLeft className="size-4" /> {children}
    </button>
  );
}

/** Parts as rows: photo, name, where it lies, how many. `where` is left out when the list is one bin. */
export function PartList({ parts, pace, day, where = true, onOpen }: Ahead & { parts: Part[]; where?: boolean; onOpen: (p: Part) => void }) {
  return (
    <>
      <ul className="-mx-2">
        {parts.slice(0, ROWS).map((p, i) => {
          const status = statusOn(p, pace.get(p.id), day);
          const small = [where && (p.bin ?? "No bin"), runsOut(p, pace.get(p.id), day)].filter(Boolean).join(" · ");
          return (
            <motion.li key={p.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ ...tween("fast"), delay: Math.min(i, 10) * 0.025 }}>
              <button type="button" onClick={() => onOpen(p)} className="group flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-muted">
                <PartImage path={p.image_path} className="size-10 rounded-lg" />
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-sm leading-snug font-medium">{nameOf(p)}</span>
                  {small && <span className="block truncate text-xs text-muted-foreground">{small}</span>}
                </span>
                <span className="flex shrink-0 items-center gap-1.5 text-sm font-semibold tabular-nums">
                  <span className={cn("size-2 rounded-full", STATUS_STYLE[status].dot)} title={STATUS_STYLE[status].label} />
                  <span className="sr-only">{STATUS_STYLE[status].label}</span>
                  {p.qty_unknown ? "?" : leftOn(p, pace.get(p.id), day)}
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
              </button>
            </motion.li>
          );
        })}
      </ul>
      {parts.length > ROWS && <p className="mt-2 text-xs text-muted-foreground">Showing the first {ROWS}. Search to narrow it down.</p>}
    </>
  );
}

export function BinCard({ code, parts, onOpen, onBack, ...ahead }: Ahead & { code: string; parts: Part[]; onOpen: (p: Part) => void; onBack: () => void }) {
  return (
    <>
      <Back onClick={onBack}>Whole room</Back>
      <div className="mb-3 flex items-end justify-between gap-3">
        <h2 className="text-3xl font-bold tracking-tight tabular-nums">{code}</h2>
        <span className="text-sm text-muted-foreground">
          {parts.length} {parts.length === 1 ? "part" : "parts"}
        </span>
      </div>
      {parts.length > 0 ? <PartList {...ahead} parts={parts} where={false} onOpen={onOpen} /> : <p className="text-sm text-muted-foreground">No part is recorded in this bin.</p>}
    </>
  );
}

export function PartCard({
  part,
  backTo,
  onBin,
  onBack,
  machine,
  pace,
  day,
}: Ahead & { part: Part; /** the bin it was opened from */ backTo: string | null; onBin: (code: string) => void; onBack: () => void; machine: string | null }) {
  const spots = spotsOf(part.bin);
  const left = leftOn(part, pace.get(part.id), day);
  const soon = runsOut(part, pace.get(part.id), day);
  return (
    <>
      <Back onClick={onBack}>{backTo ?? "Whole room"}</Back>
      <div className="flex items-start gap-3">
        <PartImage path={part.image_path} className="size-20" />
        <div className="min-w-0">
          <h2 className="line-clamp-3 leading-snug font-semibold">{nameOf(part)}</h2>
          <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{part.code}</p>
        </div>
      </div>
      <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-muted px-4 py-3">
        <p className="text-3xl font-semibold tabular-nums">
          {part.qty_unknown ? "?" : left} <span className="text-sm font-normal text-muted-foreground">{part.unit}</span>
        </p>
        <div className="flex flex-col items-end gap-1">
          <StatusChip status={statusOn(part, pace.get(part.id), day)} />
          {soon && <span className="text-xs text-muted-foreground">{soon}</span>}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <MapPin className="size-4 text-muted-foreground" />
        {spots.map((s) => (
          <button key={s} type="button" onClick={() => onBin(s)} title={`See everything in ${s}`} className="h-11 rounded-lg border border-border px-3 text-lg font-bold tabular-nums transition-colors hover:border-ring hover:bg-muted">
            {s}
          </button>
        ))}
        {!spots.length && <span className="text-sm">{part.bin ? `${part.bin} (not on the map)` : "No bin recorded"}</span>}
      </div>
      {machine && <p className="mt-3 text-sm text-muted-foreground">Used in {machine}</p>}
      <div className="mt-5 grid gap-2">
        {!part.qty_unknown && part.qty_on_hand > 0 && (
          <Link href={`/take?part=${part.id}`} className="btn-primary h-11">
            <HandGrab className="size-4" /> Take this part
          </Link>
        )}
        <Link href={`/parts/${part.id}`} className="btn-secondary h-11">
          Open part page
        </Link>
      </div>
    </>
  );
}
