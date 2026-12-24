"use client";
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE, SPRING } from "@/lib/motion";
import type { SavedMonth } from "@/lib/saved";
import { cn } from "@/lib/utils";
import { signedRm } from "./common";

const name = (month: string, long = false) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-MY", long ? { month: "long", year: "numeric" } : { month: "short" }).slice(0, long ? undefined : 3);
};

/**
 * The running total, one bar a month: pale for what was saved before, strong for what that month added. Follows the bars
 * of Living Charts in the component library, without the looping, as these heights are real figures.
 */
export function SavedChart({ months }: { months: SavedMonth[] }) {
  const reduce = useReducedMotion();
  const [over, setOver] = useState<number | null>(null);
  const top = Math.max(1, ...months.map((m) => Math.max(m.total, m.total - m.added)));
  const height = (v: number) => (Math.max(0, v) / top) * 100;
  const hit = over === null ? null : months[over];

  return (
    <div className="relative -mt-4 pt-12" onPointerLeave={() => setOver(null)}>
      <AnimatePresence>
        {hit && over !== null && (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0, left: `${Math.min(88, Math.max(12, ((over + 0.5) / months.length) * 100))}%` }}
            exit={{ opacity: 0, y: 4 }}
            transition={reduce ? { duration: 0 } : SPRING.default}
            className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg border border-border bg-popover px-2.5 py-1.5 text-center text-xs whitespace-nowrap shadow-card-lg"
          >
            <span className="block text-muted-foreground">{name(hit.month, true)}</span>
            <span className="font-semibold tabular-nums">{hit.added > 0 ? "+" : ""}{signedRm(hit.added)}</span>
          </motion.div>
        )}
      </AnimatePresence>
      <ul className="flex h-40 items-end gap-1.5 sm:gap-2.5">
        {months.map((m, i) => {
          const before = Math.min(m.total, m.total - m.added);
          return (
            <li
              key={m.month}
              tabIndex={0}
              aria-label={`${name(m.month, true)}: ${signedRm(m.added)}, ${signedRm(m.total)} in total`}
              onPointerEnter={() => setOver(i)}
              onPointerDown={() => setOver(i)}
              onFocus={() => setOver(i)}
              onBlur={() => setOver(null)}
              className="relative flex h-full max-w-20 flex-1 cursor-default flex-col justify-end rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <motion.span
                className={cn("flex origin-bottom flex-col overflow-hidden rounded-t-md transition-opacity duration-200", over !== null && over !== i && "opacity-50")}
                style={{ height: `${height(m.total)}%` }}
                initial={reduce ? false : { scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ duration: 0.6, delay: i * 0.04, ease: EASE.expressive }}
              >
                {m.added > 0 && <span className="w-full bg-emerald-500" style={{ flex: m.added }} />}
                {before > 0 && <span className="w-full bg-emerald-500/25" style={{ flex: before }} />}
              </motion.span>
            </li>
          );
        })}
      </ul>
      <div className="mt-2 flex gap-1.5 border-t border-border pt-2 sm:gap-2.5" aria-hidden>
        {months.map((m, i) => (
          <span key={m.month} className={cn("max-w-20 min-w-0 flex-1 text-center text-xs text-muted-foreground transition-colors", over === i && "font-medium text-foreground")}>
            <span className="sm:hidden">{name(m.month).charAt(0)}</span>
            <span className="hidden sm:inline">{name(m.month)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
