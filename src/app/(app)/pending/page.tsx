"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clock, Loader2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Empty, PageHeader, Toast } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Movement } from "@/lib/types";
import { errMsg, timeAgo } from "@/lib/utils";

type Row = Movement & { parts: { code: string; description: string | null } | null };
const REASONS = ["Breakdown repair", "Planned maintenance", "Wear replacement", "Changeover", "Inspection", "Other"];

export default function PendingPage() {
  const { profile } = useApp();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabaseBrowser()
      .from("stock_movements")
      .select("*, parts(code, description)")
      .eq("status", "pending")
      .eq("user_id", profile.id)
      .order("created_at", { ascending: false });
    setRows((data as Row[]) ?? []);
  }, [profile.id]);

  useEffect(() => {
    load();
  }, [load]);

  const hour = new Date().getHours();
  const endOfShift = rows && rows.length > 0 && (hour >= 18 || (hour >= 6 && hour < 8));

  return (
    <div>
      <PageHeader title="My logs" subtitle="Quick grabs waiting for machine, station and reason" />
      {endOfShift && (
        <div className="mb-4 flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <Clock className="size-5 shrink-0" />
          End of shift: please finish your {rows!.length} pending log{rows!.length === 1 ? "" : "s"} before you go.
        </div>
      )}
      {rows === null ? (
        <Loader2 className="mx-auto mt-10 size-6 animate-spin text-slate-400" />
      ) : rows.length === 0 ? (
        <Empty icon={CheckCircle2} title="All caught up" text="Every part you took has its machine, station and reason filled in." />
      ) : (
        <div className="space-y-3">
          {rows.map((r) => (
            <PendingCard
              key={r.id}
              row={r}
              onDone={(msg, ok) => {
                setToast({ msg, ok });
                load();
              }}
            />
          ))}
        </div>
      )}
      <Toast msg={toast?.msg ?? null} kind={toast?.ok === false ? "err" : "ok"} onDone={() => setToast(null)} />
    </div>
  );
}

function PendingCard({ row, onDone }: { row: Row; onDone: (msg: string, ok: boolean) => void }) {
  const { machines, stations } = useApp();
  const [machineId, setMachineId] = useState<number | "">(row.machine_id ?? "");
  const [stationId, setStationId] = useState<number | "">(row.station_id ?? "");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    if (machineId === "" || !reason) {
      onDone("Pick a machine and a reason", false);
      return;
    }
    setBusy(true);
    const { error } = await supabaseBrowser().rpc("complete_movement", {
      p_movement_id: row.id,
      p_machine_id: machineId,
      p_station_id: stationId === "" ? null : stationId,
      p_reason: reason,
    });
    setBusy(false);
    onDone(error ? errMsg(error) : "Log completed", !error);
  }

  return (
    <div className="card p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href={`/parts/${row.part_id}`} className="font-semibold hover:underline">
            {row.parts?.description ?? row.parts?.code}
          </Link>
          <div className="font-mono text-xs text-slate-500">{row.parts?.code}</div>
        </div>
        <div className="text-right">
          <div className="font-bold text-red-600 tabular-nums">{row.qty}</div>
          <div className="text-xs text-slate-500">{timeAgo(row.created_at)}</div>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-4">
        <select
          className="input"
          value={machineId}
          onChange={(e) => {
            setMachineId(e.target.value ? Number(e.target.value) : "");
            setStationId("");
          }}
        >
          <option value="">Machine…</option>
          {machines.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        <select className="input" value={stationId} onChange={(e) => setStationId(e.target.value ? Number(e.target.value) : "")}>
          <option value="">Station…</option>
          {stations
            .filter((s) => machineId === "" || s.machine_id === machineId)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
        </select>
        <select className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
          <option value="">Reason…</option>
          {REASONS.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
        <button className="btn-primary" onClick={save} disabled={busy}>
          {busy && <Loader2 className="size-4 animate-spin" />} Finish
        </button>
      </div>
    </div>
  );
}
