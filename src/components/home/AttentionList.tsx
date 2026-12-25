"use client";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { rm } from "@/components/reports/common";
import type { Kpis } from "@/components/stock/StockDonuts";
import { Skeleton } from "@/components/ui/skeleton";
import { partsHref } from "@/lib/command";
import { roughly } from "@/lib/downtime";
import { warningText } from "@/lib/machineWatch";
import type { MachineRisk } from "@/lib/useMachineRisk";
import { cn } from "@/lib/utils";
import type { HomeWork } from "./useHomeWork";

const TONES = { red: "bg-red-500", amber: "bg-amber-500", blue: "bg-brand-500" };
interface Row {
  n: number;
  one: string;
  many: string;
  detail?: string | null;
  href: string;
  tone: keyof typeof TONES;
}

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** What needs someone today, most urgent first. Each row opens the matching list; rows with nothing in them are left out. */
export function AttentionList({ stock, work, risk }: { stock: Kpis | null | undefined; work: HomeWork | null; risk: MachineRisk | null | undefined }) {
  const { can, machineName } = useApp();
  if (stock === undefined || !work || risk === undefined) return <Skeleton className="h-44 rounded-2xl" />;
  const { latest, nextOut } = work;
  // only for the roles that can open Planning, where it is worked out
  const stops = can("storekeeper", "buyer", "admin") ? (risk?.stops ?? []) : [];
  const [stop, warning] = [stops[0], risk?.warnings[0]];
  const rows: Row[] = [
    {
      n: stops.length,
      one: "part could stop a machine",
      many: "parts could stop a machine",
      detail: stop && `${machineName(stop.part.machine_id)}: lose ${rm(roughly(stop.risk.wait.ifStopped), true)} if it stops${stop.risk.express ? `, or pay ${rm(stop.risk.express.fee, true)} for express` : ""}`,
      href: "/planning?tab=downtime",
      tone: "red",
    },
    {
      n: new Set(risk?.warnings.map((w) => w.machine_id)).size,
      one: "machine to check",
      many: "machines to check",
      detail: warning && `${machineName(warning.machine_id)}: ${warningText(warning).replace(/^R/, "r")}`,
      href: "/reports?tab=machines",
      tone: "red",
    },
    { n: stock?.out_of_stock ?? 0, one: "part out of stock", many: "parts out of stock", detail: work.firstOut && `First: ${work.firstOut}`, href: partsHref({ status: "out" }), tone: "red" },
    { n: work.late, one: "late delivery", many: "late deliveries", detail: latest && `Longest: ${latest.title}, ${days(latest.days)}`, href: "/purchasing/orders?show=late", tone: "red" },
    {
      n: stock?.at_risk ?? 0,
      one: "part running low",
      many: "parts running low",
      detail: nextOut && `Next to run out: ${nextOut.name}, ${nextOut.days <= 0 ? "today" : `in ${days(nextOut.days)}`}`,
      href: partsHref({ status: "risk" }),
      tone: "amber",
    },
    { n: work.toOrder, one: "part waiting to be ordered", many: "parts waiting to be ordered", href: "/purchasing/orders", tone: "amber" },
    { n: work.toShelve, one: "delivery to put on the shelf", many: "deliveries to put on the shelf", href: "/purchasing/orders?show=arrived", tone: "blue" },
    { n: work.myLogs, one: "log for you to finish", many: "logs for you to finish", href: "/history?tab=mine", tone: "blue" },
  ];
  const shown = rows.filter((r) => r.n > 0);

  return (
    <nav aria-label="Needs attention" className="card overflow-hidden rounded-2xl">
      {stock === null && <p className="border-b border-border px-5 py-4 text-sm text-muted-foreground last:border-0">The stock levels did not load. Refresh to try again.</p>}
      {shown.map((r) => (
        <Link key={r.many} href={r.href} className="group flex items-center gap-4 border-b border-border px-5 py-4 transition-colors last:border-0 hover:bg-muted/60">
          <span className={cn("h-5 w-[3px] shrink-0 rounded-full", TONES[r.tone])} aria-hidden />
          <span className="flex min-w-0 flex-1 flex-col gap-x-3 sm:flex-row sm:items-baseline">
            <span className="shrink-0 font-medium">
              {r.n.toLocaleString()} {r.n === 1 ? r.one : r.many}
            </span>
            {r.detail && <span className="truncate text-sm text-muted-foreground">{r.detail}</span>}
          </span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
        </Link>
      ))}
      {stock && !shown.length && <p className="px-5 py-4 text-sm text-muted-foreground">Nothing needs attention right now.</p>}
    </nav>
  );
}
