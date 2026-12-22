"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Skeleton } from "@/components/ui/skeleton";
import { partsHref } from "@/lib/command";
import { callName, greetingFor } from "@/lib/greeting";
import { daysUntil, notSetUp } from "@/lib/orders";
import { useLastSeen } from "@/lib/lastSeen";
import { supabaseBrowser } from "@/lib/supabase/client";

interface Work {
  late: number;
  onTheWay: number;
  toShelve: number;
  toOrder: number;
  myLogs: number;
}

/** What is waiting for someone. A count that can't be read (say, orders before migration 0015) is left at 0. */
async function loadWork(userId: string): Promise<Work> {
  const sb = supabaseBrowser();
  const waiting = () => sb.from("restock_tasks").select("id", { count: "exact", head: true }).in("status", ["alerted", "registered_in_sap"]);
  const [orders, tasks, logs] = await Promise.all([
    sb.from("purchase_orders").select("status, expected_on").in("status", ["ordered", "arrived"]),
    // a real select, not a count: a head request returns no error code to tell a missing column by
    sb.from("restock_tasks").select("id").in("status", ["alerted", "registered_in_sap"]).is("order_id", null).limit(1000),
    sb.from("stock_movements").select("id", { count: "exact", head: true }).eq("status", "pending").eq("user_id", userId),
  ]);
  const toOrder = tasks.error && notSetUp(tasks.error) ? ((await waiting()).count ?? 0) : (tasks.data?.length ?? 0);
  const list = (orders.data ?? []) as { status: string; expected_on: string | null }[];
  const late = list.filter((o) => o.status === "ordered" && o.expected_on && daysUntil(o.expected_on) < 0).length;
  return {
    late,
    onTheWay: list.filter((o) => o.status === "ordered").length - late,
    toShelve: list.filter((o) => o.status === "arrived").length,
    toOrder,
    myLogs: logs.count ?? 0,
  };
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

function Key({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="rounded-sm font-semibold text-foreground underline decoration-brand-500/40 decoration-2 underline-offset-4 transition-colors hover:text-brand-700 hover:decoration-brand-500"
    >
      {children}
    </Link>
  );
}

/** The greeting, one sentence on how stock stands (its numbers open the matching list), and chips for waiting work. */
export function MorningBand({ stock }: { stock: { out: number; low: number } | null | undefined }) {
  const { profile } = useApp();
  const [work, setWork] = useLastSeen<Work | null>("waiting-work", null);
  // the reader's clock, not the server's
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const t = setInterval(tick, 60_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    loadWork(profile.id).then(setWork, () => setWork({ late: 0, onTheWay: 0, toShelve: 0, toOrder: 0, myLogs: 0 }));
  }, [profile.id, setWork]);

  const facts = [
    stock?.out ? (
      <span key="out">
        <Key href={partsHref({ status: "out" })}>{plural(stock.out, "part", "parts")}</Key> {stock.out === 1 ? "is" : "are"} out of stock
      </span>
    ) : null,
    stock?.low ? (
      <span key="low">
        <Key href={partsHref({ status: "risk" })}>{plural(stock.low, "part", "parts")}</Key> {stock.low === 1 ? "is" : "are"} running low
      </span>
    ) : null,
    work?.late ? (
      <span key="late">
        <Key href="/purchasing/orders?show=late">{plural(work.late, "delivery", "deliveries")}</Key> {work.late === 1 ? "is" : "are"} late
      </span>
    ) : null,
  ].filter((x) => x !== null);

  const chips = work
    ? [
        { n: work.toOrder, label: "waiting to be ordered", href: "/purchasing/orders" },
        { n: work.onTheWay, label: "on the way", href: "/purchasing/orders?show=ordered" },
        { n: work.toShelve, label: "to put on the shelf", href: "/purchasing/orders?show=arrived" },
        { n: work.myLogs, label: work.myLogs === 1 ? "log to finish" : "logs to finish", href: "/history?tab=mine" },
      ].filter((c) => c.n > 0)
    : [];

  return (
    <header>
      <p className="h-5 text-sm text-muted-foreground">{now?.toLocaleDateString("en-MY", { weekday: "long", day: "numeric", month: "long" })}</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight md:text-3xl">
        {now ? greetingFor(now.getHours()) : "Hello"}, {callName(profile)}
      </h1>
      <div className="mt-2 min-h-7 text-base leading-7 text-muted-foreground md:text-lg">
        {stock === undefined || !work ? (
          <Skeleton className="h-6 w-80 max-w-full" />
        ) : stock === null ? (
          <p>The stock summary did not load. Refresh to try again.</p>
        ) : facts.length ? (
          <p>
            {facts.map((f, i) => (
              <span key={i}>
                {i > 0 && (i === facts.length - 1 ? " and " : ", ")}
                {f}
              </span>
            ))}
            .
          </p>
        ) : (
          <p>No part is out of stock or running low.</p>
        )}
      </div>
      {chips.length > 0 && (
        <nav aria-label="Waiting work" className="mt-3 flex flex-wrap gap-2">
          {chips.map((c) => (
            <Link
              key={c.label}
              href={c.href}
              className="group inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-sm transition-colors hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700"
            >
              <span className="font-semibold tabular-nums">{c.n.toLocaleString()}</span> {c.label}
              <ArrowRight className="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
