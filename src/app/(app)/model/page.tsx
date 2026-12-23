"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { HelpPopover } from "@/components/ui/help-popover";
import { SheenRing } from "@/components/ui/sheen-ring";
import { evaluate, MODEL_CONFIG, predict, RISK_LABEL, type EvalResult, type ModelMovement, type Prediction, type RiskClass, type Scores } from "@/lib/stockModel";
import { replayTraining, useStockModel, type ModelStatus } from "@/lib/useStockModel";
import { supabaseBrowser } from "@/lib/supabase/client";
import { cn, timeAgo } from "@/lib/utils";

type PartRow = { part_id: number; code: string; description: string | null; qty_on_hand: number; stock_status: string; lead_time_days: number };

const RISK_TINT: Record<RiskClass, string> = { out: "#dc2626", high: "#f97316", medium: "#f59e0b", low: "#10b981", unknown: "#cbd5e1" };

const STATUS_TEXT: Record<ModelStatus, string> = {
  starting: "Starting",
  idle: "Idle",
  learning: "Learning",
  replaying: "Training",
};

export default function ModelPage() {
  const s = useStockModel();
  const { model, status } = s;
  const [parts, setParts] = useState<PartRow[]>([]);
  const [evalRes, setEvalRes] = useState<EvalResult | null>(null);

  useEffect(() => {
    (async () => {
      const sb = supabaseBrowser();
      const out: PartRow[] = [];
      for (let from = 0; from < 6000; from += 1000) {
        const { data } = await sb.from("part_risk").select("part_id, code, description, qty_on_hand, stock_status, lead_time_days").range(from, from + 999);
        if (!data) break;
        out.push(...(data as PartRow[]));
        if (data.length < 1000) break;
      }
      setParts(out);
    })();
  }, []);

  // Performance: replay history week by week, predicting each next 30 days before the model has seen them.
  // Re-scored after a full replay, not on every live update.
  const notReady = status === "replaying" || status === "starting";
  const replayKey = s.lastSync === "replay" ? model.trainedAt : null;
  useEffect(() => {
    if (notReady || !parts.length) return;
    let gone = false;
    (async () => {
      const sb = supabaseBrowser();
      const rows: ModelMovement[] = [];
      for (let from = 0; from < 200000; from += 1000) {
        const { data } = await sb.from("stock_movements").select("id, part_id, type, qty, balance_after, reason, created_at").order("id").range(from, from + 999);
        if (!data) break;
        rows.push(...(data as ModelMovement[]));
        if (data.length < 1000) break;
      }
      const lead = new Map(parts.map((p) => [p.part_id, p.lead_time_days]));
      const res = evaluate(rows, { nParts: parts.length || 1500, leadDays: (id) => lead.get(id) ?? MODEL_CONFIG.defaultLeadDays, warmupDays: 14 });
      if (!gone) setEvalRes(res);
    })();
    return () => {
      gone = true;
    };
  }, [parts, notReady, replayKey]);

  const preds = useMemo(() => {
    const now = Date.now();
    return parts.map((p) => ({
      row: p,
      pred: predict(model, { id: p.part_id, qty_on_hand: p.qty_on_hand, qty_unknown: p.stock_status === "unknown", lead_time_days: p.lead_time_days }, { now, nParts: s.nParts }),
    }));
    // s.tick changes whenever the model learns
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parts, s.tick]);

  const dist = useMemo(() => {
    const c: Record<RiskClass, number> = { out: 0, high: 0, medium: 0, low: 0, unknown: 0 };
    for (const p of preds) c[p.pred.risk]++;
    return c;
  }, [preds]);

  const top = useMemo(
    () => preds.filter((p) => p.pred.risk === "high" || p.pred.risk === "medium").sort((a, b) => b.pred.pOut - a.pred.pOut).slice(0, 8),
    [preds],
  );
  const codeOf = useMemo(() => new Map(parts.map((p) => [p.part_id, p.code])), [parts]);
  const withHistory = Object.values(model.parts).filter((p) => p.events > 0).length;
  const busy = status === "learning" || status === "replaying";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <h1 className="page-title">Prediction model</h1>
        <HowItWorks />
      </div>

      {/* status */}
      <div className="card grid items-center gap-4 p-4 sm:grid-cols-[180px_1fr]">
        <Core status={status} progress={s.progress} />
        <div className="min-w-0">
          <div className={cn("text-2xl font-semibold", busy ? "text-violet-600 dark:text-violet-300" : "text-foreground")}>{STATUS_TEXT[status]}</div>
          <div className="h-5 truncate text-sm text-muted-foreground">
            {status === "learning" && s.current
              ? `${verb(s.current.type)} ${Math.abs(s.current.qty)} × ${codeOf.get(s.current.part_id) ?? `part ${s.current.part_id}`}`
              : status === "replaying"
                ? `${Math.round(s.progress * 100)}%`
                : status === "idle"
                  ? "Waiting for the next stock movement"
                  : ""}
          </div>
          {s.error && <div className="text-sm text-red-600">Could not reach the database: {s.error}</div>}
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Movements" value={model.learned.toLocaleString()} />
            <Stat label="Parts learned" value={withHistory.toLocaleString()} />
            <Stat label="Spoiled" value={model.spoiledTotal.toLocaleString()} />
            <Stat label="Updated" value={model.trainedAt ? timeAgo(model.trainedAt) : "—"} />
          </div>
          <button onClick={() => replayTraining({ animate: true })} disabled={busy || status === "starting"} className="btn-secondary mt-3">
            <RotateCcw className="size-4" /> Retrain
          </button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Model performance" help={<PerformanceHelp />} className="lg:col-span-2">
          {!evalRes ? (
            <p className="text-sm text-muted-foreground">Scoring…</p>
          ) : evalRes.forecasts === 0 ? (
            <p className="text-sm text-muted-foreground">Needs about two months of movements.</p>
          ) : (
            <MetricsTable
              rows={[
                { label: "Will run out", scores: evalRes.stockout?.model ?? null },
                { label: `Used in ${evalRes.horizonDays} days`, scores: evalRes.usage.model },
              ]}
              mae={evalRes.maeModel}
              maeRule={evalRes.maeRule}
            />
          )}
        </Panel>

        <Panel
          title="Parts at risk"
          help={
            <p>
              How many parts the model puts at each run-out risk today. High: {MODEL_CONFIG.highP * 100}% or more chance of running out before a new order
              could arrive. Medium: {MODEL_CONFIG.mediumP * 100}% or more.
            </p>
          }
        >
          {parts.length === 0 ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : (
            <div className="flex justify-center">
              <SheenRing caption="parts" size={168} segments={(["out", "high", "medium", "low", "unknown"] as RiskClass[]).map((r) => ({ label: RISK_LABEL[r], value: dist[r], tint: RISK_TINT[r] }))} />
            </div>
          )}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Recent updates" help={<p>Each stock movement the model learned from, with the units a week it expected for that part before and after.</p>}>
          <ul className="max-h-72 space-y-1 overflow-y-auto pr-1 text-xs">
            {model.log.length === 0 && <li className="text-muted-foreground">Nothing yet.</li>}
            {model.log.slice(0, 25).map((e, i) => (
              <li key={`${e.id}-${i}`} className={cn("flex items-center gap-2 rounded-md px-2 py-1", i === 0 && status === "learning" ? "bg-violet-100 dark:bg-violet-500/15" : "bg-muted")}>
                <span className={cn("size-1.5 shrink-0 rounded-full", e.spoiled ? "bg-red-500" : e.type === "take" ? "bg-orange-400" : e.type === "return" ? "bg-sky-400" : "bg-emerald-500")} />
                <Link href={`/parts/${e.part_id}`} className="min-w-0 flex-1 truncate hover:underline">
                  {e.spoiled ? "Spoiled" : verb(e.type)} {Math.abs(e.qty)} × {codeOf.get(e.part_id) ?? e.part_id}
                </Link>
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {e.weeklyBefore.toFixed(2)} → {e.weeklyAfter.toFixed(2)}/wk
                </span>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Most likely to run out" help={<p>The parts with the highest chance of running out before a new order could arrive.</p>} className="lg:col-span-2">
          {top.length === 0 ? (
            <p className="text-sm text-muted-foreground">No part is at Medium or High risk.</p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {top.map(({ row, pred }) => (
                <TopPart key={row.part_id} row={row} pred={pred} />
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}

const pct = (x: number) => (Number.isFinite(x) ? `${Math.round(x * 100)}%` : "—");
const verb = (t: string) => (t === "take" ? "Took" : t === "return" ? "Returned" : t === "receive" ? "Received" : t === "count_adjust" ? "Counted" : "Imported");

/** The four steps the model takes for every movement, kept behind a help icon. */
function HowItWorks() {
  return (
    <HelpPopover label="How the model works">
      <p className="font-semibold">How it works</p>
      <ol className="list-decimal space-y-1 pl-4">
        <li>A movement comes in: a take, return, delivery, spoiled item or stock count.</li>
        <li>Older use fades a little (half-life {MODEL_CONFIG.halfLifeDays} days), so it follows change.</li>
        <li>The part&apos;s counts are updated: how often it is used, and how many each time.</li>
        <li>It predicts the run-out risk, stock-out date and reorder point.</li>
      </ol>
      <p>Parts with little history borrow from the store average. It never needs a full retrain.</p>
    </HelpPopover>
  );
}

const METRIC_HELP: Record<string, string> = {
  Accuracy: "Share of all predictions that were right.",
  Precision: "When the model said yes, how often it was right.",
  Recall: "Of the real yes cases, how many the model caught.",
  F1: "One score that balances precision and recall.",
  AUC: "How well it ranks yes cases above no cases. 0.5 is guessing, 1 is perfect.",
};

function MetricsTable({ rows, mae, maeRule }: { rows: { label: string; scores: Scores | null }[]; mae: number; maeRule: number }) {
  const cols = ["Accuracy", "Precision", "Recall", "F1", "AUC"] as const;
  const val = (s: Scores, c: (typeof cols)[number]) =>
    c === "Accuracy" ? pct(s.accuracy) : c === "Precision" ? pct(s.precision) : c === "Recall" ? pct(s.recall) : c === "F1" ? pct(s.f1) : Number.isFinite(s.auc) ? s.auc.toFixed(2) : "—";
  return (
    <div>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th className="py-1 text-left font-medium" />
            {cols.map((c) => (
              <th key={c} className="py-1 text-center font-medium">
                <span className="inline-flex items-center gap-1">
                  {c}
                  <HelpPopover label={`What is ${c}?`} iconClassName="size-3">
                    <p>{METRIC_HELP[c]}</p>
                  </HelpPopover>
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-t border-border">
              <td className="py-2 pr-2 text-left whitespace-nowrap">{r.label}</td>
              {r.scores && r.scores.positives > 0 ? (
                cols.map((c) => (
                  <td key={c} className="py-2 text-center font-semibold tabular-nums">
                    {val(r.scores!, c)}
                  </td>
                ))
              ) : (
                <td colSpan={cols.length} className="py-2 text-center text-muted-foreground">
                  Not enough data
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-sm text-muted-foreground">
        Average miss: <b className="text-foreground tabular-nums">{mae.toFixed(2)} units</b>, was {maeRule.toFixed(2)}
      </p>
    </div>
  );
}

function PerformanceHelp() {
  return (
    <>
      <p>Tested on movements the model had not seen: it steps through the history a week at a time, predicts the next 30 days, then learns that week.</p>
      <p>
        <strong>Will run out</strong>: did the part run out within its lead time (the model says yes at Medium or High risk). <strong>Used in 30 days</strong>: was the part
        taken at all in the next 30 days.
      </p>
      <p>
        <strong>Average miss</strong>: how far the forecast of units used over the next 30 days was from what was really taken, on average per part. &quot;Was&quot; is the old rule the app used before. Lower is better.
      </p>
    </>
  );
}

function Panel({ title, help, children, className }: { title: string; help: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("card p-4", className)}>
      <div className="mb-3 flex items-center gap-1.5">
        <h2 className="section-title">{title}</h2>
        <HelpPopover label={`About ${title}`}>{help}</HelpPopover>
      </div>
      {children}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-muted px-3 py-2 text-center">
      <div className="text-lg font-semibold tabular-nums">{value}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}

function TopPart({ row, pred }: { row: PartRow; pred: Prediction }) {
  return (
    <Link href={`/parts/${row.part_id}`} className="block rounded-lg border border-border p-3 transition hover:bg-muted">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs text-muted-foreground">{row.code}</span>
        <span className="text-sm font-semibold tabular-nums" style={{ color: RISK_TINT[pred.risk] }}>
          {Math.round(pred.pOut * 100)}%
        </span>
      </div>
      <div className="line-clamp-1 text-sm">{row.description ?? "(no description)"}</div>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full" style={{ width: `${pred.pOut * 100}%`, background: RISK_TINT[pred.risk] }} />
      </div>
    </Link>
  );
}

/** The animated core. It turns slowly while idle, and spins up and pulses while learning. */
function Core({ status, progress }: { status: ModelStatus; progress: number }) {
  const reduce = useReducedMotion();
  const busy = status === "learning" || status === "replaying";
  const speed = busy ? 0.25 : 1;
  const spin = (sec: number, rev = false): React.CSSProperties =>
    reduce ? {} : { transformOrigin: "120px 120px", animation: `${rev ? "model-spin-rev" : "model-spin"} ${sec * speed}s linear infinite` };
  const circ = 2 * Math.PI * 104;
  return (
    <div className={cn("relative mx-auto aspect-square w-full max-w-[180px]", busy ? "text-violet-500" : "text-brand-500")}>
      <style>{`
        @keyframes model-spin { to { transform: rotate(360deg) } }
        @keyframes model-spin-rev { to { transform: rotate(-360deg) } }
        @keyframes model-ping { 0% { r: 46px; opacity: .6 } 100% { r: 118px; opacity: 0 } }
        @keyframes model-breathe { 0%,100% { opacity: .55 } 50% { opacity: 1 } }
      `}</style>
      <svg viewBox="0 0 240 240" className="size-full" aria-hidden>
        <defs>
          <radialGradient id="model-orb">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.9" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
          </radialGradient>
        </defs>
        <g style={spin(60)} opacity={0.5}>
          {Array.from({ length: 60 }, (_, i) => (
            <line key={i} x1="120" y1="6" x2="120" y2={i % 5 === 0 ? 16 : 11} stroke="currentColor" strokeWidth={i % 5 === 0 ? 1.5 : 0.7} transform={`rotate(${i * 6} 120 120)`} />
          ))}
        </g>
        <circle cx="120" cy="120" r="104" fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth="3" />
        <circle
          cx="120"
          cy="120"
          r="104"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={status === "replaying" ? `${circ * progress} ${circ}` : `${circ * 0.18} ${circ}`}
          transform="rotate(-90 120 120)"
          style={status === "replaying" ? undefined : spin(8)}
        />
        <g style={spin(24, true)}>
          <circle cx="120" cy="120" r="86" fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.2" strokeDasharray="40 14 6 14" />
        </g>
        <g style={spin(14)}>
          <circle cx="120" cy="120" r="70" fill="none" stroke="currentColor" strokeOpacity="0.7" strokeWidth="2" strokeDasharray="70 40" />
        </g>
        {busy && !reduce && (
          <>
            <circle cx="120" cy="120" r="46" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ animation: "model-ping 1.2s ease-out infinite" }} />
            <circle cx="120" cy="120" r="46" fill="none" stroke="currentColor" strokeWidth="1" style={{ animation: "model-ping 1.2s ease-out .6s infinite" }} />
          </>
        )}
        <circle cx="120" cy="120" r="48" fill="url(#model-orb)" style={reduce ? undefined : { animation: `model-breathe ${busy ? 0.8 : 3.2}s ease-in-out infinite` }} />
      </svg>
      {status === "replaying" && <div className="absolute inset-0 grid place-items-center text-sm font-semibold text-foreground">{Math.round(progress * 100)}%</div>}
    </div>
  );
}
