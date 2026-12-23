"use client";
import { useState } from "react";
import { fmtDay, fmtRM } from "@/lib/orders";
import { KIND_LABEL, type PriceEntry } from "@/lib/prices";

/** Fixed colour order, safe for colour-blind readers next to each other. A fifth supplier and on share the grey. */
const COLOR = ["var(--price-1)", "var(--price-2)", "var(--price-3)", "var(--price-4)"];
const OTHER = "var(--slate-9)";

/** A round step that gives about four gridlines. */
function step(range: number) {
  const raw = range / 4 || 1;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw)!;
}
const time = (d: string) => new Date(`${d}T00:00:00`).getTime();

/** Price each over time, one line per supplier. Filled dots are prices paid, open dots are quotes and list prices. */
export function PriceChart({ entries, supplierName }: { entries: PriceEntry[]; supplierName: (id: number | null) => string }) {
  const [over, setOver] = useState<string | null>(null);
  const rows = [...entries].reverse();
  const ids = [...new Set(rows.map((e) => e.supplierId))];
  const color = (id: number | null) => COLOR[ids.indexOf(id)] ?? OTHER;

  const W = 720;
  const H = 220;
  const pad = { l: 64, r: 20, t: 12, b: 26 };
  const lo = Math.min(...rows.map((e) => e.unit));
  const hi = Math.max(...rows.map((e) => e.unit));
  const s = step(hi - lo || hi * 0.2);
  const y0 = Math.max(0, Math.floor((lo - s / 2) / s) * s);
  const y1 = Math.ceil((hi + s / 2) / s) * s;
  const t0 = time(rows[0].date);
  const t1 = time(rows[rows.length - 1].date);
  const x = (d: string) => (t1 === t0 ? (pad.l + W - pad.r) / 2 : pad.l + 8 + ((time(d) - t0) / (t1 - t0)) * (W - pad.l - pad.r - 16));
  const y = (v: number) => pad.t + (1 - (v - y0) / (y1 - y0)) * (H - pad.t - pad.b);
  const ticks = Array.from({ length: Math.round((y1 - y0) / s) + 1 }, (_, i) => y0 + i * s);
  const hit = rows.find((e) => e.key === over);

  return (
    <figure className="max-w-3xl [--price-1:#257de0] [--price-2:#f47230] [--price-3:#00b894] [--price-4:#f2a600] dark:[--price-1:#338ced] dark:[--price-2:#e76624] dark:[--price-3:#00a888] dark:[--price-4:#d28e05]">
      <figcaption className="mb-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="text-sm font-medium text-foreground">Price each (RM)</span>
        {ids.map((id) => (
          <span key={id ?? "none"} className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-3.5 rounded-full" style={{ background: color(id) }} />
            {supplierName(id)}
          </span>
        ))}
      </figcaption>
      <div className="relative overflow-x-auto">
        <div className="relative min-w-[520px]">
          <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-label={`Price each from ${fmtDay(rows[0].date)} to ${fmtDay(rows[rows.length - 1].date)}. The table below has every value.`}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="stroke-border" strokeWidth={1} />
                <text x={pad.l - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px] tabular-nums">
                  {t.toLocaleString("en-MY", { maximumFractionDigits: 2 })}
                </text>
              </g>
            ))}
            <text x={x(rows[0].date)} y={H - 6} textAnchor={t0 === t1 ? "middle" : "start"} className="fill-muted-foreground text-[11px]">
              {fmtDay(rows[0].date)}
            </text>
            {t0 !== t1 && (
              <text x={x(rows[rows.length - 1].date)} y={H - 6} textAnchor="end" className="fill-muted-foreground text-[11px]">
                {fmtDay(rows[rows.length - 1].date)}
              </text>
            )}
            {ids.map((id) => (
              <polyline key={id ?? "none"} points={rows.filter((e) => e.supplierId === id).map((e) => `${x(e.date)},${y(e.unit)}`).join(" ")} fill="none" stroke={color(id)} strokeWidth={2} strokeLinejoin="round" />
            ))}
            {rows.map((e) => (
              <g key={e.key} tabIndex={0} className="outline-none" onMouseEnter={() => setOver(e.key)} onMouseLeave={() => setOver(null)} onFocus={() => setOver(e.key)} onBlur={() => setOver(null)}>
                <title>{`${supplierName(e.supplierId)}, ${fmtDay(e.date)}: ${fmtRM(e.unit)}`}</title>
                <circle cx={x(e.date)} cy={y(e.unit)} r={14} fill="transparent" />
                <circle cx={x(e.date)} cy={y(e.unit)} r={over === e.key ? 6 : 4.5} fill={e.kind === "paid" ? color(e.supplierId) : "var(--card)"} stroke={e.kind === "paid" ? "var(--card)" : color(e.supplierId)} strokeWidth={2} />
              </g>
            ))}
          </svg>
          {hit && (
            <div
              className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs whitespace-nowrap shadow-card-lg"
              style={{ left: `${Math.min(86, Math.max(14, (x(hit.date) / W) * 100))}%`, ...(y(hit.unit) > H / 2 ? { bottom: `${100 - ((y(hit.unit) - 12) / H) * 100}%` } : { top: `${((y(hit.unit) + 12) / H) * 100}%` }) }}
            >
              <div className="text-sm font-semibold tabular-nums">{fmtRM(hit.unit)}</div>
              <div className="text-muted-foreground">
                {supplierName(hit.supplierId)}, {KIND_LABEL[hit.kind].toLowerCase()}
              </div>
              <div className="text-muted-foreground">
                {fmtDay(hit.date)}, {hit.qty} bought or quoted
              </div>
            </div>
          )}
        </div>
      </div>
    </figure>
  );
}
