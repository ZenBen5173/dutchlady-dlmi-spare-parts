"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Empty, Modal, PageHeader, StatusChip, Toast } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Part, RestockTask, TaskStatus } from "@/lib/types";
import { TASK_FLOW, TASK_LABEL, TASK_STYLE } from "@/lib/tasks";
import { cn, errMsg, fmtDate, timeAgo } from "@/lib/utils";

type Row = RestockTask & {
  parts: Pick<Part, "id" | "code" | "description" | "qty_on_hand" | "stock_status" | "restock_qty" | "supplier_id" | "is_critical" | "unit">;
};

const OPEN: TaskStatus[] = ["alerted", "registered_in_sap", "ordered"];

export default function TasksPage() {
  const { can, suppliers } = useApp();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [receive, setReceive] = useState<Row | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);

  const load = useCallback(async () => {
    let q = supabaseBrowser()
      .from("restock_tasks")
      .select("*, parts(id, code, description, qty_on_hand, stock_status, restock_qty, supplier_id, is_critical, unit)")
      .order("created_at", { ascending: false })
      .limit(200);
    q = showDone ? q.in("status", ["received", "cancelled"]) : q.in("status", OPEN);
    const { data } = await q;
    setRows((data as Row[]) ?? []);
  }, [showDone]);

  useEffect(() => {
    load();
    const sb = supabaseBrowser();
    const ch = sb
      .channel("tasks-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "restock_tasks" }, load)
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [load]);

  async function advance(t: Row, status: TaskStatus, extra: { po?: string; qty?: number } = {}) {
    const { error } = await supabaseBrowser().rpc("advance_restock_task", {
      p_task_id: t.id,
      p_status: status,
      p_po_number: extra.po ?? null,
      p_received_qty: extra.qty ?? null,
    });
    setToast(error ? { msg: errMsg(error), ok: false } : { msg: `${t.parts.code}: ${TASK_LABEL[status]}`, ok: true });
    load();
  }

  const supplierName = (id: number | null) => suppliers.find((s) => s.id === id)?.name;
  const counts = rows ? Object.fromEntries(OPEN.map((s) => [s, rows.filter((r) => r.status === s).length])) : {};

  return (
    <div>
      <PageHeader
        title="Restock"
        subtitle="Out-of-stock alerts move from alerted → registered in SAP → ordered → received"
        actions={
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/60 p-1 text-sm">
            <button className={cn("rounded-lg px-3 py-1.5 font-semibold", !showDone && "bg-white shadow-sm")} onClick={() => setShowDone(false)}>
              Open
            </button>
            <button className={cn("rounded-lg px-3 py-1.5 font-semibold", showDone && "bg-white shadow-sm")} onClick={() => setShowDone(true)}>
              Done
            </button>
          </div>
        }
      />

      {!showDone && rows && rows.length > 0 && (
        <div className="mb-4 grid grid-cols-3 gap-2">
          {OPEN.map((s) => (
            <div key={s} className="card p-3 text-center">
              <div className="text-2xl font-bold tabular-nums">{counts[s] ?? 0}</div>
              <div className="text-xs text-slate-500">{TASK_LABEL[s]}</div>
            </div>
          ))}
        </div>
      )}

      {rows === null ? (
        <Loader2 className="mx-auto mt-10 size-6 animate-spin text-slate-400" />
      ) : rows.length === 0 ? (
        <Empty icon={CheckCircle2} title={showDone ? "Nothing finished yet" : "No open restock tasks"} text="A task appears when a part hits 0 or someone flags it." />
      ) : (
        <div className="space-y-3">
          {rows.map((t) => (
            <div key={t.id} className="card p-4">
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={cn("chip", TASK_STYLE[t.status])}>{TASK_LABEL[t.status]}</span>
                    {t.parts.is_critical && <span className="chip bg-purple-100 text-purple-800 ring-purple-200">Critical</span>}
                    <StatusChip status={t.parts.stock_status} qty={t.parts.qty_on_hand} />
                  </div>
                  <Link href={`/parts/${t.part_id}`} className="mt-1 block font-semibold hover:underline">
                    {t.parts.description ?? t.parts.code}
                  </Link>
                  <div className="font-mono text-xs text-slate-500">{t.parts.code}</div>
                  <div className="mt-1 text-xs text-slate-500">
                    Raised {timeAgo(t.created_at)} · suggested order {t.parts.restock_qty} {t.parts.unit}
                    {supplierName(t.parts.supplier_id) && ` · ${supplierName(t.parts.supplier_id)}`}
                    {t.po_number && ` · PO ${t.po_number}`}
                    {t.notes && ` · “${t.notes}”`}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {t.status === "alerted" && can("storekeeper", "admin") && (
                    <button className="btn-primary" onClick={() => advance(t, "registered_in_sap")}>
                      Registered in SAP
                    </button>
                  )}
                  {(t.status === "alerted" || t.status === "registered_in_sap") && can("buyer", "admin") && (
                    <button
                      className="btn-primary"
                      onClick={() => {
                        const po = prompt("PO number (optional)") ?? undefined;
                        advance(t, "ordered", { po: po || undefined });
                      }}
                    >
                      Mark ordered
                    </button>
                  )}
                  {t.status === "ordered" && can("storekeeper", "buyer", "admin") && (
                    <button className="btn-primary" onClick={() => setReceive(t)}>
                      Receive stock
                    </button>
                  )}
                  {OPEN.includes(t.status) && can("buyer", "admin") && (
                    <button className="btn-secondary" onClick={() => confirm("Cancel this restock task?") && advance(t, "cancelled")}>
                      Cancel
                    </button>
                  )}
                </div>
              </div>
              <Progress task={t} />
            </div>
          ))}
        </div>
      )}

      <ReceiveModal
        task={receive}
        onClose={() => setReceive(null)}
        onConfirm={(qty) => {
          if (receive) advance(receive, "received", { qty });
          setReceive(null);
        }}
      />
      <Toast msg={toast?.msg ?? null} kind={toast?.ok === false ? "err" : "ok"} onDone={() => setToast(null)} />
    </div>
  );
}

function Progress({ task }: { task: RestockTask }) {
  if (task.status === "cancelled") return null;
  const idx = TASK_FLOW.indexOf(task.status);
  const dates = [task.created_at, task.registered_at, task.ordered_at, task.received_at];
  return (
    <ol className="mt-3 grid grid-cols-4 gap-1">
      {TASK_FLOW.map((s, i) => (
        <li key={s}>
          <div className={cn("h-1.5 rounded-full", i <= idx ? "bg-brand-500" : "bg-slate-200")} />
          <div className={cn("mt-1 text-[11px]", i <= idx ? "text-slate-700" : "text-slate-400")}>
            {TASK_LABEL[s]}
            {dates[i] && <div className="text-slate-400">{fmtDate(dates[i])}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}

function ReceiveModal({ task, onClose, onConfirm }: { task: Row | null; onClose: () => void; onConfirm: (qty: number) => void }) {
  const [qty, setQty] = useState(1);
  useEffect(() => {
    if (task) setQty(task.parts.restock_qty || 1);
  }, [task]);
  return (
    <Modal open={!!task} onClose={onClose} title="Receive stock">
      <p className="mb-3 text-sm text-slate-600">
        {task?.parts.description ?? task?.parts.code} — how many arrived?
      </p>
      <input className="input mb-4 text-lg" type="number" min={1} value={qty} onChange={(e) => setQty(Number(e.target.value))} />
      <button className="btn-primary w-full" onClick={() => onConfirm(qty)} disabled={qty <= 0}>
        Add {qty} to stock
      </button>
    </Modal>
  );
}
