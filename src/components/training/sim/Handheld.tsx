"use client";
import { useMemo, useState } from "react";
import { ArrowLeft, BatteryFull, Check, MapPin, Minus, Plus, ScanLine, Search, Signal, TriangleAlert } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { tween } from "@/lib/motion";
import { MACHINES, REASONS, bearing, findParts, type Run, type Scenario } from "@/lib/training/pick";
import { cn } from "@/lib/utils";

/** The storekeeper's handheld: search for a part, see its shelf, and record what was taken. */
export function Handheld({
  s, run, notice, first, onChoose, onLog, className,
}: {
  s: Scenario;
  run: Run;
  /** what the last scan said */
  notice: { text: string; ok: boolean } | null;
  /** guided run: what still has to be done before searching makes sense */
  first?: { title: string; hint: string } | null;
  onChoose: (code: string | null) => void;
  onLog: (l: { qty: number; machine: string; reason: string }) => void;
  className?: string;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const { list: found, machine } = useMemo(() => findParts(q), [q]);
  const part = open ? bearing(open) : null;
  const stock = (code: string) => s.boxes.filter((b) => b.code === code && !run.aside.includes(b.id)).reduce((n, b) => n + b.pcs, 0);
  const screen = run.logged ? "saved" : run.taken ? "record" : part ? "part" : "search";

  return (
    <section aria-label="Handheld" className={cn("rounded-[2rem] bg-[#1b1d21] p-2.5 shadow-[0_24px_60px_-12px_rgb(0_0_0/0.65),inset_0_0_0_1.5px_#3a3e45,inset_0_2px_3px_rgb(255_255_255/0.18)]", className)}>
      <div className="mb-1.5 flex items-center justify-center gap-2" aria-hidden>
        <span className="h-1 w-12 rounded-full bg-black shadow-[inset_0_1px_1px_#000]" />
        <span className="size-1.5 rounded-full bg-[#0d1b33] ring-1 ring-[#2c3340]" />
      </div>
      <div className="light flex h-[calc(100%-2.6rem)] flex-col overflow-hidden rounded-[1.1rem] bg-white text-[#1c2024]">
        <div className="flex items-center justify-between bg-[#123a6b] px-3 py-1 text-xs text-white" aria-hidden>
          <span>Spare parts</span>
          <span className="flex items-center gap-1">
            <Signal className="size-3" />
            <BatteryFull className="size-3.5" />
          </span>
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={screen + open} initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10, transition: { duration: 0.1 } }} transition={tween("fast")} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
            {screen === "search" && (
              <>
                {first && (
                  <div className="mb-3 rounded-lg bg-[#123a6b] px-3 py-2.5 text-white">
                    <p className="text-xs text-white/85">Do this first</p>
                    <p className="font-semibold">{first.title}</p>
                    <p className="text-white/90">{first.hint}</p>
                  </div>
                )}
                <label className="relative block">
                  <Search className="absolute top-3 left-3 size-4 text-[#60646c]" />
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Code, size or machine" aria-label="Search by code, size or machine" autoComplete="off" className="h-10 w-full rounded-lg border border-[#d9d9e0] bg-white pr-3 pl-9 text-sm outline-none focus:border-[#3e63dd] focus:ring-3 focus:ring-[#3e63dd]/20" />
                </label>
                {machine && found.length > 1 && (
                  <p className="mt-3 rounded-lg bg-[#edf2fe] px-3 py-2.5" role="status">
                    <b className="font-semibold">{found.length} bearings fit the {machine}.</b> Measure the old one on the bench to know which.
                  </p>
                )}
                <div className={cn("mt-3 mb-1 grid grid-cols-[1fr_auto] px-2 text-xs text-[#60646c]", !found.length && "hidden")}>
                  <span>Bearing</span>
                  <span>Hole x outside x width</span>
                </div>
                <ul>
                  {found.map((b) => (
                    <li key={b.code}>
                      <button type="button" onClick={() => { setOpen(b.code); onChoose(b.code); }} className="grid min-h-10 w-full grid-cols-[1fr_auto] items-center rounded-lg px-2 text-left transition-colors hover:bg-[#edf2fe] focus-visible:bg-[#edf2fe] focus-visible:outline-none active:bg-[#d2deff]">
                        <span className="font-semibold">{b.code}</span>
                        <span className="text-[#60646c] tabular-nums">
                          {b.bore} x {b.outer} x {b.width}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                {!found.length && (
                  <div className="px-2 py-6 text-center">
                    <p className="font-semibold">Nothing found</p>
                    <p className="mt-1 text-[#60646c]">Measure the old bearing on the bench, then type its sizes, like 20 47.</p>
                    <button type="button" onClick={() => setQ("")} className="mt-3 min-h-10 rounded-lg border border-[#d9d9e0] px-4 font-medium transition-colors hover:border-[#3e63dd]">
                      Show all bearings
                    </button>
                  </div>
                )}
              </>
            )}

            {screen === "part" && part && (
              <>
                <button type="button" onClick={() => { setOpen(null); onChoose(null); }} className="-ml-1 flex min-h-8 items-center gap-1 rounded-md px-1 text-[#60646c] hover:text-[#1c2024]">
                  <ArrowLeft className="size-4" /> Search
                </button>
                <p className="mt-1 text-lg font-semibold">{part.code}</p>
                <p className="text-[#60646c]">
                  {part.bore} x {part.outer} x {part.width} mm, {part.seal === "2RS" ? "rubber seals" : "metal shields"}
                </p>
                <div className="mt-3 rounded-xl bg-[#123a6b] p-3 text-center text-white">
                  <p className="flex items-center justify-center gap-1 text-xs text-white/85">
                    <MapPin className="size-3.5" /> Shelf
                  </p>
                  <p className="text-4xl font-semibold tracking-tight">{part.bin}</p>
                  <p className="text-xs text-white/85">{stock(part.code)} in stock</p>
                </div>
                <p className={cn("mt-3 flex items-start gap-2 rounded-lg px-3 py-2.5 font-medium", !notice ? "bg-[#f0f0f3] text-[#1c2024]" : notice.ok ? "bg-[#e9f6e9] text-[#203c25]" : "bg-[#feebec] text-[#641723]")} role="status">
                  {!notice ? <ScanLine className="size-4 shrink-0 translate-y-0.5" /> : notice.ok ? <Check className="size-4 shrink-0 translate-y-0.5" /> : <TriangleAlert className="size-4 shrink-0 translate-y-0.5" />}
                  {notice?.text ?? "Go there and scan the shelf label."}
                </p>
              </>
            )}

            {screen === "record" && <Record code={s.boxes.find((b) => b.id === run.taken!.box)!.code} box={run.taken!.box} onLog={onLog} />}

            {screen === "saved" && (
              <div className="flex h-full flex-col items-center justify-center py-8 text-center">
                <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 320, damping: 18 }} className="grid size-14 place-items-center rounded-full bg-[#2a7e3b] text-white">
                  <Check className="size-8" />
                </motion.span>
                <p className="mt-3 text-base font-semibold">Recorded</p>
                <p className="mt-1 text-[#60646c]">
                  {run.logged!.qty} pcs for the {run.logged!.machine}
                </p>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="mt-2 flex justify-center" aria-hidden>
        <span className="h-3 w-16 rounded-full bg-[#e9a90f] shadow-[inset_0_-2px_2px_rgb(0_0_0/0.35),inset_0_1px_1px_rgb(255_255_255/0.5)]" />
      </div>
    </section>
  );
}

function Record({ code, box, onLog }: { code: string; box: string; onLog: (l: { qty: number; machine: string; reason: string }) => void }) {
  const [qty, setQty] = useState(1);
  const [machine, setMachine] = useState("");
  const [reason, setReason] = useState("");
  const missing = !machine ? "Pick the machine" : !reason ? "Pick a reason" : null;
  const pick = (on: boolean) => cn("min-h-9 rounded-lg border px-3 text-left font-medium transition-colors active:scale-[0.98]", on ? "border-[#3e63dd] bg-[#3e63dd] text-white" : "border-[#d9d9e0] hover:border-[#3e63dd]");
  const step = "grid size-10 place-items-center rounded-lg border border-[#d9d9e0] transition-colors hover:bg-[#f0f0f3] active:scale-95 disabled:opacity-40";
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!missing) onLog({ qty, machine, reason });
      }}
    >
      <p className="font-semibold">Record what you took</p>
      <p className="text-[#60646c]">
        {code}, box {box}
      </p>
      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="font-medium">How many</span>
        <span className="flex items-center gap-2">
          <button type="button" className={step} onClick={() => setQty(qty - 1)} disabled={qty <= 1} aria-label="One less">
            <Minus className="size-4" />
          </button>
          <output className="w-7 text-center text-lg font-semibold tabular-nums">{qty}</output>
          <button type="button" className={step} onClick={() => setQty(qty + 1)} disabled={qty >= 9} aria-label="One more">
            <Plus className="size-4" />
          </button>
        </span>
      </div>
      <fieldset className="mt-3">
        <legend className="mb-1.5 font-medium">Machine</legend>
        <div className="grid gap-1.5">
          {MACHINES.map((m) => (
            <button key={m} type="button" aria-pressed={machine === m} className={pick(machine === m)} onClick={() => setMachine(m)}>
              {m}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="mt-3">
        <legend className="mb-1.5 font-medium">Reason</legend>
        <div className="grid gap-1.5">
          {REASONS.map((m) => (
            <button key={m} type="button" aria-pressed={reason === m} className={pick(reason === m)} onClick={() => setReason(m)}>
              {m}
            </button>
          ))}
        </div>
      </fieldset>
      <button disabled={!!missing} className="mt-3 h-11 w-full rounded-lg bg-[#3e63dd] font-semibold text-white transition-colors hover:bg-[#3358d4] disabled:bg-[#e8e8ec] disabled:text-[#60646c]">
        {missing ?? "Save"}
      </button>
    </form>
  );
}
