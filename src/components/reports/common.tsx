"use client";
import { Loader2 } from "lucide-react";
import { HelpPopover } from "@/components/ui/help-popover";
import { cn } from "@/lib/utils";
import type { SpendMove } from "./useSpend";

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
  return [takes.length < THIN && `Only ${takes.length} ${takes.length === 1 ? "take was" : "takes were"} logged in 12 months.`, takes.some((m) => m.is_simulated) && "Demo usage is included."];
}

export const Loading = () => (
  <div className="flex justify-center py-20">
    <Loader2 className="size-6 animate-spin text-slate-400" />
  </div>
);

export const LoadError = ({ msg }: { msg: string }) => <p className="card p-6 text-sm text-slate-500">Couldn&apos;t load this report ({msg}). Refresh to try again.</p>;

export const rm = (v: number, estimated = false) =>
  `${estimated ? "~" : ""}RM ${v.toLocaleString("en-MY", v < 100 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 })}`;

/** Short enough for the middle of a donut: RM 27,191, but RM 2.17M. */
export const rmShort = (v: number, estimated = false) => (v < 1e6 ? rm(v, estimated) : `${estimated ? "~" : ""}RM ${(v / 1e6).toFixed(2)}M`);
