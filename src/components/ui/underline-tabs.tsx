"use client";
import { motion } from "motion/react";
import { SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";

export type UnderlineTab<T extends string> = { id: T; label: string; icon: React.ElementType; count?: number };

/** Page tabs with the line that slides between them, the same look as the catalogue's Catalogue / Table. */
export function UnderlineTabs<T extends string>({ tabs, value, onChange, label }: { tabs: UnderlineTab<T>[]; value: T; onChange: (id: T) => void; label: string }) {
  return (
    <nav aria-label={label} className="mb-4 flex items-center gap-1 border-b border-border">
      {tabs.map(({ id, label: text, icon: Icon, count }) => {
        const on = id === value;
        return (
          <button key={id} type="button" aria-current={on ? "page" : undefined} onClick={() => onChange(id)} className="group relative -mb-px pb-1.5 text-sm outline-none">
            <span
              className={cn(
                "flex items-center gap-1.5 rounded-md px-2 py-1.5 transition-colors duration-200 group-hover:bg-muted/60 group-focus-visible:ring-2 group-focus-visible:ring-ring",
                on ? "font-medium text-foreground" : "text-muted-foreground group-hover:text-foreground",
              )}
            >
              <Icon className="size-4 transition-transform duration-200 group-hover:-rotate-6 group-hover:scale-110" />
              {text}
              {!!count && <span className="rounded-full bg-red-500 px-1.5 text-xs leading-4.5 font-semibold text-white tabular-nums">{count}</span>}
            </span>
            {on && <motion.span layoutId={`underline-${label}`} transition={SPRING.default} className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-foreground" />}
          </button>
        );
      })}
    </nav>
  );
}
