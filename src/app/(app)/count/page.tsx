"use client";
import { useEffect, useState } from "react";
import { ClipboardCheck, Loader2, Search } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Empty, PageHeader, Toast } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Part } from "@/lib/types";
import { cn, errMsg } from "@/lib/utils";

export default function CountPage() {
  const { can, profile } = useApp();
  const [bin, setBin] = useState("");
  const [bins, setBins] = useState<string[]>([]);
  const [parts, setParts] = useState<Part[] | null>(null);
  const [counted, setCounted] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);

  useEffect(() => {
    supabaseBrowser()
      .from("parts")
      .select("bin")
      .not("bin", "is", null)
      .limit(5000)
      .then(({ data }) => setBins([...new Set((data ?? []).map((r: { bin: string }) => r.bin))].sort()));
  }, []);

  if (!can("storekeeper", "admin")) return <Empty title="Storekeepers only" />;

  async function loadBin() {
    if (!bin.trim()) return;
    const { data } = await supabaseBrowser().from("parts").select("*").ilike("bin", `%${bin.trim()}%`).order("code").limit(200);
    setParts(data ?? []);
    setCounted({});
  }

  const lines = (parts ?? []).filter((p) => counted[p.id] !== undefined && counted[p.id] !== "");
  const gaps = lines.filter((p) => p.qty_unknown || Number(counted[p.id]) !== p.qty_on_hand);

  async function post() {
    if (!lines.length) return;
    if (!confirm(`Post count for ${lines.length} parts? ${gaps.length} will be adjusted to the counted quantity.`)) return;
    setBusy(true);
    const sb = supabaseBrowser();
    try {
      const { data: c, error: e1 } = await sb.from("stock_counts").insert({ bin, counted_by: profile.id }).select().single();
      if (e1) throw e1;
      const { error: e2 } = await sb.from("stock_count_lines").insert(
        lines.map((p) => ({ count_id: c.id, part_id: p.id, system_qty: p.qty_on_hand, counted_qty: Number(counted[p.id]) })),
      );
      if (e2) throw e2;
      const { data: n, error: e3 } = await sb.rpc("post_stock_count", { p_count_id: c.id });
      if (e3) throw e3;
      setToast({ msg: `Count posted · ${n} part${n === 1 ? "" : "s"} adjusted`, ok: true });
      loadBin();
    } catch (e) {
      setToast({ msg: errMsg(e), ok: false });
    }
    setBusy(false);
  }

  return (
    <div>
      <PageHeader title="Stock count" subtitle="Count a shelf, see the gap against the records, then post the adjustment" />
      <div className="card mb-4 flex gap-2 p-3">
        <input
          className="input"
          list="bins"
          placeholder="Bin, e.g. A1-3"
          value={bin}
          onChange={(e) => setBin(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && loadBin()}
        />
        <datalist id="bins">
          {bins.map((b) => (
            <option key={b} value={b} />
          ))}
        </datalist>
        <button className="btn-primary" onClick={loadBin}>
          <Search className="size-4" /> Load
        </button>
      </div>

      {parts === null ? (
        <Empty icon={ClipboardCheck} title="Pick a bin to start counting" />
      ) : parts.length === 0 ? (
        <Empty title="No parts in that bin" />
      ) : (
        <>
          <div className="card divide-y divide-slate-100">
            {parts.map((p) => {
              const v = counted[p.id];
              const diff = v !== undefined && v !== "" ? Number(v) - p.qty_on_hand : null;
              return (
                <div key={p.id} className="flex items-center gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{p.description ?? p.code}</div>
                    <div className="font-mono text-xs text-slate-500">
                      {p.code} · bin {p.bin}
                    </div>
                  </div>
                  <div className="text-right text-xs text-slate-500">
                    System
                    <div className="text-base font-semibold text-slate-800 tabular-nums">{p.qty_unknown ? "?" : p.qty_on_hand}</div>
                  </div>
                  <input
                    className="w-20 rounded-lg border border-slate-300 px-2 py-2 text-center tabular-nums"
                    inputMode="numeric"
                    placeholder="Count"
                    value={v ?? ""}
                    onChange={(e) => setCounted({ ...counted, [p.id]: e.target.value.replace(/\D/g, "") })}
                  />
                  <div
                    className={cn(
                      "w-12 text-right text-sm font-bold tabular-nums",
                      diff === null ? "text-slate-300" : diff === 0 ? "text-emerald-600" : "text-red-600",
                    )}
                  >
                    {diff === null ? "—" : diff > 0 ? `+${diff}` : diff}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm text-slate-600">
              {lines.length} counted · <b className={gaps.length ? "text-red-600" : "text-emerald-600"}>{gaps.length} gaps</b>
            </span>
            <button className="btn-primary" onClick={post} disabled={busy || !lines.length}>
              {busy && <Loader2 className="size-4 animate-spin" />} Post count
            </button>
          </div>
        </>
      )}
      <Toast msg={toast?.msg ?? null} kind={toast?.ok === false ? "err" : "ok"} onDone={() => setToast(null)} />
    </div>
  );
}
