"use client";
import { useEffect } from "react";
import { useApp } from "@/components/AppProvider";
import { useLastSeen } from "@/lib/lastSeen";
import { daysUntil, notSetUp } from "@/lib/orders";
import { supabaseBrowser } from "@/lib/supabase/client";

export interface HomeWork {
  late: number;
  /** The delivery that is the most days late. */
  latest: { title: string; days: number } | null;
  onTheWay: number;
  toShelve: number;
  toOrder: number;
  myLogs: number;
  /** One part that is out of stock, a critical one if there is one. */
  firstOut: string | null;
  /** The part expected to run out first. */
  nextOut: { name: string; days: number } | null;
}

const NOTHING: HomeWork = { late: 0, latest: null, onTheWay: 0, toShelve: 0, toOrder: 0, myLogs: 0, firstOut: null, nextOut: null };
type Named = { code: string; description: string | null };
const nameOf = (p: Named) => p.description ?? p.code;

/** What is waiting for someone. A count that can't be read (say, orders before migration 0015) is left at 0. */
async function load(userId: string): Promise<HomeWork> {
  const sb = supabaseBrowser();
  const waiting = () => sb.from("restock_tasks").select("id", { count: "exact", head: true }).in("status", ["alerted", "registered_in_sap"]);
  const [orders, tasks, logs, out, next] = await Promise.all([
    sb.from("purchase_orders").select("title, status, expected_on").in("status", ["ordered", "arrived"]),
    // a real select, not a count: a head request returns no error code to tell a missing column by
    sb.from("restock_tasks").select("id").in("status", ["alerted", "registered_in_sap"]).is("order_id", null).limit(1000),
    sb.from("stock_movements").select("id", { count: "exact", head: true }).eq("status", "pending").eq("user_id", userId),
    sb.from("parts").select("code, description").eq("active", true).eq("stock_status", "out").order("is_critical", { ascending: false }).order("id").limit(1),
    sb.from("part_risk").select("code, description, days_of_cover").in("risk_level", ["high", "medium"]).not("days_of_cover", "is", null).order("days_of_cover").limit(1),
  ]);
  const toOrder = tasks.error && notSetUp(tasks.error) ? ((await waiting()).count ?? 0) : (tasks.data?.length ?? 0);
  const list = (orders.data ?? []) as { title: string; status: string; expected_on: string | null }[];
  const late = list
    .filter((o) => o.status === "ordered" && o.expected_on)
    .map((o) => ({ title: o.title, days: -daysUntil(o.expected_on!) }))
    .filter((o) => o.days > 0)
    .sort((a, b) => b.days - a.days);
  const firstOut = out.data?.[0] as Named | undefined;
  const nextOut = next.data?.[0] as (Named & { days_of_cover: number }) | undefined;
  return {
    late: late.length,
    latest: late[0] ?? null,
    onTheWay: list.filter((o) => o.status === "ordered").length,
    toShelve: list.filter((o) => o.status === "arrived").length,
    toOrder,
    myLogs: logs.count ?? 0,
    firstOut: firstOut ? nameOf(firstOut) : null,
    nextOut: nextOut ? { name: nameOf(nextOut), days: nextOut.days_of_cover } : null,
  };
}

/** Null while loading. */
export function useHomeWork() {
  const { profile } = useApp();
  const [work, setWork] = useLastSeen<HomeWork | null>("home-work", null);
  useEffect(() => {
    load(profile.id).then(setWork, () => setWork(NOTHING));
  }, [profile.id, setWork]);
  return work;
}
