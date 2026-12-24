"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ChevronDown } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Loading, LoadError, ReportTitle } from "@/components/reports/common";
import { all } from "@/components/reports/useSpend";
import { SampleChip } from "@/components/SampleChip";
import { StatusBadge } from "@/components/ui/status-badge";
import { useLastSeen } from "@/lib/lastSeen";
import { EASE } from "@/lib/motion";
import { orderRef } from "@/lib/orders";
import type { PartPrice } from "@/lib/prices";
import { grade, NEAR, NEED, scoreSuppliers, type EarlyFailure, type Measure, type ScoredOrder, type SupplierScore } from "@/lib/scorecard";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Supplier } from "@/lib/types";
import { cn, errMsg } from "@/lib/utils";
import { SupplierLogo } from "./SupplierLogo";

type Facts = Pick<Parameters<typeof scoreSuppliers>[0], "orders" | "prices" | "fitted" | "failures">;

async function loadFacts(): Promise<Facts> {
  const sb = supabaseBrowser();
  const [orders, prices, fits, failures] = await Promise.all([
    all<ScoredOrder>((a, b) => sb.from("purchase_orders").select("id, supplier_id, status, ordered_at, expected_on, arrived_at").not("ordered_at", "is", null).order("id").range(a, b)),
    all<PartPrice>((a, b) => sb.from("part_prices").select("id, part_id, supplier_id, unit_price, priced_on").order("id").range(a, b)),
    all<{ parts: { supplier_id: number | null } }>((a, b) =>
      sb.from("stock_movements").select("id, parts!inner(supplier_id, warranty_months)").eq("type", "take").not("parts.warranty_months", "is", null).order("id").range(a, b),
    ),
    all<EarlyFailure>((a, b) => sb.from("warranty_candidates").select("movement_id, part_id, code, description, supplier_id, days_in_service").order("movement_id").range(a, b)),
  ]);
  const fitted = new Map<number, number>();
  for (const { parts } of fits) if (parts.supplier_id != null) fitted.set(parts.supplier_id, (fitted.get(parts.supplier_id) ?? 0) + 1);
  return { orders, prices, fitted, failures };
}

const MEASURES = [
  { key: "delivery", label: "On time", unit: "orders" },
  { key: "price", label: "Good price", unit: "parts" },
  { key: "quality", label: "Lasted", unit: "fitted" },
] as const;
const COLS = "sm:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))_6.5rem_1rem]";

/** A share as a bar with the counts behind it, so 3 of 4 never looks as sure as 75 of 100. */
function Share({ m, label, unit, delay }: { m: Measure; label: string; unit: string; delay: number }) {
  const reduce = useReducedMotion();
  return (
    <span className="min-w-0">
      <span className="block text-xs text-muted-foreground sm:hidden">{label}</span>
      {m.pct === null ? (
        <span className="block text-sm text-muted-foreground" aria-label={`${label}: not enough data`}>—</span>
      ) : (
        <>
          <span className="block text-xs whitespace-nowrap tabular-nums sm:text-sm">
            {m.good.toLocaleString()} of {m.of.toLocaleString()} <span className="hidden text-muted-foreground lg:inline">{unit}</span>
          </span>
          <span className="mt-1.5 block h-1.5 max-w-36 overflow-hidden rounded-full bg-muted" aria-hidden>
            <motion.span className="block h-full origin-left rounded-full bg-primary" style={{ width: `${m.pct}%` }} initial={reduce ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.6, delay, ease: EASE.expressive }} />
          </span>
        </>
      )}
    </span>
  );
}

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
const link = "font-medium text-brand-700 hover:underline";

/** What is behind the score: the late orders, how far off the prices are, and what failed early. */
function Details({ s }: { s: SupplierScore }) {
  return (
    <div className="grid gap-5 border-t border-border bg-muted/40 px-4 py-4 text-sm sm:grid-cols-3 sm:px-5">
      <div className="min-w-0 space-y-1">
        <p className="font-medium">{s.late.length ? "Late orders" : "No late orders"}</p>
        {s.late.slice(0, 3).map((o) => (
          <p key={o.id} className="text-muted-foreground">
            <Link href={`/purchasing/orders/${o.id}`} className={link}>{orderRef(o.id)}</Link> {days(o.days)} late{o.waiting && ", still waiting"}
          </p>
        ))}
        {s.late.length > 3 && <p className="text-muted-foreground">and {s.late.length - 3} more</p>}
      </div>
      <div className="min-w-0 space-y-1">
        <p className="font-medium">Prices</p>
        <p className="text-muted-foreground">
          {s.above === null ? `${s.price.of} of ${NEED.price} parts compared` : s.above < 0.5 ? "The lowest on nearly every part" : `${s.above.toFixed(1)}% above the lowest on average`}
        </p>
      </div>
      <div className="min-w-0 space-y-1">
        <p className="font-medium">{s.failures.length ? "Failed early" : "No early failures"}</p>
        {s.failures.slice(0, 3).map((f, i) => (
          <p key={i} className="truncate text-muted-foreground">
            <Link href={`/parts/${f.part_id}`} className={link}>{f.description ?? f.code}</Link> after {days(f.days_in_service)}
          </p>
        ))}
        {s.failures.length > 3 && <Link href="/planning?tab=warranty" className={link}>See all {s.failures.length}</Link>}
      </div>
    </div>
  );
}

function ScoreRow({ s, supplier, index }: { s: SupplierScore; supplier: Supplier; index: number }) {
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const delay = Math.min(index, 8) * 0.05;
  return (
    <motion.li initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay, ease: EASE.expressive }}>
      <button aria-expanded={open} onClick={() => setOpen(!open)} className={cn("grid w-full grid-cols-3 items-center gap-x-4 gap-y-3 px-4 py-4 text-left transition-colors hover:bg-muted/50 sm:px-5", COLS)}>
        <span className="col-span-2 flex min-w-0 items-center gap-3 sm:col-span-1">
          <SupplierLogo name={supplier.name} path={supplier.logo_path} className="h-9 w-14 rounded-md text-sm" />
          <span className="line-clamp-2 min-w-0 font-medium">{supplier.name}</span>
        </span>
        <span className="flex flex-col items-end gap-1 sm:order-4 sm:flex-row sm:items-center sm:justify-end sm:gap-2.5">
          {s.score === null ? (
            <span className="text-right text-xs text-muted-foreground">Not enough data</span>
          ) : (
            <>
              <StatusBadge status={{ key: "grade", ...grade(s.score) }} />
              <span className="flex items-center gap-1.5 font-display text-2xl font-semibold tabular-nums">
                {s.score}
                <ChevronDown className={cn("size-4 text-muted-foreground transition-transform sm:hidden", open && "rotate-180")} aria-hidden />
              </span>
            </>
          )}
        </span>
        {MEASURES.map((m) => (
          <Share key={m.key} m={s[m.key]} label={m.label} unit={m.unit} delay={delay + 0.15} />
        ))}
        <ChevronDown className={cn("order-5 hidden size-4 text-muted-foreground transition-transform sm:block", open && "rotate-180")} aria-hidden />
      </button>
      {open && <Details s={s} />}
    </motion.li>
  );
}

/** Which suppliers can be relied on, best first. */
export function Scorecard() {
  const { suppliers } = useApp();
  const [facts, setFacts] = useLastSeen<Facts | null>("supplier-scores", null);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    let live = true;
    loadFacts().then((f) => live && setFacts(f), (e) => live && setError(errMsg(e)));
    return () => {
      live = false;
    };
  }, [setFacts]);
  const scores = useMemo(() => (facts ? scoreSuppliers({ supplierIds: suppliers.map((s) => s.id), ...facts }) : []), [facts, suppliers]);
  const byId = useMemo(() => new Map(suppliers.map((s) => [s.id, s])), [suppliers]);

  if (error) return <LoadError msg={error} />;
  if (!facts) return <Loading what="scores" />;
  const scored = scores.filter((s) => s.score !== null);
  const rest = scores.filter((s) => s.score === null);
  const list = (rows: SupplierScore[]) => (
    <ul className="card divide-y divide-border overflow-hidden">
      <li className={cn("hidden gap-x-4 px-5 py-2.5 text-xs font-medium text-muted-foreground sm:grid", COLS)} aria-hidden>
        <span>Supplier</span>
        {MEASURES.map((m) => (
          <span key={m.key}>{m.label}</span>
        ))}
        <span className="text-right">Score</span>
      </li>
      {rows.map((s, i) => (
        <ScoreRow key={s.supplierId} s={s} supplier={byId.get(s.supplierId)!} index={i} />
      ))}
    </ul>
  );

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-2">
        <ReportTitle title="Most reliable suppliers">
          <p>The score is the average of three shares, out of 100.</p>
          <p>
            <strong>On time:</strong> orders that came by their expected date. If the date was changed later, the new one counts.
          </p>
          <p>
            <strong>Good price:</strong> parts where they are the lowest, or within {NEAR}% of it.
          </p>
          <p>
            <strong>Lasted:</strong> fitted parts that did not fail inside their warranty.
          </p>
        </ReportTitle>
        <SampleChip />
      </div>
      {scored.length > 0 ? (
        list(scored)
      ) : (
        <div className="card p-6">
          <p className="font-medium">No supplier can be scored yet</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Each needs {NEED.delivery} orders with an expected date, plus {NEED.price} parts priced by two suppliers or {NEED.quality} warranty parts fitted.
          </p>
        </div>
      )}
      {rest.length > 0 && (
        <>
          <button className="btn-secondary mx-auto flex" aria-expanded={more} onClick={() => setMore(!more)}>
            {more ? "Show less" : `Show ${rest.length} without enough data`}
          </button>
          {more && list(rest)}
        </>
      )}
    </section>
  );
}
