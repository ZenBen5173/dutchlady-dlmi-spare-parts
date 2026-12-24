"use client";
import { useMemo, useState } from "react";
import { Loader2, Mic, Minus, Plus, Square } from "lucide-react";
import { useTakeEnv } from "./TakeEnv";
import { REASONS } from "@/lib/chatParser";
import { boxRef, splitTake, type Box, type Take, type TakePart } from "@/lib/boxes";
import { readHeard } from "@/lib/heard";
import { useSpeech } from "@/lib/useSpeech";
import { cn } from "@/lib/utils";

/** How many, and why. Speaking fills in whatever was said; everything can still be changed by hand. */
export function AmountStep({ part, boxes, box, busy, onTake }: { part: TakePart; boxes: Box[]; box: Box | null; busy: boolean; onTake: (t: Omit<Take, "part" | "boxId">) => void }) {
  const { machines, stations } = useTakeEnv();
  const max = part.qty_on_hand;
  const [qty, setQty] = useState(1);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [machineId, setMachineId] = useState(part.machine_id);
  const [stationId, setStationId] = useState(part.station_id);
  const set = (n: number) => setQty(Math.max(0, Math.min(max, n)));
  const split = useMemo(() => splitTake(boxes, box?.id ?? null, qty), [boxes, box, qty]);

  const speech = useSpeech({
    onWords: setNote,
    onDone: (said) => {
      const h = readHeard(said, machines, stations);
      if (h.qty !== null) set(h.qty);
      if (h.reason) setReason(h.reason);
      if (h.machineId !== null) {
        setMachineId(h.machineId);
        setStationId(h.stationId);
      } else if (h.stationId !== null) setStationId(h.stationId);
    },
  });

  const round = "grid size-14 shrink-0 place-items-center rounded-xl border border-border bg-card shadow-xs transition-colors hover:bg-muted active:scale-95 disabled:opacity-40";
  const missing = qty < 1 ? "Set how many" : !reason ? "Pick a reason" : null;

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (!missing && !busy) onTake({ qty, machineId, stationId, reason, note: note.trim() });
      }}
    >
      <div>
        <label htmlFor="take-qty" className="mb-2 block text-center text-base font-semibold">
          How many?
        </label>
        <div className="mx-auto flex max-w-xs items-center gap-3">
          <button type="button" className={round} onClick={() => set(qty - 1)} disabled={qty <= 1} aria-label="One less">
            <Minus className="size-6" />
          </button>
          <input
            id="take-qty"
            inputMode="numeric"
            autoComplete="off"
            value={qty || ""}
            placeholder="0"
            onFocus={(e) => e.target.select()}
            onChange={(e) => set(Number(e.target.value.replace(/\D/g, "").slice(0, 6)))}
            className="h-16 min-w-0 flex-1 rounded-xl border-2 border-input bg-card text-center text-4xl font-bold tabular-nums outline-none transition-colors placeholder:text-muted-foreground/40 focus:border-primary"
          />
          <button type="button" className={round} onClick={() => set(qty + 1)} disabled={qty >= max} aria-label="One more">
            <Plus className="size-6" />
          </button>
        </div>
        <p className="mt-2 text-center text-sm text-muted-foreground" aria-live="polite">
          {split.length > 1 ? (
            <b className="font-semibold text-amber-800">{split.map((s) => `${s.qty} from ${boxRef(s.box.id)}`).join(", then ")}</b>
          ) : (
            `${max - qty} ${part.unit} left after this`
          )}
        </p>
      </div>

      <fieldset>
        <legend className="mb-2 text-base font-semibold">Why?</legend>
        <div className="relative">
          <textarea
            className={cn("input min-h-20 pr-16 text-base", speech.listening && "border-red-300")}
            aria-label="What happened"
            placeholder={speech.supported ? "Tap the mic and say it: “2 for the filler, seal is leaking”" : "What happened? (optional)"}
            value={note}
            readOnly={speech.listening}
            maxLength={300}
            onChange={(e) => setNote(e.target.value)}
          />
          {speech.supported && (
            <button
              type="button"
              onClick={speech.listening ? speech.stop : speech.start}
              aria-label={speech.listening ? "Stop listening" : "Say it"}
              className={cn("absolute top-3 right-3 grid size-11 place-items-center rounded-full text-white transition-colors", speech.listening ? "bg-red-600" : "bg-primary hover:bg-brand-600")}
            >
              {speech.listening && <span className="absolute inset-0 animate-ping rounded-full ring-2 ring-red-400" />}
              {speech.listening ? <Square className="size-4 fill-current" /> : <Mic className="size-5" />}
            </button>
          )}
        </div>
        {speech.error && (
          <p role="alert" className="mt-1 text-sm text-red-700">
            {speech.error}
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          {REASONS.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={reason === r}
              onClick={() => setReason(r)}
              className={cn("min-h-11 rounded-full border px-4 text-sm font-medium transition-colors active:scale-[0.98]", reason === r ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:border-primary")}
            >
              {r}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        <label>
          <span className="label">Machine</span>
          <select
            className="input h-11"
            value={machineId ?? ""}
            onChange={(e) => {
              setMachineId(e.target.value ? Number(e.target.value) : null);
              setStationId(null);
            }}
          >
            <option value="">Not sure</option>
            {machines.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">Station</span>
          <select className="input h-11" value={stationId ?? ""} onChange={(e) => setStationId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Not sure</option>
            {stations
              .filter((s) => machineId === null || s.machine_id === machineId)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
        </label>
      </div>

      <button className="btn-primary h-14 w-full text-base" disabled={!!missing || busy || speech.listening}>
        {busy && <Loader2 className="size-5 animate-spin" />}
        {missing ?? `Take ${qty} ${part.unit}`}
      </button>
    </form>
  );
}
