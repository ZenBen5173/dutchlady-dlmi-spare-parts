"use client";
import { useRef, useState } from "react";
import { AnimatePresence, motion, useInView, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export interface MachineHealth {
  machine: string;
  out_of_stock: number;
  at_risk: number;
  in_stock: number;
}

const SEGMENTS = [
  { key: "out_of_stock", label: "Out", color: "#dc2626" },
  { key: "at_risk", label: "High risk", color: "#f59e0b" },
  { key: "in_stock", label: "OK", color: "#10b981" },
] as const;

/** Round the largest total up to a tidy axis end, with 4 evenly spaced ticks. */
function niceAxis(max: number) {
  if (max <= 0) return { end: 4, ticks: [0, 1, 2, 3, 4] };
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const end = step * Math.ceil(max / step);
  const ticks: number[] = [];
  for (let t = 0; t <= end + 1e-9; t += step) ticks.push(Math.round(t));
  return { end, ticks };
}

/**
 * Stacked horizontal bars for stock health per machine. Each machine's bar pours out from the left as one piece on a
 * soft spring (a slight overshoot, like liquid settling), one row after another, and a sheen runs along it every 3 seconds
 * once it has landed. When the numbers change the bars flow to their new lengths. Hover a row for its numbers.
 */
export function MachineHealthChart({ data }: { data: MachineHealth[] }) {
  const reduce = useReducedMotion();
  const [active, setActive] = useState<string | null>(null);
  // pour the bars in when the chart scrolls into view, not on page load while it's still off screen
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.35 });
  const show = seen || !!reduce;
  const totals = data.map((d) => d.out_of_stock + d.at_risk + d.in_stock);
  const { end, ticks } = niceAxis(Math.max(0, ...totals));

  return (
    <div ref={ref}>
      <div className="relative">
        {/* grid lines, behind the bars */}
        <div className="pointer-events-none absolute inset-y-0 right-2 left-[7.5rem] sm:left-[9rem]">
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute inset-y-0 border-l border-dashed border-border"
              style={{ left: `${(t / end) * 100}%` }}
            />
          ))}
        </div>

        <ul className="relative space-y-2" onMouseLeave={() => setActive(null)}>
          {data.map((d, i) => {
            const total = totals[i];
            const dim = active !== null && active !== d.machine;
            return (
              <li
                key={d.machine}
                className="flex items-center gap-3"
                onMouseEnter={() => setActive(d.machine)}
                onFocus={() => setActive(d.machine)}
                tabIndex={0}
                aria-label={`${d.machine}: ${d.out_of_stock} out, ${d.at_risk} high risk, ${d.in_stock} OK`}
              >
                <span
                  className={cn(
                    "w-[6.75rem] shrink-0 text-right text-xs leading-tight text-muted-foreground transition-colors sm:w-[8.25rem]",
                    active === d.machine && "font-medium text-foreground",
                  )}
                >
                  {d.machine}
                </span>
                <div className="relative mr-2 h-7 flex-1">
                  <motion.div
                    className="absolute inset-y-0 left-0 flex overflow-hidden rounded-r-md"
                    initial={reduce ? false : { width: "0%" }}
                    animate={{ width: show ? `${(total / end) * 100}%` : "0%", opacity: dim ? 0.35 : 1 }}
                    transition={
                      reduce
                        ? { duration: 0 }
                        : {
                            width: { type: "spring", stiffness: 55, damping: 13, mass: 1, delay: 0.15 + i * 0.09 },
                            opacity: { duration: 0.2 },
                          }
                    }
                  >
                    {SEGMENTS.map((s) => (
                      <span
                        key={s.key}
                        className="h-full transition-[flex-grow] duration-700 ease-out"
                        style={{ flexGrow: d[s.key], flexBasis: 0, background: s.color }}
                      />
                    ))}
                    {/* sheen that runs along the bar every 3 seconds once it has poured out (moved with a transform,
                        so it stays smooth) */}
                    {show && !reduce && (
                      <motion.span
                        aria-hidden
                        className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent will-change-transform"
                        initial={{ x: "-100%" }}
                        animate={{ x: "300%" }}
                        transition={{
                          duration: 1.1,
                          ease: "easeInOut",
                          delay: 0.9 + i * 0.09,
                          repeat: Infinity,
                          repeatDelay: 1.9,
                        }}
                      />
                    )}
                  </motion.div>

                  {/* numbers for the hovered row */}
                  <AnimatePresence>
                    {active === d.machine && (
                      <motion.div
                        initial={{ opacity: 0, y: 4, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 4, scale: 0.96 }}
                        transition={{ type: "spring", stiffness: 500, damping: 32 }}
                        className="pointer-events-none absolute bottom-[calc(100%+6px)] z-10 flex gap-3 rounded-lg bg-popover px-3 py-1.5 text-xs whitespace-nowrap shadow-lg ring-1 ring-border"
                        style={{ left: `min(${(total / end) * 100}%, calc(100% - 15rem))` }}
                      >
                        <span className="font-semibold">{total.toLocaleString()} parts</span>
                        {SEGMENTS.map((s) => (
                          <span key={s.key} className="flex items-center gap-1 text-muted-foreground">
                            <span className="size-2 rounded-sm" style={{ background: s.color }} />
                            {d[s.key].toLocaleString()}
                          </span>
                        ))}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* axis labels */}
      <div className="relative mt-2 mr-2 ml-[7.5rem] h-4 text-xs text-muted-foreground tabular-nums sm:ml-[9rem]">
        {ticks.map((t) => (
          <span key={t} className="absolute -translate-x-1/2" style={{ left: `${(t / end) * 100}%` }}>
            {t.toLocaleString()}
          </span>
        ))}
      </div>

      {/* legend */}
      <div className="mt-4 flex justify-center gap-4 text-xs">
        {[SEGMENTS[1], SEGMENTS[2], SEGMENTS[0]].map((s) => (
          <span key={s.key} className="flex items-center gap-1.5" style={{ color: s.color }}>
            <span className="size-3 rounded-sm" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}
