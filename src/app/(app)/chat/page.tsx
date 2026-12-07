"use client";
import { useEffect, useRef, useState } from "react";
import { Bot, Check, Loader2, Send, X } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { PageHeader, PartImage } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import { REASONS, parseChat, type ChatDraft } from "@/lib/chatParser";
import { cn, errMsg } from "@/lib/utils";

interface Candidate {
  id: number;
  code: string;
  description: string | null;
  qty_on_hand: number;
  qty_unknown: boolean;
  machine_id: number | null;
  station_id: number | null;
  image_path: string | null;
  score: number;
}

type Msg =
  | { id: number; from: "me"; text: string }
  | { id: number; from: "bot"; text: string; tone?: "ok" | "err" }
  | { id: number; from: "draft"; draft: ChatDraft; candidates: Candidate[]; pick: number | null; state: "open" | "saving" | "done" | "cancelled" };

const EXAMPLES = ["took 2 bearing 6204 for A3S breakdown", "used 1 x o-ring 85 for SA30 planned maintenance", "returned 1 unused proximity sensor"];

export default function ChatPage() {
  const { machines, stations, machineName, stationName } = useApp();
  const [msgs, setMsgs] = useState<Msg[]>([
    {
      id: 0,
      from: "bot",
      text: "Tell me what you took or returned, like you would in a WhatsApp message. I will find the part and you confirm.",
    },
  ]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs]);

  type NewMsg = Msg extends infer T ? (T extends Msg ? Omit<T, "id"> : never) : never;
  const push = (m: NewMsg) => {
    const id = nextId.current++;
    setMsgs((prev) => [...prev, { ...m, id } as Msg]);
    return id;
  };
  const update = (id: number, patch: Partial<Msg>) => setMsgs((prev) => prev.map((m) => (m.id === id ? ({ ...m, ...patch } as Msg) : m)));

  async function send(input = text) {
    const t = input.trim();
    if (!t || busy) return;
    setText("");
    push({ from: "me", text: t });
    const draft = parseChat(t, machines, stations);
    if (!draft.query) {
      push({ from: "bot", text: "Which part was it? Give me a code or a few words, e.g. “bearing 6204”.", tone: "err" });
      return;
    }
    setBusy(true);
    const { data, error } = await supabaseBrowser().rpc("search_parts_fuzzy", { q: draft.query, lim: 5 });
    setBusy(false);
    if (error) return push({ from: "bot", text: errMsg(error), tone: "err" });
    const candidates = (data as Candidate[]) ?? [];
    if (!candidates.length) return push({ from: "bot", text: `I could not find a part matching “${draft.query}”. Try the code on the label.`, tone: "err" });
    // prefer a candidate on the machine that was mentioned
    const best = draft.machineId ? (candidates.find((c) => c.machine_id === draft.machineId) ?? candidates[0]) : candidates[0];
    push({
      from: "draft",
      draft: {
        ...draft,
        machineId: draft.machineId ?? best.machine_id,
        stationId: draft.stationId ?? (draft.machineId == null || draft.machineId === best.machine_id ? best.station_id : null),
      },
      candidates,
      pick: best.id,
      state: "open",
    });
  }

  async function confirm(m: Extract<Msg, { from: "draft" }>) {
    const part = m.candidates.find((c) => c.id === m.pick);
    if (!part) return;
    update(m.id, { state: "saving" });
    const { error } = await supabaseBrowser().rpc("record_movement", {
      p_part_id: part.id,
      p_type: m.draft.type,
      p_qty: m.draft.qty,
      p_machine_id: m.draft.machineId,
      p_station_id: m.draft.stationId,
      p_reason: m.draft.reason,
      p_source: "chat",
    });
    if (error) {
      update(m.id, { state: "open" });
      push({ from: "bot", text: errMsg(error), tone: "err" });
      return;
    }
    update(m.id, { state: "done" });
    const left = m.draft.type === "take" ? part.qty_on_hand - m.draft.qty : part.qty_on_hand + m.draft.qty;
    push({
      from: "bot",
      tone: "ok",
      text: `Logged: ${m.draft.type === "take" ? "took" : "returned"} ${m.draft.qty} × ${part.description ?? part.code}. ${left} left in stock.${
        left <= 1 && m.draft.type === "take" ? " The storekeeper has been alerted to restock." : ""
      }`,
    });
  }

  return (
    <div className="flex h-[calc(100dvh-9rem)] flex-col md:h-[calc(100dvh-7rem)]">
      <PageHeader title="Quick log by chat" subtitle="Type it like a message. Nothing is saved until you confirm." />
      <div className="card flex-1 space-y-3 overflow-y-auto p-3">
        {msgs.map((m) =>
          m.from === "me" ? (
            <div key={m.id} className="flex justify-end">
              <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-brand-600 px-3 py-2 text-sm text-white">{m.text}</div>
            </div>
          ) : m.from === "bot" ? (
            <div key={m.id} className="flex gap-2">
              <div className="grid size-7 shrink-0 place-items-center rounded-full bg-slate-100">
                <Bot className="size-4 text-slate-500" />
              </div>
              <div
                className={cn(
                  "max-w-[85%] rounded-2xl rounded-bl-sm px-3 py-2 text-sm",
                  m.tone === "err" ? "bg-red-50 text-red-800" : m.tone === "ok" ? "bg-emerald-50 text-emerald-900" : "bg-slate-100",
                )}
              >
                {m.text}
              </div>
            </div>
          ) : (
            <DraftCard
              key={m.id}
              m={m}
              machineName={machineName}
              stationName={stationName}
              machines={machines}
              stations={stations}
              onChange={(patch) => update(m.id, patch)}
              onConfirm={() => confirm(m)}
            />
          ),
        )}
        {busy && <Loader2 className="size-4 animate-spin text-slate-400" />}
        <div ref={endRef} />
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {EXAMPLES.map((e) => (
          <button key={e} className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50" onClick={() => send(e)}>
            {e}
          </button>
        ))}
      </div>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <input className="input flex-1" placeholder="e.g. took 2 o-ring for A3S, leaking" value={text} onChange={(e) => setText(e.target.value)} autoFocus />
        <button className="btn-primary" disabled={!text.trim() || busy} aria-label="Send">
          <Send className="size-4" />
        </button>
      </form>
    </div>
  );
}

function DraftCard({
  m,
  machineName,
  stationName,
  machines,
  stations,
  onChange,
  onConfirm,
}: {
  m: Extract<Msg, { from: "draft" }>;
  machineName: (id: number | null) => string;
  stationName: (id: number | null) => string;
  machines: { id: number; name: string }[];
  stations: { id: number; name: string; machine_id: number | null }[];
  onChange: (patch: Partial<Msg>) => void;
  onConfirm: () => void;
}) {
  const d = m.draft;
  const set = (patch: Partial<ChatDraft>) => onChange({ draft: { ...d, ...patch } } as Partial<Msg>);
  const locked = m.state !== "open";
  const picked = m.candidates.find((c) => c.id === m.pick);

  if (m.state === "done" || m.state === "cancelled")
    return (
      <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500 sm:ml-9">
        {m.state === "done" ? "✓ Saved" : "Cancelled"}: {d.type} {d.qty} × {picked?.code} · {machineName(d.machineId)}
        {d.stationId ? ` · ${stationName(d.stationId)}` : ""}
        {d.reason ? ` · ${d.reason}` : ""}
      </div>
    );

  return (
    <div className="rounded-xl border border-brand-200 bg-white p-2.5 shadow-sm sm:ml-9 sm:p-3">
      <div className="mb-2 text-xs font-semibold text-slate-500 uppercase">Is this right?</div>
      <div className="mb-3 space-y-1.5">
        {m.candidates.map((c) => (
          <label
            key={c.id}
            className={cn(
              "flex cursor-pointer items-center gap-2 rounded-lg border p-2",
              m.pick === c.id ? "border-brand-500 bg-brand-50" : "border-slate-200",
            )}
          >
            <input type="radio" checked={m.pick === c.id} onChange={() => onChange({ pick: c.id } as Partial<Msg>)} disabled={locked} />
            <PartImage path={c.image_path} className="size-9 rounded-lg" />
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 text-sm leading-snug font-medium">{c.description}</span>
              <span className="block truncate font-mono text-xs text-slate-500">
                {c.code} · {machineName(c.machine_id)}
              </span>
              <span className={cn("block text-xs", c.qty_unknown || c.qty_on_hand === 0 ? "text-red-600" : "text-emerald-700")}>
                {c.qty_unknown ? "Quantity unknown" : `${c.qty_on_hand} in stock`}
              </span>
            </span>
          </label>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <select className="input" value={d.type} onChange={(e) => set({ type: e.target.value as ChatDraft["type"] })} disabled={locked}>
          <option value="take">Take</option>
          <option value="return">Return</option>
        </select>
        <input className="input" type="number" min={1} value={d.qty} onChange={(e) => set({ qty: Math.max(1, Number(e.target.value)) })} disabled={locked} aria-label="Quantity" />
        <select className="input" value={d.machineId ?? ""} onChange={(e) => set({ machineId: e.target.value ? Number(e.target.value) : null, stationId: null })} disabled={locked}>
          <option value="">Machine?</option>
          {machines.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        <select className="input" value={d.stationId ?? ""} onChange={(e) => set({ stationId: e.target.value ? Number(e.target.value) : null })} disabled={locked}>
          <option value="">Station?</option>
          {stations
            .filter((s) => d.machineId == null || s.machine_id === d.machineId)
            .map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
        </select>
        <select className="input col-span-2 sm:col-span-1" value={d.reason ?? ""} onChange={(e) => set({ reason: e.target.value || null })} disabled={locked}>
          <option value="">Reason?</option>
          {REASONS.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:justify-end">
        <button className="btn-secondary" onClick={() => onChange({ state: "cancelled" } as Partial<Msg>)} disabled={locked}>
          <X className="size-4" /> Cancel
        </button>
        <button className="btn-primary" onClick={onConfirm} disabled={locked || !picked}>
          {m.state === "saving" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Confirm
        </button>
      </div>
    </div>
  );
}
