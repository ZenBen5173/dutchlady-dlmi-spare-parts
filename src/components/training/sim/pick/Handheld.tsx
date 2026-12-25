"use client";
import { useMemo, useState } from "react";
import { ArrowLeft, Check, MapPin, ScanLine, Search, TriangleAlert } from "lucide-react";
import { Device, DoFirst, pickClass, saveClass, Saved, Stepper } from "../Device";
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
    <Device screen={screen + open} className={className}>
            {screen === "search" && (
              <>
                {first && <DoFirst {...first} />}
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

            {screen === "saved" && <Saved title="Recorded" text={`${run.logged!.qty} pcs for the ${run.logged!.machine}`} />}
    </Device>
  );
}

function Record({ code, box, onLog }: { code: string; box: string; onLog: (l: { qty: number; machine: string; reason: string }) => void }) {
  const [qty, setQty] = useState(1);
  const [machine, setMachine] = useState("");
  const [reason, setReason] = useState("");
  const missing = !machine ? "Pick the machine" : !reason ? "Pick a reason" : null;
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
        <Stepper value={qty} min={1} max={9} onChange={setQty} />
      </div>
      <fieldset className="mt-3">
        <legend className="mb-1.5 font-medium">Machine</legend>
        <div className="grid gap-1.5">
          {MACHINES.map((m) => (
            <button key={m} type="button" aria-pressed={machine === m} className={pickClass(machine === m)} onClick={() => setMachine(m)}>
              {m}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="mt-3">
        <legend className="mb-1.5 font-medium">Reason</legend>
        <div className="grid gap-1.5">
          {REASONS.map((m) => (
            <button key={m} type="button" aria-pressed={reason === m} className={pickClass(reason === m)} onClick={() => setReason(m)}>
              {m}
            </button>
          ))}
        </div>
      </fieldset>
      <button disabled={!!missing} className={saveClass}>
        {missing ?? "Save"}
      </button>
    </form>
  );
}
