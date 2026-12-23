"use client";
import Link from "next/link";
import { useEffect } from "react";
import { rm } from "@/components/reports/common";
import type { Kpis } from "@/components/stock/StockDonuts";
import { Skeleton } from "@/components/ui/skeleton";
import { useLastSeen } from "@/lib/lastSeen";
import { byMonth } from "@/lib/months";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { HomeWork } from "./useHomeWork";

/** Units taken in each of the last 12 months, oldest first. Null when it could not be read. */
function useMonthlyTakes() {
  const [months, setMonths] = useLastSeen<number[] | null | undefined>("monthly-takes", undefined);
  useEffect(() => {
    const now = new Date();
    const since = new Date(now.getFullYear(), now.getMonth() - 11, 1);
    supabaseBrowser()
      .from("stock_movements")
      .select("qty, created_at")
      .eq("type", "take")
      .gte("created_at", since.toISOString())
      .order("created_at", { ascending: false })
      .limit(1000)
      .then(({ data }) => setMonths(data ? byMonth(data.map((m) => ({ at: m.created_at as string, n: Math.abs(m.qty as number) })), now) : null));
  }, [setMonths]);
  return months;
}

function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(...values, 1);
  const points = values.map((v, i) => `${(i / (values.length - 1)) * 100},${30 - (v / max) * 28}`).join(" ");
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="h-8 min-w-0 flex-1 text-brand-500" aria-hidden>
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function NumberCard({ label, value, href, children }: { label: string; value: string | null | undefined; href: string; children?: React.ReactNode }) {
  return (
    <Link href={href} className="card block rounded-2xl p-5 transition-colors hover:border-brand-200 hover:bg-brand-50/50">
      <p className="text-sm text-muted-foreground">{label}</p>
      <div className="mt-2 flex h-9 items-center gap-4">
        {value === undefined ? <Skeleton className="h-7 w-24" /> : <span className="text-2xl font-semibold tracking-tight whitespace-nowrap tabular-nums md:text-3xl">{value ?? "—"}</span>}
        {children}
      </div>
    </Link>
  );
}

export function NumberCards({ stock, work }: { stock: Kpis | null | undefined; work: HomeWork | null }) {
  const months = useMonthlyTakes();
  // many prices are typical ones for that kind of part, so the total is marked with "~"
  const value = stock && (stock.stock_value == null ? null : rm(Number(stock.stock_value), true));
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <NumberCard label="Parts taken in 12 months" value={months && months.reduce((s, n) => s + n, 0).toLocaleString()} href="/history">
        {months?.some((n) => n > 0) && <Sparkline values={months} />}
      </NumberCard>
      <NumberCard label="Stock value" value={value} href="/reports?tab=abc" />
      <NumberCard label="Orders on the way" value={work ? work.onTheWay.toLocaleString() : undefined} href="/purchasing/orders" />
    </div>
  );
}
