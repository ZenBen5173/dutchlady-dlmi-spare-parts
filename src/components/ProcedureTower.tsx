"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  BadgeCheck,
  ChevronDown,
  ClipboardCheck,
  PackageMinus,
  Pencil,
  ShoppingCart,
  Siren,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { cn, fmtDate } from "@/lib/utils";

export interface Procedure {
  id: number;
  doc_no: string;
  title: string;
  version: string;
  status: string;
  approved_on: string | null;
  approved_by: string | null;
  purpose: string | null;
  steps: string[];
  updated_at: string;
}

const EASE = [0.22, 1, 0.36, 1] as const;

/** Pick an object for the platform from the procedure's title. */
function iconFor(title: string, i: number): LucideIcon {
  const t = title.toLowerCase();
  if (/(urgent|breakdown|emergency)/.test(t)) return Siren;
  if (/(count|audit|check)/.test(t)) return ClipboardCheck;
  if (/(reorder|order|buy|purchase)/.test(t)) return ShoppingCart;
  if (/(receiv|deliver|incoming)/.test(t)) return Truck;
  if (/(tak|issue|withdraw)/.test(t)) return PackageMinus;
  return [PackageMinus, Truck, ShoppingCart, ClipboardCheck, Siren][i % 5];
}

/**
 * The procedures as an isometric tower: one floating platform per procedure, a big 3D number, the object it is about
 * hovering on top, and its steps in a callout beside it. Dashed paths flow from one level down to the next.
 */
export function ProcedureTower({
  rows,
  admin,
  onEdit,
  onApprove,
}: {
  rows: Procedure[];
  admin: boolean;
  onEdit: (p: Procedure) => void;
  onApprove: (p: Procedure) => void;
}) {
  const reduce = !!useReducedMotion();
  const wrap = useRef<HTMLDivElement>(null);
  const slabs = useRef<(HTMLDivElement | null)[]>([]);
  const [path, setPath] = useState<{ d: string; w: number; h: number } | null>(null);

  // join the platform centres with one smooth path, re-measured whenever the layout changes size
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = () => {
      const box = el.getBoundingClientRect();
      const pts = slabs.current
        .slice(0, rows.length)
        .filter((s): s is HTMLDivElement => !!s)
        .map((s) => {
          const r = s.getBoundingClientRect();
          return { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height * 0.42 };
        });
      if (pts.length < 2) return setPath(null);
      let d = `M${pts[0].x} ${pts[0].y}`;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const my = (a.y + b.y) / 2;
        d += ` C${a.x} ${my} ${b.x} ${my} ${b.x} ${b.y}`;
      }
      setPath({ d, w: box.width, h: box.height });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [rows.length]);

  return (
    <div ref={wrap} className="relative mx-auto max-w-5xl pt-4 pb-10">
      {/* soft background glow */}
      <div className="pointer-events-none absolute top-10 left-1/4 size-80 rounded-full bg-brand-100/60 blur-3xl" />
      <div className="pointer-events-none absolute right-1/4 bottom-20 size-72 rounded-full bg-amber-100/60 blur-3xl" />

      {path && (
        <svg className="pointer-events-none absolute inset-0 z-0 hidden md:block" width={path.w} height={path.h} aria-hidden>
          <motion.path
            d={path.d}
            fill="none"
            stroke="var(--color-brand-200)"
            strokeWidth={10}
            strokeLinecap="round"
            initial={reduce ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.6, ease: "easeInOut", delay: 0.3 }}
            opacity={0.45}
          />
          <path
            d={path.d}
            fill="none"
            stroke="var(--color-brand-500)"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeDasharray="2 12"
            className={reduce ? undefined : "animate-[tower-flow_1.2s_linear_infinite]"}
          />
          {!reduce && (
            <circle r="6" className="fill-amber-400" style={{ offsetPath: `path("${path.d}")`, animation: "tower-travel 6s ease-in-out infinite" }}>
              <animate attributeName="r" values="5;7;5" dur="1.2s" repeatCount="indefinite" />
            </circle>
          )}
        </svg>
      )}

      <div className="relative z-10 space-y-6 md:-space-y-6">
        {rows.map((p, i) => (
          <Level
            key={p.id}
            p={p}
            i={i}
            flip={i % 2 === 1}
            reduce={reduce}
            admin={admin}
            onEdit={onEdit}
            onApprove={onApprove}
            slabRef={(el) => {
              slabs.current[i] = el;
            }}
          />
        ))}
      </div>
    </div>
  );
}

function Level({
  p,
  i,
  flip,
  reduce,
  admin,
  onEdit,
  onApprove,
  slabRef,
}: {
  p: Procedure;
  i: number;
  flip: boolean;
  reduce: boolean;
  admin: boolean;
  onEdit: (p: Procedure) => void;
  onApprove: (p: Procedure) => void;
  slabRef: (el: HTMLDivElement | null) => void;
}) {
  const Icon = iconFor(p.title, i);
  const approved = p.status === "approved";
  const [open, setOpen] = useState(false);
  const view = { once: true, margin: "-80px" } as const;

  return (
    <section className={cn("grid items-center gap-4 md:grid-cols-2 md:gap-10", flip && "md:[&>*:first-child]:order-2")}>
      {/* platform */}
      <motion.div
        initial={reduce ? false : { opacity: 0, y: 50, scale: 0.92 }}
        whileInView={{ opacity: 1, y: 0, scale: 1 }}
        viewport={view}
        transition={{ duration: 0.7, ease: EASE }}
        className={cn("relative mx-auto w-full max-w-[320px]", flip ? "md:mr-auto md:ml-6" : "md:mr-6 md:ml-auto")}
      >
        <motion.div ref={slabRef} onClick={() => setOpen((o) => !o)} whileHover={reduce ? undefined : { y: -6 }} transition={{ type: "spring", stiffness: 300, damping: 20 }} className="group relative cursor-pointer">
          <Slab approved={approved} label={p.doc_no} index={i} />

          {/* object floating above the platform */}
          <motion.div
            className="absolute top-[14%] left-1/2 -translate-x-1/2"
            animate={reduce ? undefined : { y: [0, -8, 0] }}
            transition={{ duration: 3 + i * 0.3, repeat: Infinity, ease: "easeInOut" }}
          >
            <div className="grid size-16 place-items-center rounded-2xl bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-[0_14px_24px_-8px] shadow-brand-700/50 ring-4 ring-white transition-transform duration-300 group-hover:rotate-[-6deg] group-hover:scale-110">
              <Icon className="size-8" strokeWidth={1.8} />
            </div>
          </motion.div>
          {/* its shadow on the platform */}
          <motion.div
            className="absolute top-[45%] left-1/2 h-3 w-14 -translate-x-1/2 rounded-[50%] bg-slate-900/15 blur-[3px]"
            animate={reduce ? undefined : { scaleX: [1, 0.8, 1], opacity: [0.9, 0.6, 0.9] }}
            transition={{ duration: 3 + i * 0.3, repeat: Infinity, ease: "easeInOut" }}
          />
        </motion.div>

        {/* big 3D number */}
        <motion.span
          initial={reduce ? false : { opacity: 0, x: flip ? 30 : -30 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={view}
          transition={{ duration: 0.6, ease: EASE, delay: 0.15 }}
          className={cn(
            "pointer-events-none absolute top-[2%] font-black text-7xl leading-none text-amber-400 select-none md:text-8xl",
            flip ? "-right-2 md:-right-10" : "-left-2 md:-left-10",
          )}
          style={{
            textShadow:
              "1px 1px 0 #e39a0b,2px 2px 0 #e39a0b,3px 3px 0 #d48806,4px 4px 0 #d48806,5px 5px 0 #c47f05,6px 6px 0 #c47f05,10px 16px 18px rgba(15,23,42,.18)",
          }}
        >
          {i + 1}
        </motion.span>
      </motion.div>

      {/* callout */}
      <motion.div
        initial={reduce ? false : { opacity: 0, x: flip ? -40 : 40 }}
        whileInView={{ opacity: 1, x: 0 }}
        viewport={view}
        transition={{ duration: 0.65, ease: EASE, delay: 0.1 }}
        whileHover={reduce ? undefined : { y: -3 }}
        className={cn(
          "max-w-md rounded-2xl border border-border bg-white/85 p-5 shadow-[0_10px_30px_-12px_rgba(15,23,42,0.18)] backdrop-blur-md transition-shadow hover:shadow-[0_18px_40px_-14px_rgba(15,23,42,0.25)]",
          flip ? "md:ml-auto md:text-right" : "",
        )}
      >
        <div className={cn("mb-1 flex items-center gap-2", flip && "md:justify-end")}>
          <span className="font-mono text-[11px] tracking-wider text-muted-foreground uppercase">
            {p.doc_no} · v{p.version}
          </span>
          <span
            className={cn(
              "chip",
              approved ? "bg-emerald-100 text-emerald-800 ring-emerald-200" : "bg-amber-100 text-amber-800 ring-amber-200",
            )}
          >
            {approved ? `Approved ${fmtDate(p.approved_on)}` : "Draft"}
          </span>
        </div>
        <h2 className="text-lg font-bold tracking-wide text-amber-600 uppercase">{p.title}</h2>

        <button
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className={cn(
            "mt-3 inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700 ring-1 ring-amber-200 transition-colors hover:bg-amber-100",
          )}
        >
          {p.steps.length} steps
          <ChevronDown className={cn("size-3.5 transition-transform duration-300", open && "rotate-180")} />
        </button>

        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              key="details"
              initial={reduce ? false : { height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
              transition={{ duration: 0.35, ease: EASE }}
              className="overflow-hidden"
            >
              {p.purpose && <p className="mt-3 text-sm text-muted-foreground">{p.purpose}</p>}
              <ul className="mt-3 space-y-1.5">
                {p.steps.map((s, k) => (
                  <motion.li
                    key={k}
                    initial={reduce ? false : { opacity: 0, x: flip ? 10 : -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.3, ease: EASE, delay: 0.08 + k * 0.05 }}
                    className={cn("flex items-start gap-2.5 text-sm", flip && "md:flex-row-reverse md:text-right")}
                  >
                    <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-amber-400 text-[10px] font-bold text-white shadow-sm">
                      {k + 1}
                    </span>
                    <span>{s}</span>
                  </motion.li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-muted-foreground">
                {approved ? `Approved by ${p.approved_by} on ${fmtDate(p.approved_on)}` : "Not yet approved"} · changed{" "}
                {fmtDate(p.updated_at)}
              </p>
              {admin && (
                <div className={cn("mt-3 flex gap-2", flip && "md:justify-end")}>
                  <button className="btn-secondary" onClick={() => onEdit(p)}>
                    <Pencil className="size-4" /> Edit
                  </button>
                  {!approved && (
                    <button className="btn-primary" onClick={() => onApprove(p)}>
                      <BadgeCheck className="size-4" /> Approve
                    </button>
                  )}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </section>
  );
}

/** An isometric slab: a white top with grey sides, a status stripe, the document number printed on the front edge and a few crates. */
function Slab({ approved, label, index }: { approved: boolean; label: string; index: number }) {
  const W = 320;
  const H = 160;
  const T = 22;
  const top = `${W / 2},0 ${W},${H / 2} ${W / 2},${H} 0,${H / 2}`;
  const left = `0,${H / 2} ${W / 2},${H} ${W / 2},${H + T} 0,${H / 2 + T}`;
  const right = `${W / 2},${H} ${W},${H / 2} ${W},${H / 2 + T} ${W / 2},${H + T}`;
  const id = `slab-${index}`;
  // a couple of crates on the far corners, different per level
  const crates = [
    [W * 0.74, H * 0.42, 22],
    [W * 0.82, H * 0.5, 15],
    [W * 0.2, H * 0.47, 18],
  ].filter((_, k) => (index + k) % 3 !== 0);

  return (
    <svg viewBox={`-2 -2 ${W + 4} ${H + T + 4}`} className="w-full drop-shadow-[0_24px_24px_rgba(15,23,42,0.12)]" aria-hidden>
      <defs>
        <linearGradient id={`${id}-top`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#f1f5f9" />
        </linearGradient>
      </defs>
      <polygon points={left} fill="#d9e0ea" />
      <polygon points={right} fill="#c3ccd9" />
      <polygon points={top} fill={`url(#${id}-top)`} stroke="#e2e8f0" />
      {/* status stripe along the front-left edge */}
      <line x1={4} y1={H / 2 + 2} x2={W / 2} y2={H - 1} stroke={approved ? "#10b981" : "#f5a524"} strokeWidth={3} strokeLinecap="round" />
      {/* the document number printed on the left face */}
      <text
        transform={`translate(${W * 0.08} ${H / 2 + T * 0.72 + W * 0.04}) skewY(26.565)`}
        className="fill-slate-500 font-mono text-[11px] font-semibold tracking-[0.2em] uppercase"
      >
        {label}
      </text>
      {crates.map(([x, y, s], k) => (
        <Crate key={k} x={x} y={y} s={s} />
      ))}
    </svg>
  );
}

/** A small isometric box. */
function Crate({ x, y, s }: { x: number; y: number; s: number }) {
  const h = s * 0.5;
  return (
    <g transform={`translate(${x - s} ${y - s})`}>
      <polygon points={`${s},0 ${2 * s},${h} ${s},${2 * h} 0,${h}`} className="fill-brand-100" />
      <polygon points={`0,${h} ${s},${2 * h} ${s},${2 * h + s} 0,${h + s}`} className="fill-brand-200" />
      <polygon points={`${s},${2 * h} ${2 * s},${h} ${2 * s},${h + s} ${s},${2 * h + s}`} className="fill-brand-500/70" />
    </g>
  );
}
