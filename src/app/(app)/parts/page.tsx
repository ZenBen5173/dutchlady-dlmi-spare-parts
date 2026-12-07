"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckSquare, Loader2, Minus, Plus, Search, Square, X } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { MovementModal } from "@/components/MovementModal";
import { Empty, PageHeader, PartImage, StatusChip, Toast } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Part, StockStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const PAGE = 48;

export default function PartsPage() {
  const { machines, stations, machineName, stationName } = useApp();
  const [q, setQ] = useState("");
  const [machineId, setMachineId] = useState<number | "">("");
  const [stationId, setStationId] = useState<number | "">("");
  const [status, setStatus] = useState<StockStatus | "">("");
  const [bin, setBin] = useState(() => (typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("bin") ?? "")));
  const [parts, setParts] = useState<Part[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Map<number, Part>>(new Map());
  const [modal, setModal] = useState<{ parts: Part[]; type: "take" | "return" } | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const reqId = useRef(0);

  const load = useCallback(
    async (offset = 0) => {
      const id = ++reqId.current;
      setLoading(true);
      let query = supabaseBrowser()
        .from("parts")
        .select("*", { count: "exact" })
        .eq("active", true)
        .order("qty_on_hand", { ascending: true })
        .order("code")
        .range(offset, offset + PAGE - 1);
      const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
      for (const t of terms) query = query.ilike("search_text", `%${t.replace(/[%_]/g, "")}%`);
      if (machineId !== "") query = query.eq("machine_id", machineId);
      if (stationId !== "") query = query.eq("station_id", stationId);
      if (status) query = query.eq("stock_status", status);
      if (bin.trim()) query = query.ilike("bin", `${bin.trim().replace(/[%_]/g, "")}%`);
      const { data, count } = await query;
      if (id !== reqId.current) return;
      setParts((prev) => (offset === 0 ? (data ?? []) : [...prev, ...(data ?? [])]));
      setTotal(count ?? 0);
      setLoading(false);
    },
    [q, machineId, stationId, status, bin],
  );

  useEffect(() => {
    const t = setTimeout(() => load(0), 250);
    return () => clearTimeout(t);
  }, [load]);

  // live stock: patch cards when any part changes
  useEffect(() => {
    const sb = supabaseBrowser();
    const ch = sb
      .channel("parts-live")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "parts" }, (payload) => {
        const np = payload.new as Part;
        setParts((prev) => prev.map((p) => (p.id === np.id ? { ...p, ...np } : p)));
        setSelected((prev) => (prev.has(np.id) ? new Map(prev).set(np.id, { ...prev.get(np.id)!, ...np }) : prev));
      })
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, []);

  const stationOptions = useMemo(
    () => stations.filter((s) => machineId === "" || s.machine_id === machineId),
    [stations, machineId],
  );

  function toggle(p: Part) {
    const next = new Map(selected);
    if (next.has(p.id)) next.delete(p.id);
    else next.set(p.id, p);
    setSelected(next);
  }

  const clearFilters = () => {
    setQ("");
    setMachineId("");
    setStationId("");
    setStatus("");
    setBin("");
  };
  const hasFilters = q || machineId !== "" || stationId !== "" || status || bin;

  return (
    <div>
      <PageHeader
        title="Parts"
        subtitle={loading && parts.length === 0 ? "Loading…" : `${total.toLocaleString()} parts`}
        actions={
          <button
            className={selectMode ? "btn-primary" : "btn-secondary"}
            onClick={() => {
              setSelectMode(!selectMode);
              setSelected(new Map());
            }}
          >
            <CheckSquare className="size-4" /> {selectMode ? "Done selecting" : "Select several"}
          </button>
        }
      />

      <div className="card mb-4 p-3">
        <div className="relative mb-2">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input
            className="input pl-9"
            placeholder="Search any code, maker number or words (e.g. bearing 6204, OMRON, A1-3)"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoFocus
          />
        </div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
          <select
            className="input"
            value={machineId}
            onChange={(e) => {
              setMachineId(e.target.value ? Number(e.target.value) : "");
              setStationId("");
            }}
          >
            <option value="">All machines</option>
            {machines.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          <select className="input" value={stationId} onChange={(e) => setStationId(e.target.value ? Number(e.target.value) : "")}>
            <option value="">All stations</option>
            {stationOptions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value as StockStatus | "")}>
            <option value="">Any stock level</option>
            <option value="out">Out of stock (0)</option>
            <option value="risk">High risk (1)</option>
            <option value="ok">In stock</option>
            <option value="unknown">Qty unknown (count needed)</option>
          </select>
          <input className="input" placeholder="Bin (e.g. A1)" value={bin} onChange={(e) => setBin(e.target.value)} aria-label="Bin" />
          {hasFilters ? (
            <button className="btn-secondary" onClick={clearFilters}>
              <X className="size-4" /> Clear
            </button>
          ) : (
            <div />
          )}
        </div>
      </div>

      {!loading && parts.length === 0 ? (
        <Empty title="No parts found" text="Try another code, fewer words, or clear the filters." />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {parts.map((p) => {
            const isSel = selected.has(p.id);
            return (
              <div
                key={p.id}
                className={cn("card flex min-w-0 gap-3 p-3 transition", isSel && "ring-2 ring-brand-500")}
                onClick={selectMode ? () => toggle(p) : undefined}
              >
                <PartImage path={p.image_path} className="size-16 sm:size-20" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex items-start gap-2">
                    <Link
                      href={`/parts/${p.id}`}
                      className="min-w-0 flex-1"
                      onClick={(e) => selectMode && e.preventDefault()}
                    >
                      <div className="line-clamp-2 text-sm leading-snug font-semibold">{p.description ?? "(no description)"}</div>
                      <div className="truncate font-mono text-xs text-slate-500">{p.code}</div>
                    </Link>
                    {selectMode &&
                      (isSel ? <CheckSquare className="size-5 shrink-0 text-brand-600" /> : <Square className="size-5 shrink-0 text-slate-300" />)}
                  </div>
                  <div className="mt-1 truncate text-xs text-slate-500">
                    Bin <b className="text-slate-700">{p.bin ?? "—"}</b> · {machineName(p.machine_id)}
                    {p.station_id ? ` · ${stationName(p.station_id)}` : ""}
                  </div>
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2">
                    <StatusChip status={p.stock_status} qty={p.qty_on_hand} />
                    {!selectMode && (
                      <div className="ml-auto flex gap-1">
                        <button
                          className="grid size-9 place-items-center rounded-lg border border-slate-300 hover:bg-slate-50 disabled:opacity-40"
                          disabled={p.qty_on_hand <= 0 || p.qty_unknown}
                          onClick={() => setModal({ parts: [p], type: "take" })}
                          aria-label={`Take ${p.code}`}
                        >
                          <Minus className="size-4" />
                        </button>
                        <button
                          className="grid size-9 place-items-center rounded-lg border border-slate-300 hover:bg-slate-50"
                          onClick={() => setModal({ parts: [p], type: "return" })}
                          aria-label={`Return ${p.code}`}
                        >
                          <Plus className="size-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {parts.length < total && (
        <div className="mt-4 flex justify-center">
          <button className="btn-secondary" onClick={() => load(parts.length)} disabled={loading}>
            {loading && <Loader2 className="size-4 animate-spin" />} Show more ({total - parts.length} left)
          </button>
        </div>
      )}

      {selectMode && selected.size > 0 && (
        <div className="fixed inset-x-0 bottom-16 z-30 flex justify-center px-4 md:bottom-6">
          <div className="card flex items-center gap-3 px-4 py-3 shadow-lg">
            <span className="text-sm font-semibold">{selected.size} selected</span>
            <button className="btn-primary" onClick={() => setModal({ parts: [...selected.values()], type: "take" })}>
              Take out
            </button>
            <button className="btn-secondary" onClick={() => setModal({ parts: [...selected.values()], type: "return" })}>
              Return
            </button>
          </div>
        </div>
      )}

      <MovementModal
        open={!!modal}
        onClose={() => setModal(null)}
        parts={modal?.parts ?? []}
        initialType={modal?.type}
        onDone={(msg, ok) => {
          setToast({ msg, ok });
          setSelected(new Map());
          setSelectMode(false);
        }}
      />
      <Toast msg={toast?.msg ?? null} kind={toast?.ok === false ? "err" : "ok"} onDone={() => setToast(null)} />
    </div>
  );
}
