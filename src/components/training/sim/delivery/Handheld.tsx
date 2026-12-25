"use client";
import { useState } from "react";
import { ArrowLeft, Check, ChevronRight, MapPin, QrCode } from "lucide-react";
import { Device, DoFirst, saveClass, Saved, Stepper } from "../Device";
import { goodOf, labelsOf, orderOf, sayCount, type Count, type Run, type Scenario } from "@/lib/training/delivery";
import { fmtDay, grnRef, ORDER_LABEL, orderRef } from "@/lib/orders";
import { cn } from "@/lib/utils";

const NONE: Count = { missing: 0, wrong: 0, damaged: 0 };
const KINDS: [keyof Count, string, string][] = [["missing", "Missing", "Not in the carton"], ["wrong", "Wrong part", "Another code"], ["damaged", "Damaged", "Wet, crushed or open"]];
const row = "flex min-h-12 w-full items-center gap-2 rounded-lg border border-[#d9d9e0] px-3 py-2 text-left transition-colors hover:border-[#3e63dd] hover:bg-[#f7f9ff] active:bg-[#edf2fe]";
const chip = "rounded-full px-2 py-0.5 text-xs font-medium";

/** The storekeeper's handheld: the orders on their way, the count of each line, box labels and the last step. */
export function Handheld({
  s, run, first, onOrder, onCount, onReceive, onPrint, onFinish, className,
}: {
  s: Scenario;
  run: Run;
  /** guided run: what still has to be done before the handheld is needed */
  first?: { title: string; hint: string } | null;
  onOrder: (id: number | null) => void;
  /** false: the guided run did not accept it */
  onCount: (line: number, c: Count) => boolean;
  onReceive: () => void;
  onPrint: () => void;
  onFinish: () => void;
  className?: string;
}) {
  const [line, setLine] = useState<number | null>(null);
  const order = orderOf(s, run);
  const at = order && !run.received && line !== null ? line : null;
  const screen = run.endedAt !== null ? "saved" : run.received ? "arrived" : at !== null ? "line" : order ? "order" : "orders";

  return (
    <Device screen={screen + (at ?? "")} className={className}>
      {screen === "orders" && (
        <>
          {first && <DoFirst {...first} />}
          <p className="text-base font-semibold">Restock orders</p>
          <p className="mb-3 text-[#60646c]">Which one is this delivery?</p>
          <ul className="grid gap-2">
            {s.orders.map((o) => (
              <li key={o.id}>
                <button type="button" className={row} onClick={() => { setLine(null); onOrder(o.id); }}>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-base font-semibold tabular-nums">{orderRef(o.id)}</span>
                      <span className={cn(chip, "bg-[#e1f0ff] text-[#113264]")}>{ORDER_LABEL.ordered}</span>
                    </span>
                    <span className="block truncate">{o.supplier}</span>
                    <span className="block text-xs text-[#60646c]">
                      {o.lines.length} parts, ordered {fmtDay(o.placed)}
                    </span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-[#60646c]" />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {screen === "order" && order && (
        <>
          <button type="button" onClick={() => onOrder(null)} className="-ml-1 flex min-h-11 items-center gap-1 rounded-md px-1 text-[#60646c] hover:text-[#1c2024]">
            <ArrowLeft className="size-4" /> Restock orders
          </button>
          <p className="mt-1 text-lg font-semibold tabular-nums">{orderRef(order.id)}</p>
          <p className="text-[#60646c]">{order.supplier}</p>
          <p className="mt-3 mb-1.5 font-medium">Open a line to enter what came</p>
          <ul className="grid gap-2">
            {order.lines.map((l, i) => {
              const c = run.counts[i];
              return (
                <li key={l.code}>
                  <button type="button" className={cn(row, c && "border-[#8ece9a] bg-[#f4fbf5]")} onClick={() => setLine(i)}>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="text-base font-semibold">{l.code}</span>
                        <span className="text-[#60646c] tabular-nums">{l.qty} ordered</span>
                      </span>
                      <span className={cn("block text-xs", c ? "text-[#203c25]" : "text-[#60646c]")}>{c ? sayCount(c, goodOf(l, c)) : "Not counted yet"}</span>
                    </span>
                    {c ? <Check className="size-4 shrink-0 text-[#2a7e3b]" /> : <ChevronRight className="size-4 shrink-0 text-[#60646c]" />}
                  </button>
                </li>
              );
            })}
          </ul>
          <button type="button" className={saveClass} onClick={onReceive}>
            Goods received
          </button>
          <p className="mt-2 text-xs text-[#60646c]">Adds {order.lines.reduce((n, l, i) => n + goodOf(l, run.counts[i]), 0)} pieces to stock now.</p>
        </>
      )}

      {at !== null && order && (
        <LineForm
          key={at}
          code={order.lines[at].code}
          qty={order.lines[at].qty}
          was={run.counts[at] ?? NONE}
          onBack={() => setLine(null)}
          onSave={(c) => onCount(at, c) && setLine(null)}
        />
      )}

      {screen === "arrived" && order && (
        <>
          <p className="text-lg font-semibold tabular-nums">{grnRef(order.id)}</p>
          <p className="text-[#60646c]">Goods received note</p>
          <span className={cn(chip, "mt-2 inline-block bg-[#daf1db] text-[#203c25]")}>{ORDER_LABEL.arrived}</span>
          <ul className="mt-3 grid gap-2">
            {labelsOf(s, run).map((l) => (
              <li key={l.id} className="flex items-center gap-2 rounded-lg border border-[#d9d9e0] px-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{l.code}</span>
                  <span className="block text-xs text-[#60646c]">
                    {l.id}, {l.pcs} pcs
                  </span>
                </span>
                <span className="flex items-center gap-1 rounded-lg bg-[#123a6b] px-2 py-1.5 font-semibold text-white">
                  <MapPin className="size-3.5" /> {l.bin}
                </span>
              </li>
            ))}
          </ul>
          <button type="button" className={cn(saveClass, "flex items-center justify-center gap-2")} disabled={run.labels !== "none"} onClick={onPrint}>
            {run.labels === "none" ? <QrCode className="size-4" /> : <Check className="size-4" />} {run.labels === "none" ? "Print labels" : "Labels printed"}
          </button>
          <button type="button" className="mt-2 h-11 w-full rounded-lg border border-[#d9d9e0] font-semibold transition-colors hover:border-[#3e63dd] hover:bg-[#edf2fe]" onClick={onFinish}>
            All on the shelves
          </button>
        </>
      )}

      {screen === "saved" && order && <Saved title={ORDER_LABEL.shelved} text={`${orderRef(order.id)} is finished`} />}
    </Device>
  );
}

/** One order line: what is not good is entered, the good ones are what is left. */
function LineForm({ code, qty, was, onBack, onSave }: { code: string; qty: number; was: Count; onBack: () => void; onSave: (c: Count) => void }) {
  const [c, setC] = useState(was);
  const good = qty - c.missing - c.wrong - c.damaged;
  return (
    <>
      <button type="button" onClick={onBack} className="-ml-1 flex min-h-11 items-center gap-1 rounded-md px-1 text-[#60646c] hover:text-[#1c2024]">
        <ArrowLeft className="size-4" /> All lines
      </button>
      <p className="mt-1 text-lg font-semibold">{code}</p>
      <p className="text-[#60646c]">{qty} ordered</p>
      <div className="mt-3 rounded-xl bg-[#123a6b] p-3 text-center text-white">
        <p className="text-xs text-white/85">Good, goes into stock</p>
        <p className="text-4xl font-semibold tracking-tight tabular-nums" aria-live="polite">{good}</p>
      </div>
      <ul className="mt-3 grid gap-2.5">
        {KINDS.map(([k, name, what]) => (
          <li key={k} className="flex items-center justify-between gap-2">
            <span>
              <span className="block font-medium">{name}</span>
              <span className="block text-xs text-[#60646c]">{what}</span>
            </span>
            <span className="[&_button]:size-11"><Stepper value={c[k]} max={c[k] + good} onChange={(n) => setC({ ...c, [k]: n })} /></span>
          </li>
        ))}
      </ul>
      <button type="button" className={saveClass} onClick={() => onSave(c)}>
        Save line
      </button>
    </>
  );
}
