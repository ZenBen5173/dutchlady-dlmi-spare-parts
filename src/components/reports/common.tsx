"use client";
import { Loader2 } from "lucide-react";
import { HelpPopover } from "@/components/ui/help-popover";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { SpendMove } from "./useSpend";
import { isDemo } from "@/lib/demo/flag";

/** Marks a figure that uses estimated prices or little usage. What it rests on is one hover or tap away. */
export function Estimate({ lines }: { lines: (string | false | null | undefined)[] }) {
  const shown = lines.filter((l): l is string => !!l);
  if (!shown.length) return null;
  return (
    <HelpPopover label="Why is this an estimate?" mark={<span className="chip bg-amber-100 text-amber-800 ring-amber-200">Estimate</span>}>
      {shown.map((l) => (
        <p key={l}>{l}</p>
      ))}
    </HelpPopover>
  );
}

export function ReportTitle({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-1.5">
      <h2 className="section-title">{title}</h2>
      <HelpPopover label={`How does ${title} work?`}>{children}</HelpPopover>
    </div>
  );
}

export function Toggle<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div className="flex gap-1 rounded-xl bg-slate-200/60 p-1 text-sm">
      {options.map((o) => (
        <button key={o.value} aria-pressed={value === o.value} onClick={() => onChange(o.value)} className={cn("rounded-lg px-3 py-1.5 font-semibold whitespace-nowrap", value === o.value && "bg-card shadow-sm")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Fewer takes than this in a year says little about which parts really cost the most. */
const THIN = 300;
export function usageBasis(moves: SpendMove[]) {
  const takes = moves.filter((m) => m.type === "take");
  return [takes.length < THIN && `Only ${takes.length} ${takes.length === 1 ? "take was" : "takes were"} logged in 12 months.`, !isDemo() && takes.some((m) => m.is_simulated) && "Demo usage is included."];
}

/** The outline of a report while its figures load, so a click on a tab is answered at once. */
export const Loading = ({ what }: { what: string }) => (
  <div role="status" className="space-y-4">
    <p className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
      <Loader2 className="size-4 animate-spin text-primary" /> Loading {what}…
    </p>
    <div className="card flex flex-col items-center gap-x-10 gap-y-6 p-6 md:flex-row md:px-10" aria-hidden>
      <Skeleton className="size-[200px] shrink-0 rounded-full [mask:radial-gradient(circle,transparent_76px,#000_77px)]" />
      <div className="grid w-full flex-1 grid-cols-3 gap-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-32 rounded-2xl" style={{ animationDelay: `${i * 120}ms` }} />
        ))}
      </div>
    </div>
    <div className="card space-y-3 p-4" aria-hidden>
      {[0, 1, 2, 3, 4].map((i) => (
        <Skeleton key={i} className="h-10" style={{ animationDelay: `${i * 120}ms` }} />
      ))}
    </div>
  </div>
);

export const LoadError = ({ msg }: { msg: string }) => <p className="card p-6 text-sm text-slate-500">Couldn&apos;t load this report ({msg}). Refresh to try again.</p>;

export const rm = (v: number, estimated = false) =>
  `${estimated ? "~" : ""}RM ${v.toLocaleString("en-MY", v < 100 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 })}`;

/** The same, with the minus sign in front of the RM. */
export const signedRm = (v: number, estimated = false) => `${v < 0 ? "−" : ""}${rm(Math.abs(v), estimated)}`;

/** Short enough for the middle of a donut: RM 27,191, but RM 2.17M. */
export const rmShort = (v: number, estimated = false) => (v < 1e6 ? rm(v, estimated) : `${estimated ? "~" : ""}RM ${(v / 1e6).toFixed(2)}M`);
