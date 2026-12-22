"use client";
import { Loader2, TriangleAlert } from "lucide-react";
import type { SpendMove } from "./useSpend";

/** How far the figures can be trusted, in the reader's sight and not behind a "?". */
export function Basis({ lines }: { lines: (string | false | null | undefined)[] }) {
  const shown = lines.filter((l): l is string => !!l);
  if (!shown.length) return null;
  return (
    <div className="flex gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-900">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" />
      <div className="space-y-0.5">
        {shown.map((l) => (
          <p key={l}>{l}</p>
        ))}
      </div>
    </div>
  );
}

/** Fewer takes than this in a year says little about which parts really cost the most. */
const THIN = 300;
export function usageBasis(moves: SpendMove[]) {
  const takes = moves.filter((m) => m.type === "take");
  const parts = new Set(takes.map((m) => m.part_id)).size;
  return [
    takes.length < THIN && `Only ${takes.length} ${takes.length === 1 ? "take" : "takes"} of ${parts} ${parts === 1 ? "part" : "parts"} logged in the last 12 months, so this can still change a lot.`,
    takes.some((m) => m.is_simulated) && "Demo usage is included.",
  ];
}

export const Loading = () => (
  <div className="flex justify-center py-20">
    <Loader2 className="size-6 animate-spin text-slate-400" />
  </div>
);

export const LoadError = ({ msg }: { msg: string }) => <p className="card p-6 text-sm text-slate-500">Couldn&apos;t load this report ({msg}). Refresh to try again.</p>;

export const rm = (v: number, estimated = false) =>
  `${estimated ? "~" : ""}RM ${v.toLocaleString("en-MY", v < 100 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 })}`;
