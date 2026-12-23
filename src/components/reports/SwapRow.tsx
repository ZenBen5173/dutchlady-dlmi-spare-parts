"use client";
import { useState } from "react";
import { ArrowRight, ChevronDown } from "lucide-react";
import { PartCell } from "@/components/planning/common";
import { PartImage } from "@/components/ui";
import type { Swap } from "@/lib/spend";
import { cn } from "@/lib/utils";
import { rm } from "./common";
import type { SpendPart } from "./useSpend";

/** "Flange bushing, 8.00x12.00x10.00mm" is long in a list, so only the words before the first comma are shown. */
const shortName = (p: SpendPart) => p.description?.split(",")[0].trim() || p.code;

/** One saving: photo, name, old and new price, and what it saves in a year. Codes and suppliers open underneath. */
export function SwapRow({ swap: s, supplierOf }: { swap: Swap<SpendPart>; supplierOf: (p: SpendPart) => string }) {
  const [open, setOpen] = useState(false);
  const { part, cheaper } = s;
  const used = s.perYear > 0;
  return (
    <li>
      <button aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 px-4 py-4 text-left transition-colors hover:bg-muted/50 sm:gap-4 sm:px-5">
        <PartImage path={part.image_path} className="size-14" />
        <span className="flex min-w-0 flex-1 flex-col gap-x-6 gap-y-1 sm:flex-row sm:items-center">
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{shortName(part)}</span>
            {part.size && <span className="block truncate text-sm text-muted-foreground">{part.size}</span>}
          </span>
          <span className="flex items-center gap-2 whitespace-nowrap tabular-nums sm:w-56">
            <s className="text-muted-foreground" aria-label={`Price now ${rm(part.unit_price!, part.price_estimated)}`}>
              {rm(part.unit_price!, part.price_estimated)}
            </s>
            <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden />
            <span className="font-medium">{rm(cheaper.unit_price!, cheaper.price_estimated)}</span>
          </span>
        </span>
        <span className="shrink-0 text-right sm:w-28">
          <span className={cn("block font-display text-lg font-semibold tabular-nums", used ? "text-emerald-700" : "text-muted-foreground")}>{rm(used ? s.perYear : s.perUnit, !s.exact)}</span>
          <span className="block text-xs text-muted-foreground">{used ? "a year" : "each"}</span>
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="grid gap-4 border-t border-border bg-muted/40 px-4 py-4 sm:grid-cols-2 sm:px-5">
          {[
            { label: "Now", p: part },
            { label: "Cheaper", p: cheaper },
          ].map(({ label, p }) => (
            <div key={label} className="min-w-0 space-y-2">
              <p className="text-xs font-medium text-muted-foreground">{label}</p>
              <PartCell id={p.id} code={p.code} description={p.description} image={p.image_path} />
              <p className="truncate text-sm text-muted-foreground">{supplierOf(p)}</p>
            </div>
          ))}
          <p className="text-sm text-muted-foreground sm:col-span-2">
            {rm(s.perUnit, !s.exact)} saved each. {s.allowed ? "Swap allowed." : "Needs approval first."}
          </p>
        </div>
      )}
    </li>
  );
}
