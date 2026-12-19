"use client";
import Link from "next/link";
import { useMemo } from "react";
import { Sparkles } from "lucide-react";
import { HelpPopover } from "@/components/ui/help-popover";
import { MODEL_CONFIG, predict, RISK_LABEL, type Prediction, type RiskClass } from "@/lib/stockModel";
import { useStockModel } from "@/lib/useStockModel";
import type { Movement, Part } from "@/lib/types";
import { cn, fmtDate } from "@/lib/utils";

const RISK_CLASS: Record<RiskClass, string> = {
  out: "bg-red-100 text-red-800 ring-red-200",
  high: "bg-orange-100 text-orange-800 ring-orange-200",
  medium: "bg-amber-100 text-amber-800 ring-amber-200",
  low: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  unknown: "bg-slate-100 text-slate-400 ring-slate-200",
};

/** The small mark that says a value comes from the prediction model. */
export function AiMark({ className }: { className?: string }) {
  return (
    <span
      title="From the prediction model"
      className={cn("inline-flex items-center gap-0.5 rounded-md bg-violet-100 px-1 py-px text-[10px] font-semibold text-violet-700 ring-1 ring-violet-200 ring-inset dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-500/30", className)}
    >
      <Sparkles className="size-2.5" />
      AI
    </span>
  );
}

export function RiskBadge({ pred, showPct }: { pred: Prediction; showPct?: boolean }) {
  return (
    <span className={cn("chip whitespace-nowrap", RISK_CLASS[pred.risk])}>
      {RISK_LABEL[pred.risk]}
      {showPct && Number.isFinite(pred.pOut) && pred.risk !== "out" ? ` · ${Math.round(pred.pOut * 100)}%` : ""}
    </span>
  );
}

/** What the model is and how to read it, for every place its numbers appear. */
export function ModelHelp({ label = "How does the prediction model work?" }: { label?: string }) {
  return (
    <HelpPopover label={label}>
      <p>
        These numbers come from a <strong>self-learning model</strong>. It learns a little from every take, return, delivery and spoiled
        item the moment it is logged, so it keeps up without being retrained.
      </p>
      <p>
        <strong>Run-out risk</strong> is the chance this part runs out before a new order could arrive: High from {MODEL_CONFIG.highP * 100}%,
        Medium from {MODEL_CONFIG.mediumP * 100}%, otherwise Low.
      </p>
      <p>
        <strong>Stock-out date</strong> is when today&apos;s stock is used up at the learned rate. <strong>Reorder point</strong> is the stock
        that covers the lead time {MODEL_CONFIG.serviceLevel * 100}% of the time.
      </p>
      <p>Parts with little history lean on how the whole store is used, so treat those as a rough guide.</p>
      <p>
        <Link href="/model" className="text-brand-600 underline">
          See the model
        </Link>
      </p>
    </HelpPopover>
  );
}

/** Predictions for every part, recomputed whenever the model learns something. */
export function usePredictions(parts: Pick<Part, "id" | "qty_on_hand" | "qty_unknown" | "lead_time_days">[], leadBy?: Map<number, number>) {
  const { model, tick, nParts, status } = useStockModel();
  const ready = status !== "starting" && !(status === "replaying" && model.learned === 0);
  const map = useMemo(() => {
    const out = new Map<number, Prediction>();
    if (!ready) return out;
    const now = Date.now();
    for (const p of parts) {
      out.set(p.id, predict(model, { ...p, lead_time_days: leadBy?.get(p.id) ?? p.lead_time_days }, { now, nParts }));
    }
    return out;
    // tick changes whenever the model learns
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parts, leadBy, tick, ready, nParts]);
  return { predictions: map, ready };
}

/** The AI block in a part's "Usage and prediction" section: risk, stock-out date, reorder point and a forecast chart. */
export function PartPrediction({ part, leadDays, moves }: { part: Part; leadDays: number | null; moves: Movement[] }) {
  const parts = useMemo(() => [part], [part]);
  const lead = useMemo(() => (leadDays != null ? new Map([[part.id, leadDays]]) : undefined), [part.id, leadDays]);
  const { predictions, ready } = usePredictions(parts, lead);
  const { model } = useStockModel();
  const pred = predictions.get(part.id);

  return (
    <div className="mt-4 rounded-xl border border-violet-200 bg-violet-50/40 p-3 dark:border-violet-500/25 dark:bg-violet-500/5">
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <Sparkles className="size-4 text-violet-600 dark:text-violet-300" />
        <h3 className="text-sm font-semibold">AI prediction</h3>
        <ModelHelp />
      </div>
      <p className="mb-3 text-xs text-muted-foreground">
        From the prediction model, which has learned from {model.learned.toLocaleString()} stock movements
        {pred ? (pred.confidence === "none" ? ". No history for this part yet, so this follows the store average." : pred.confidence === "low" ? `. Only ${pred.events} use${pred.events === 1 ? "" : "s"} of this part so far, so treat it as a rough guide.` : ".") : "."}
      </p>
      {!ready || !pred ? (
        <p className="text-xs text-muted-foreground">The model is getting ready…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Tile label="Run-out risk">
              <RiskBadge pred={pred} showPct />
            </Tile>
            <Tile label="Stock-out date" sub={pred.daysLeft != null ? `in ${Math.round(pred.daysLeft)} days` : undefined}>
              {pred.risk === "out" ? "Now" : pred.stockOutDate ? fmtDate(pred.stockOutDate) : part.qty_unknown ? "—" : "Not in sight"}
            </Tile>
            <Tile label="Reorder point" sub={part.unit}>
              {pred.reorderPoint}
            </Tile>
            <Tile label="Used per week" sub={`likely ${fmtNum(pred.weeklyLow)} to ${fmtNum(pred.weeklyHigh)}`}>
              {fmtNum(pred.weekly)}
            </Tile>
          </div>
          <ForecastChart moves={moves} pred={pred} unit={part.unit} />
        </>
      )}
    </div>
  );
}

const fmtNum = (n: number) => (n >= 10 ? Math.round(n).toString() : n >= 1 ? n.toFixed(1) : n.toFixed(2));

function Tile({ label, sub, children }: { label: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg bg-background/80 px-3 py-2 text-center">
      <div className="text-lg font-semibold tabular-nums">{children}</div>
      {sub && <div className="truncate text-xs text-muted-foreground">{sub}</div>}
      <div className="mt-0.5 flex items-center justify-center gap-1 text-xs text-muted-foreground">
        <AiMark />
        {label}
      </div>
    </div>
  );
}

/** Units taken each week for the last 12 weeks, then the model's forecast for the next 8 weeks with its likely range. */
export function ForecastChart({ moves, pred, unit }: { moves: Movement[]; pred: Prediction; unit: string }) {
  const past = 12;
  const ahead = 8;
  const now = Date.now();
  const buckets = new Array(past).fill(0) as number[];
  for (const m of moves) {
    if (m.type !== "take") continue;
    const age = Math.floor((now - new Date(m.created_at).getTime()) / (7 * 86400000));
    if (age >= 0 && age < past) buckets[past - 1 - age] += Math.abs(m.qty);
  }
  const W = 10;
  const H = 46;
  const total = (past + ahead) * W;
  const max = Math.max(1, ...buckets, pred.weeklyHigh, pred.weekly * 1.3);
  const y = (v: number) => H - (v / max) * (H - 4);
  const x0 = past * W;
  const outWeek = pred.daysLeft != null ? pred.daysLeft / 7 : null;

  return (
    <div className="mt-3">
      <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
        <span>Taken per week ({unit})</span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-0 w-4 border-t-2 border-dashed border-violet-500" /> forecast
        </span>
      </div>
      <svg viewBox={`0 0 ${total} ${H + 2}`} preserveAspectRatio="none" className="h-20 w-full" role="img" aria-label={`Weekly usage for 12 weeks and forecast of about ${fmtNum(pred.weekly)} ${unit} a week`}>
        <rect x={x0} y={0} width={ahead * W} height={H} className="fill-violet-500/5" />
        {buckets.map((b, i) => {
          const h = H - y(b);
          return <rect key={i} x={i * W + 1} y={y(b)} width={W - 2} height={Math.max(h, b > 0 ? 1.5 : 0)} rx={1} className="fill-brand-500" />;
        })}
        {/* likely range */}
        <rect x={x0} y={y(pred.weeklyHigh)} width={ahead * W} height={Math.max(0.5, y(pred.weeklyLow) - y(pred.weeklyHigh))} className="fill-violet-500/15" />
        <line x1={x0} x2={total} y1={y(pred.weekly)} y2={y(pred.weekly)} strokeWidth={1.5} strokeDasharray="3 2" className="stroke-violet-500" vectorEffect="non-scaling-stroke" />
        <line x1={x0} x2={x0} y1={0} y2={H} strokeWidth={1} className="stroke-slate-400" strokeDasharray="1 2" vectorEffect="non-scaling-stroke" />
        {outWeek != null && outWeek <= ahead && (
          <line x1={x0 + outWeek * W} x2={x0 + outWeek * W} y1={0} y2={H} strokeWidth={1.5} className="stroke-red-500" vectorEffect="non-scaling-stroke" />
        )}
        <line x1={0} x2={total} y1={H} y2={H} strokeWidth={1} className="stroke-slate-300" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="relative mt-0.5 h-4 text-[10px] text-muted-foreground">
        <span className="absolute left-0">12 weeks ago</span>
        <span className="absolute -translate-x-1/2" style={{ left: `${(x0 / total) * 100}%` }}>
          Today
        </span>
        <span className="absolute right-0">+8 weeks</span>
      </div>
      {outWeek != null && outWeek <= ahead && <p className="mt-1 text-xs text-red-600">Red line: stock expected to run out around {fmtDate(pred.stockOutDate)}.</p>}
    </div>
  );
}
