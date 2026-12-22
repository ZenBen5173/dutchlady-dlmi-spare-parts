import { PartImage } from "@/components/ui";
import { signed, type StockCountLine } from "@/lib/counts";
import { cn } from "@/lib/utils";

/** A counted part: what the system says, what was counted, and the gap. `hideNumbers` keeps a second count blind. */
export function LineRow({ line: l, hideNumbers, note, action }: { line: StockCountLine; hideNumbers?: boolean; note?: React.ReactNode; action?: React.ReactNode }) {
  const v = l.variance ?? 0;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      <PartImage path={l.part.image_path} className="size-11 rounded-lg" />
      <span className="min-w-36 flex-1">
        <span className="block truncate text-sm font-medium">{l.part.description ?? l.part.code}</span>
        <span className="block text-xs text-muted-foreground">
          {l.part.bin ?? "no bin"} · {l.part.code}
        </span>
        {note && <span className="mt-0.5 block text-xs text-muted-foreground">{note}</span>}
      </span>
      {!hideNumbers && (
        <span className="whitespace-nowrap text-right text-sm tabular-nums">
          <span className="text-muted-foreground">{l.system_unknown ? "Unknown" : l.system_qty}</span>
          <span className="mx-1.5 text-muted-foreground">→</span>
          <b>{l.counted_qty}</b>
          {!l.system_unknown && (
            <span
              className={cn(
                "ml-2 inline-block min-w-10 rounded-md px-1.5 py-0.5 text-center text-xs font-semibold",
                v > 0 ? "bg-emerald-500/15 text-emerald-700" : v < 0 ? "bg-red-500/15 text-red-700" : "bg-muted text-muted-foreground",
              )}
            >
              {v === 0 ? "Match" : signed(v)}
            </span>
          )}
        </span>
      )}
      {action}
    </li>
  );
}
