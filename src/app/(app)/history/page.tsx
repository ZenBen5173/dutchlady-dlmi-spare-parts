"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Clock, Download, History, Loader2, Printer } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { MovementList, type MovementRow } from "@/components/MovementList";
import { MyLogs, type LogRow } from "@/components/MyLogs";
import { PageHeader } from "@/components/ui";
import { UnderlineTabs } from "@/components/ui/underline-tabs";
import { supabaseBrowser } from "@/lib/supabase/client";
import { downloadCsv } from "@/lib/utils";

const PAGE = 50;

export default function HistoryPage() {
  const { profile } = useApp();
  const router = useRouter();
  const tab = useSearchParams().get("tab") === "mine" ? "mine" : "all";
  const [mine, setMine] = useState<LogRow[] | null>(null);
  const loadMine = useCallback(async () => {
    const { data } = await supabaseBrowser()
      .from("stock_movements")
      .select("*, parts(code, description)")
      .eq("status", "pending")
      .eq("user_id", profile.id)
      .order("created_at", { ascending: false });
    setMine((data as LogRow[]) ?? []);
  }, [profile.id]);
  useEffect(() => {
    loadMine();
  }, [loadMine, tab]);
  const [rows, setRows] = useState<MovementRow[] | null>(null);
  const [type, setType] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [code, setCode] = useState("");
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);

  const build = useCallback(
    (select: string) => {
      let q = supabaseBrowser().from("stock_movements").select(select, { count: "exact" }).order("created_at", { ascending: false });
      if (type) q = q.eq("type", type);
      if (from) q = q.gte("created_at", from);
      if (to) q = q.lte("created_at", `${to}T23:59:59`);
      if (code.trim()) q = q.ilike("parts.code", `%${code.trim()}%`).not("parts", "is", null);
      return q;
    },
    [type, from, to, code],
  );

  useEffect(() => {
    const t = setTimeout(async () => {
      const { data, count } = await build("*, parts!inner(code, description)").range(page * PAGE, page * PAGE + PAGE - 1);
      setRows((data as unknown as MovementRow[]) ?? []);
      setTotal(count ?? 0);
    }, 250);
    return () => clearTimeout(t);
  }, [build, page, tab]);

  async function exportCsv() {
    const { data } = await build(
      "created_at, type, qty, balance_after, actor_name, user_id, reason, note, status, source, parts!inner(code, description), machines(name), stations(name)",
    ).limit(5000);
    downloadCsv(
      "dlmi-audit-trail.csv",
      ((data as unknown as Record<string, unknown>[]) ?? []).map((r) => {
        const p = r.parts as { code: string; description: string | null } | null;
        return {
          when: r.created_at,
          part_code: p?.code,
          part_description: p?.description,
          type: r.type,
          qty: r.qty,
          balance_after: r.balance_after,
          who: r.actor_name ?? r.user_id,
          machine: (r.machines as { name: string } | null)?.name ?? "",
          station: (r.stations as { name: string } | null)?.name ?? "",
          reason: r.reason,
          note: r.note,
          status: r.status,
          source: r.source,
        };
      }),
    );
  }

  return (
    <div>
      <PageHeader
        title="History"
        actions={
          tab === "all" && (
            <>
              <Link className="btn-secondary" href={`/history/print?${new URLSearchParams({ type, from, to, code }).toString()}`}>
                <Printer className="size-4" /> Audit report (PDF)
              </Link>
              <button className="btn-secondary" onClick={exportCsv}>
                <Download className="size-4" /> Export audit trail
              </button>
            </>
          )
        }
      />
      <UnderlineTabs
        label="History"
        value={tab}
        onChange={(id) => router.replace(id === "mine" ? "/history?tab=mine" : "/history", { scroll: false })}
        tabs={[
          { id: "all", label: "All activity", icon: History },
          { id: "mine", label: "My logs", icon: Clock, count: mine?.length },
        ]}
      />
      {tab === "mine" ? (
        <MyLogs rows={mine} reload={loadMine} />
      ) : (
        <>
          <div className="card mb-4 grid grid-cols-2 gap-2 p-3 md:grid-cols-4">
            <input
              className="input"
              placeholder="Part code"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setPage(0);
              }}
            />
            <select
              className="input"
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setPage(0);
              }}
            >
              <option value="">All types</option>
              <option value="take">Taken</option>
              <option value="return">Returned</option>
              <option value="receive">Received</option>
              <option value="count_adjust">Count adjust</option>
            </select>
            <input
              className="input"
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(0);
              }}
              aria-label="From"
            />
            <input
              className="input"
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(0);
              }}
              aria-label="To"
            />
          </div>
          <div className="card p-4">{rows === null ? <Loader2 className="mx-auto size-6 animate-spin text-slate-400" /> : <MovementList moves={rows} />}</div>
          {total > PAGE && (
            <div className="mt-3 flex items-center justify-center gap-3 text-sm">
              <button className="btn-secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>
                Previous
              </button>
              <span>
                Page {page + 1} of {Math.ceil(total / PAGE)}
              </span>
              <button className="btn-secondary" disabled={(page + 1) * PAGE >= total} onClick={() => setPage(page + 1)}>
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
