"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Movement } from "@/lib/types";
import { cn, fmtDate } from "@/lib/utils";
import { useApp } from "./AppProvider";

export type MovementRow = Movement & { parts?: { code: string; description: string | null } | null };

const TYPE_LABEL: Record<Movement["type"], string> = {
  take: "Taken",
  return: "Returned",
  receive: "Received",
  count_adjust: "Count adjust",
  import: "Imported",
};

/** Resolves user ids to names once, shared across lists. */
const nameCache = new Map<string, string>();
export function useUserNames(ids: (string | null)[]) {
  const [, force] = useState(0);
  useEffect(() => {
    const missing = [...new Set(ids.filter((i): i is string => !!i && !nameCache.has(i)))];
    if (!missing.length) return;
    supabaseBrowser()
      .from("profiles")
      .select("id, full_name")
      .in("id", missing)
      .then(({ data }) => {
        data?.forEach((p: { id: string; full_name: string }) => nameCache.set(p.id, p.full_name));
        force((n) => n + 1);
      });
  }, [ids]);
  return (id: string | null, fallback?: string | null) => (id ? (nameCache.get(id) ?? "…") : (fallback ?? "—"));
}

export function MovementList({ moves, hidePart }: { moves: MovementRow[]; hidePart?: boolean }) {
  const { machineName, stationName } = useApp();
  const userName = useUserNames(moves.map((m) => m.user_id));
  if (!moves.length) return <p className="text-sm text-slate-500">No activity yet.</p>;
  return (
    <div className="-mx-4 overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs text-slate-500 uppercase">
            <th className="px-4 py-2 font-semibold">When</th>
            {!hidePart && <th className="px-2 py-2 font-semibold">Part</th>}
            <th className="px-2 py-2 font-semibold">Who</th>
            <th className="px-2 py-2 font-semibold">What</th>
            <th className="px-2 py-2 text-right font-semibold">Qty</th>
            <th className="px-2 py-2 text-right font-semibold">Balance</th>
            <th className="px-4 py-2 font-semibold">Where / why</th>
          </tr>
        </thead>
        <tbody>
          {moves.map((m) => (
            <tr key={m.id} className="border-b border-slate-100 align-top last:border-0">
              <td className="px-4 py-2 whitespace-nowrap text-slate-600">{fmtDate(m.created_at, true)}</td>
              {!hidePart && (
                <td className="px-2 py-2">
                  <Link href={`/parts/${m.part_id}`} className="font-mono text-xs text-brand-600 hover:underline">
                    {m.parts?.code}
                  </Link>
                  <div className="line-clamp-1 text-xs text-slate-500">{m.parts?.description}</div>
                </td>
              )}
              <td className="px-2 py-2 whitespace-nowrap">{userName(m.user_id, m.actor_name)}</td>
              <td className="px-2 py-2 whitespace-nowrap">
                {TYPE_LABEL[m.type]}
                {m.status === "pending" && <span className="chip ml-1 bg-amber-100 text-amber-800 ring-amber-200">pending</span>}
                {m.source !== "app" && <span className="ml-1 text-xs text-slate-400">({m.source})</span>}
              </td>
              <td className={cn("px-2 py-2 text-right font-semibold tabular-nums", m.qty < 0 ? "text-red-600" : "text-emerald-600")}>
                {m.qty > 0 ? `+${m.qty}` : m.qty}
              </td>
              <td className="px-2 py-2 text-right tabular-nums">{m.balance_after}</td>
              <td className="px-4 py-2 text-xs text-slate-600">
                {[m.machine_id && machineName(m.machine_id), m.station_id && stationName(m.station_id)].filter(Boolean).join(" · ") || "—"}
                {(m.reason || m.note) && <div className="text-slate-400">{[m.reason, m.note].filter(Boolean).join(" — ")}</div>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
