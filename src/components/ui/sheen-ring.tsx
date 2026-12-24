"use client";
import { useId, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { EASE } from "@/lib/motion";
import { cn } from "@/lib/utils";

export type Segment = { label: string; value: number; tint: string };

const GAP = 3;
/** Shortest arc drawn, so a handful of parts out of 1,500 is still visible. */
const MIN_ARC = 7;

/**
 * Donut that turns slowly and breathes. Follows SheenRing in the component library's Living Charts
 * (github.com/ZenBen5173/component-library), with three changes: it draws itself in, hovering a segment or its
 * legend row puts that figure in the centre, and ends are square because round caps overstate small segments.
 */
export function SheenRing({
  segments,
  caption,
  size = 176,
  stroke = 20,
  spin = 40,
  className,
  format = (v) => v.toLocaleString(),
  legend = true,
  picked = null,
  onPick,
}: {
  segments: Segment[];
  /** Under the total in the centre. */
  caption: string;
  size?: number;
  stroke?: number;
  /** Seconds for one full turn. */
  spin?: number;
  className?: string;
  /** How the figure in the centre is written. */
  format?: (v: number) => string;
  /** False when the page draws its own list beside the ring. */
  legend?: boolean;
  /** The segment kept in focus while nothing is hovered. */
  picked?: number | null;
  onPick?: (index: number) => void;
}) {
  const reduce = useReducedMotion();
  const maskId = `ring-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const [hovered, setActive] = useState<number | null>(null);
  const active = hovered ?? picked;

  const mid = size / 2;
  const r = (size - stroke) / 2 - 3;
  const c = 2 * Math.PI * r;
  const total = segments.reduce((n, s) => n + s.value, 0);
  const share = (v: number) => {
    const p = (v / Math.max(total, 1)) * 100;
    return p > 0 && p < 1 ? "<1%" : `${Math.round(p)}%`;
  };

  // tiny segments get MIN_ARC; the others share what is left in proportion
  const tiny = (v: number) => v > 0 && (v / Math.max(total, 1)) * c < MIN_ARC;
  const reserved = segments.filter((s) => tiny(s.value)).length * MIN_ARC;
  const large = segments.reduce((n, s) => n + (tiny(s.value) ? 0 : s.value), 0);
  let used = 0;
  const arcs = segments.map((s) => {
    const len = tiny(s.value) ? MIN_ARC : (s.value / Math.max(large, 1)) * (c - reserved);
    const start = used;
    used += len;
    return { dash: `${Math.max(len - GAP, 0)} ${c - Math.max(len - GAP, 0)}`, offset: -start };
  });

  const shown = active === null ? null : segments[active];

  return (
    <div className={cn("flex flex-wrap items-center justify-center gap-x-8 gap-y-5", className)}>
      <div className="group/ring relative shrink-0" style={{ width: size, height: size }} onPointerLeave={() => setActive(null)}>
        {/* CSS spin, so hovering pauses the ring where it stands */}
        <div
          className="absolute inset-0 [animation:spin_var(--spin)_linear_infinite] group-hover/ring:[animation-play-state:paused]"
          style={{ "--spin": `${spin}s` } as React.CSSProperties}
        >
          <svg width={size} height={size} className="-rotate-90" aria-hidden>
            <mask id={maskId} maskUnits="userSpaceOnUse" x={0} y={0} width={size} height={size}>
              <motion.circle
                cx={mid}
                cy={mid}
                r={r}
                fill="none"
                stroke="white"
                strokeWidth={stroke + 8}
                initial={reduce ? false : { pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 1.1, ease: EASE.expressive }}
              />
            </mask>
            <g mask={`url(#${maskId})`}>
              {total === 0 && <circle cx={mid} cy={mid} r={r} fill="none" stroke="var(--muted)" strokeWidth={stroke} />}
              {segments.map((s, i) =>
                s.value > 0 ? (
                  <g key={s.label} className="transition-opacity duration-200" style={{ opacity: active === null || active === i ? 1 : 0.25 }}>
                    <motion.circle
                      cx={mid}
                      cy={mid}
                      r={r}
                      fill="none"
                      stroke={s.tint}
                      strokeWidth={stroke}
                      strokeDasharray={arcs[i].dash}
                      strokeDashoffset={arcs[i].offset}
                      className="pointer-events-none"
                      animate={reduce ? undefined : { strokeWidth: [stroke - 1.5, stroke + 1.5, stroke - 1.5] }}
                      transition={{ duration: 3.4, ease: "easeInOut", repeat: Infinity, delay: i * 0.35 }}
                    />
                    {/* wider, invisible hit area */}
                    <circle
                      cx={mid}
                      cy={mid}
                      r={r}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={stroke + 8}
                      strokeDasharray={arcs[i].dash}
                      strokeDashoffset={arcs[i].offset}
                      style={{ pointerEvents: "stroke" }}
                      className={onPick && "cursor-pointer"}
                      onPointerEnter={() => setActive(i)}
                      onClick={() => onPick?.(i)}
                    />
                  </g>
                ) : null,
              )}
            </g>
          </svg>
        </div>

        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center" aria-hidden>
          <motion.div
            key={shown?.label ?? "total"}
            initial={reduce ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
          >
            <p className="font-display text-3xl font-semibold tracking-tight whitespace-nowrap tabular-nums">{format(shown?.value ?? total)}</p>
            <p className="mx-auto max-w-24 text-xs leading-tight text-muted-foreground">{shown?.label ?? caption}</p>
          </motion.div>
        </div>
      </div>

      {legend && <ul className="min-w-48 flex-1">
        {segments.map((s, i) => (
          <motion.li
            key={s.label}
            initial={reduce ? false : { opacity: 0, x: 8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.4, delay: 0.25 + i * 0.07, ease: EASE.expressive }}
            onPointerEnter={() => setActive(i)}
            onPointerLeave={() => setActive(null)}
            onClick={onPick && (() => onPick(i))}
            className={cn("flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors", active === i && "bg-muted", onPick && "cursor-pointer")}
          >
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: s.tint }} />
            <span className="flex-1 truncate text-muted-foreground">{s.label}</span>
            <span className="font-semibold tabular-nums">{s.value.toLocaleString()}</span>
            <span className="w-10 text-right text-xs text-muted-foreground tabular-nums">{share(s.value)}</span>
          </motion.li>
        ))}
      </ul>}
    </div>
  );
}
