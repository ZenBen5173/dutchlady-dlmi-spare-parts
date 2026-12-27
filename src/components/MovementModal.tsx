"use client";
import { useEffect, useMemo, useState } from "react";
import { Check, Loader2, Mic, Minus, Plus, Square } from "lucide-react";
import { Modal } from "./ui";
import { REASONS, parseChat } from "@/lib/chatParser";
import { useSpeech } from "@/lib/useSpeech";
import { useApp } from "./AppProvider";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Part } from "@/lib/types";
import { cn, errMsg } from "@/lib/utils";



export function MovementModal({
  open,
  onClose,
  parts,
  initialType = "take",
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  parts: Part[];
  initialType?: "take" | "return";
  onDone: (msg: string, ok: boolean) => void;
}) {
  const { machines, stations } = useApp();
  const [type, setType] = useState<"take" | "return">(initialType);
  const [qty, setQty] = useState<Record<number, number>>({});
  const [quick, setQuick] = useState(true);
  const [machineId, setMachineId] = useState<number | "">("");
  const [stationId, setStationId] = useState<number | "">("");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // lines already saved: when a later line fails, trying again must not take these twice
  const [saved, setSaved] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!open) return;
    setType(initialType);
    setQty(Object.fromEntries(parts.map((p) => [p.id, 1])));
    setQuick(true);
    const first = parts[0];
    setMachineId(first?.machine_id ?? "");
    setStationId(first?.station_id ?? "");
    setReason("");
    setNote("");
    setError(null);
    setSaved(new Set());
    // only when it opens: the parts are new objects after each saved line
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // say it instead of filling it in: "took 2 for A3S breakdown" sets take, 2, the machine and the reason
  const [heard, setHeard] = useState("");
  const speech = useSpeech({
    onWords: setHeard,
    onDone: (said) => {
      const d = parseChat(said, machines, stations);
      setType(d.type);
      if (/\d|one|two|three|four|five|six|satu|dua|tiga|empat|lima/i.test(said)) setQty(Object.fromEntries(parts.map((p) => [p.id, d.qty])));
      if (d.machineId != null) setMachineId(d.machineId);
      if (d.stationId != null) setStationId(d.stationId);
      if (d.reason) setReason(d.reason);
      if (d.machineId != null || d.reason) setQuick(false);
      const left = d.query.replace(/\bpcs?\b/gi, "").trim();
      if (left) setNote(left);
    },
  });
  useEffect(() => {
    if (!open) setHeard("");
  }, [open]);

  const stationOptions = useMemo(
    () => stations.filter((s) => machineId === "" || s.machine_id === machineId),
    [stations, machineId],
  );

  // a return is logged in full at once: only a take can be finished later
  const grab = type === "take" && quick;

  async function submit() {
    setBusy(true);
    setError(null);
    const sb = supabaseBrowser();
    const done = new Set(saved);
    for (const p of parts) {
      const q = qty[p.id] ?? 0;
      if (q <= 0 || done.has(p.id)) continue;
      const { error } = await sb.rpc("record_movement", {
        p_part_id: p.id,
        p_type: type,
        p_qty: q,
        p_machine_id: grab || machineId === "" ? null : machineId,
        p_station_id: grab || stationId === "" ? null : stationId,
        p_reason: grab ? null : reason || null,
        p_note: note || null,
        p_pending: grab,
      });
      if (error) {
        setBusy(false);
        setError(`${p.code}: ${errMsg(error)}`);
        return;
      }
      done.add(p.id);
      setSaved(new Set(done));
    }
    setBusy(false);
    onClose();
    const verb = type === "take" ? "Took" : "Returned";
    onDone(
      `${verb} ${done.size} part${done.size === 1 ? "" : "s"}${grab ? " · finish the details in My logs" : ""}`,
      true,
    );
  }

  return (
    <Modal open={open} onClose={onClose} title={parts.length > 1 ? `${parts.length} parts selected` : "Update stock"}>
      {speech.supported && (
        <button
          type="button"
          onClick={speech.listening ? speech.stop : speech.start}
          className={cn(
            "mb-3 flex w-full items-center gap-2.5 rounded-xl border border-dashed px-3 py-2 text-left text-sm",
            speech.listening ? "border-red-300 bg-red-50 text-red-700" : "border-slate-300 text-slate-600 hover:bg-slate-50",
          )}
        >
          {speech.listening ? <Square className="size-4 shrink-0 fill-current" /> : <Mic className="size-4 shrink-0" />}
          <span className="min-w-0 flex-1 truncate">
            {speech.listening ? heard || "Listening…" : heard ? `Heard: “${heard}”` : "Say it instead, e.g. “took 2 for A3S breakdown”"}
          </span>
        </button>
      )}
      {speech.error && <p className="-mt-2 mb-3 text-xs text-red-600">{speech.error}</p>}

      <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
        {(["take", "return"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setType(t)}
            disabled={saved.size > 0}
            className={cn(
              "rounded-lg py-2 text-sm font-semibold",
              type === t ? "bg-card shadow-sm" : "text-slate-500",
            )}
          >
            {t === "take" ? "Take out (−)" : "Return (+)"}
          </button>
        ))}
      </div>

      <div className="mb-4 space-y-2">
        {parts.map((p) => {
          const q = qty[p.id] ?? 1;
          const after = type === "take" ? p.qty_on_hand - q : p.qty_on_hand + q;
          const done = saved.has(p.id);
          return (
            <div key={p.id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold">{p.description ?? p.code}</div>
                <div className="text-xs text-slate-500">{p.code}</div>
                {!done && (
                  <div className={cn("text-xs", after < 0 ? "text-red-600" : "text-slate-500")}>
                    {p.qty_on_hand} → <b>{after}</b> {p.unit}
                  </div>
                )}
              </div>
              {done && (
                <span className="flex items-center gap-1 text-sm font-medium text-emerald-700">
                  <Check className="size-4" /> {q} {type === "take" ? "taken" : "returned"}
                </span>
              )}
              <div className={cn("flex items-center gap-1", done && "hidden")}>
                <button
                  className="grid size-9 place-items-center rounded-lg border border-slate-300"
                  onClick={() => setQty({ ...qty, [p.id]: Math.max(0, q - 1) })}
                  aria-label="Less"
                >
                  <Minus className="size-4" />
                </button>
                <input
                  className="w-12 rounded-lg border border-slate-300 py-1.5 text-center text-sm tabular-nums"
                  inputMode="numeric"
                  value={q}
                  onChange={(e) => setQty({ ...qty, [p.id]: Math.max(0, parseInt(e.target.value || "0", 10)) })}
                />
                <button
                  className="grid size-9 place-items-center rounded-lg border border-slate-300"
                  onClick={() => setQty({ ...qty, [p.id]: q + 1 })}
                  aria-label="More"
                >
                  <Plus className="size-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {type === "take" && (
        <label className="mb-3 flex items-start gap-3 rounded-xl bg-brand-50 p-3 text-sm">
          <input type="checkbox" className="mt-0.5 size-4" checked={quick} onChange={(e) => setQuick(e.target.checked)} />
          <span>
            <b>Quick grab</b> — log it now, add machine, station and reason later from <i>My logs</i>.
          </span>
        </label>
      )}

      {!grab && (
        <div className="mb-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">Machine</label>
            <select
              className="input"
              value={machineId}
              onChange={(e) => {
                setMachineId(e.target.value ? Number(e.target.value) : "");
                setStationId("");
              }}
            >
              <option value="">—</option>
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Station</label>
            <select
              className="input"
              value={stationId}
              onChange={(e) => setStationId(e.target.value ? Number(e.target.value) : "")}
            >
              <option value="">—</option>
              {stationOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="label">Reason</label>
            <select className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
              <option value="">—</option>
              {REASONS.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </div>
        </div>
      )}
      <div className="mb-4">
        <label className="label">Note (optional)</label>
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. jaw system, line 2" />
      </div>

      {error && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <button className="btn-primary w-full" onClick={submit} disabled={busy}>
        {busy && <Loader2 className="size-4 animate-spin" />}
        Confirm {type === "take" ? "withdrawal" : "return"}
      </button>
    </Modal>
  );
}
