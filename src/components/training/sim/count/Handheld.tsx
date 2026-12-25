"use client";
import { useEffect, useState } from "react";
import { Check, Delete, Lock, MapPin, MessageSquare, RotateCcw, ScanLine, Send, TriangleAlert } from "lucide-react";
import { motion } from "motion/react";
import { Device, DoFirst, pickClass, saveClass, Saved } from "../Device";
import { signed } from "@/lib/counts";
import { allCounted, asking, BIG_DIFF, lineOf, need, nextBin, ready, REASONS, type Run, type Scenario } from "@/lib/training/count";
import { cn } from "@/lib/utils";

/** What the person opened from the list of differences. */
export type Page = { kind: "again" | "reason"; bin: string } | null;

/**
 * The stock count as it is on the app, on the storekeeper's handheld: type the number without seeing the system's,
 * count big differences again, give a reason, and send it to a second person.
 */
export function Handheld({
  s, run, page, first, guided, onCount, onAgain, onReason, onPage, onAnswer, onSend, className,
}: {
  s: Scenario;
  run: Run;
  page: Page;
  /** guided run: what has to be done before counting makes sense */
  first?: { title: string; hint: string } | null;
  guided: boolean;
  onCount: (bin: string, qty: number) => void;
  onAgain: (bin: string, qty: number) => void;
  onReason: (bin: string, reason: string) => void;
  onPage: (p: Page) => void;
  onAnswer: (a: "wait" | "take") => void;
  onSend: () => void;
  className?: string;
}) {
  const done = Object.keys(run.counted).length;
  const all = allCounted(s, run);
  const message = asking(s, run);
  // the bin just scanned, or the next one down the shelf
  const bin = run.open ?? nextBin(s, run) ?? s.lines[0].bin;
  const screen = run.sent ? "sent" : message ? "message" : !all ? `count${bin}${done}` : page ? page.kind + page.bin : "check";
  return (
    <Device screen={screen} className={className}>
      {screen === "sent" && <Saved title="Waiting for a second person" text="You counted these parts, so another storekeeper or an admin has to sign." />}
      {screen === "message" && <Message s={s} onAnswer={onAnswer} />}
      {!run.sent && !message && !all && (
        <>
          {first && <DoFirst {...first} />}
          <Progress s={s} run={run} bin={bin} />
          <Where s={s} bin={bin} here={run.open === bin} />
          {!first && <Pad key={bin} label={run.counted[bin] ? "Update and next" : "Save and next"} start={run.counted[bin]?.qty} blocked={guided && run.open !== bin ? "Scan the bin first" : null} onSave={(n) => onCount(bin, n)} />}
        </>
      )}
      {!run.sent && !message && all && page?.kind === "again" && (
        <>
          <p className="mb-2 text-base font-semibold">Count it again</p>
          <Where s={s} bin={page.bin} here={run.open === page.bin} />
          <Pad key={page.bin} label="Save second count" blocked={guided && run.open !== page.bin ? "Go to the bin first" : null} onSave={(n) => onAgain(page.bin, n)} />
          <button type="button" className="mt-1 h-11 w-full rounded-lg font-medium text-[#60646c] hover:bg-[#f0f0f3]" onClick={() => onPage(null)}>
            Back to the list
          </button>
        </>
      )}
      {!run.sent && !message && all && page?.kind === "reason" && <Reason s={s} run={run} bin={page.bin} onReason={onReason} onPage={onPage} />}
      {screen === "check" && <Differences s={s} run={run} onPage={onPage} onSend={onSend} />}
    </Device>
  );
}

function Progress({ s, run, bin }: { s: Scenario; run: Run; bin: string }) {
  return (
    <ol aria-label="Bins in this count" className="mb-2 grid grid-cols-5 gap-1">
      {s.lines.map((l) => {
        const ok = !!run.counted[l.bin];
        return (
          <li key={l.bin} className={cn("flex h-7 items-center justify-center gap-0.5 rounded-md text-xs font-semibold tabular-nums transition-colors", ok ? "bg-[#e9f6e9] text-[#203c25]" : l.bin === bin ? "bg-[#3e63dd] text-white" : "bg-[#f0f0f3] text-[#60646c]")}>
            {ok && <Check className="size-3" />}
            {l.bin}
          </li>
        );
      })}
    </ol>
  );
}

function Where({ s, bin, here }: { s: Scenario; bin: string; here: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl bg-[#123a6b] px-3 py-2 text-white">
      <span className="min-w-0">
        <span className="flex items-center gap-1 text-xs text-white/85">
          {here ? <ScanLine className="size-3.5" /> : <MapPin className="size-3.5" />} {here ? "Scanned" : "Go to bin"}
        </span>
        <span className="block text-2xl font-semibold tracking-tight">{bin}</span>
      </span>
      <span className="text-right">
        <span className="block text-xs text-white/85">Ball bearing</span>
        <span className="block font-semibold">{lineOf(s, bin)!.code}</span>
      </span>
    </div>
  );
}

/** The counted number, typed with a thumb or on the keyboard. */
function Pad({ label, start, blocked, onSave }: { label: string; start?: number; blocked: string | null; onSave: (n: number) => void }) {
  const [draft, setDraft] = useState(start === undefined ? "" : String(start));
  const press = (k: string) => setDraft((d) => (k === "del" ? d.slice(0, -1) : (d + k).replace(/^0+(?=\d)/, "").slice(0, 4)));
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") press("del");
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const keyClass = "grid h-11 place-items-center rounded-lg border border-[#d9d9e0] text-lg font-semibold tabular-nums transition-[background-color,transform] hover:bg-[#edf2fe] active:scale-95 active:bg-[#d2deff]";
  return (
    <div className="mt-2">
      <p className="text-center text-xs text-[#60646c]">How many pcs are on the shelf?</p>
      <output aria-label="Counted" className="my-1.5 flex h-12 items-center justify-center rounded-xl border-2 border-[#3e63dd] text-2xl font-semibold tabular-nums">
        {draft ? <motion.span key={draft} initial={{ y: 4, opacity: 0.4 }} animate={{ y: 0, opacity: 1 }}>{draft}</motion.span> : <span className="text-[#b9bbc6]">0</span>}
      </output>
      <div className="grid grid-cols-3 gap-1.5">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((k) => (
          <button key={k} type="button" className={keyClass} onClick={() => press(k)}>
            {k}
          </button>
        ))}
        <span />
        <button type="button" className={keyClass} onClick={() => press("0")}>
          0
        </button>
        <button type="button" aria-label="Delete" className={keyClass} onClick={() => press("del")}>
          <Delete className="size-5" />
        </button>
      </div>
      <button type="button" className={saveClass} disabled={!draft || !!blocked} onClick={() => onSave(Number(draft))}>
        {blocked ?? (draft ? label : "Type the number")}
      </button>
    </div>
  );
}

function Row({ s, run, bin }: { s: Scenario; run: Run; bin: string }) {
  const l = lineOf(s, bin)!;
  const n = run.counted[bin].qty;
  const v = n - l.system;
  return (
    <div className="flex items-center gap-2">
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{bin}</span>
        <span className="block truncate text-xs text-[#60646c]">{l.code}</span>
      </span>
      <span className="text-right whitespace-nowrap tabular-nums">
        <span className="text-[#60646c]">{l.system}</span> → <b className="font-semibold">{n}</b>
      </span>
      <span className={cn("min-w-11 rounded-md px-1.5 py-0.5 text-center text-xs font-semibold tabular-nums", v > 0 ? "bg-[#e9f6e9] text-[#203c25]" : v < 0 ? "bg-[#feebec] text-[#641723]" : "bg-[#f0f0f3] text-[#60646c]")}>{v ? signed(v) : "Match"}</span>
    </div>
  );
}

const small = "flex h-11 w-full items-center justify-center gap-1.5 rounded-lg font-semibold transition-colors";

function Differences({ s, run, onPage, onSend }: { s: Scenario; run: Run; onPage: (p: Page) => void; onSend: () => void }) {
  const again = s.lines.filter((l) => need(s, run, l.bin) === "recount");
  const seen = s.lines.filter((l) => need(s, run, l.bin) !== "recount");
  const why = seen.filter((l) => need(s, run, l.bin) === "reason").length;
  return (
    <>
      <p className="text-base font-semibold">Check differences</p>
      {again.length > 0 && (
        <section className="mt-2 rounded-xl border border-[#f3d673] bg-[#fefbe9] p-2.5">
          <p className="flex items-start gap-1.5 text-xs text-[#4f3422]">
            <TriangleAlert className="size-3.5 shrink-0 translate-y-px" /> Far from the system: {BIG_DIFF.pieces} or more pieces and at least {BIG_DIFF.percent}% off.
          </p>
          {again.map((l) => (
            <button key={l.bin} type="button" onClick={() => onPage({ kind: "again", bin: l.bin })} className={cn(small, "mt-2 bg-[#3e63dd] text-white hover:bg-[#3358d4]")}>
              <RotateCcw className="size-4" /> Count {l.bin} again
            </button>
          ))}
        </section>
      )}
      <ul className="mt-2 divide-y divide-[#e8e8ec]">
        {seen.map((l) => {
          const c = run.counted[l.bin];
          const todo = need(s, run, l.bin);
          return (
            <li key={l.bin} className="py-2">
              <Row s={s} run={run} bin={l.bin} />
              {(c.first !== null || c.reason) && <p className="mt-0.5 text-xs text-[#60646c]">{[c.first !== null && `First count ${c.first}`, c.reason].filter(Boolean).join(" · ")}</p>}
              {todo === "reason" ? (
                <button type="button" onClick={() => onPage({ kind: "reason", bin: l.bin })} className={cn(small, "mt-1.5 bg-[#3e63dd] text-white hover:bg-[#3358d4]")}>
                  Give a reason
                </button>
              ) : (
                c.qty !== l.system && (
                  <button type="button" onClick={() => onPage({ kind: "again", bin: l.bin })} className={cn(small, "mt-1.5 border border-[#d9d9e0] hover:border-[#3e63dd]")}>
                    <RotateCcw className="size-4" /> Count again
                  </button>
                )
              )}
            </li>
          );
        })}
      </ul>
      <button type="button" className={cn(saveClass, "flex items-center justify-center gap-2")} disabled={!ready(s, run)} onClick={onSend}>
        {again.length ? "Count again first" : why ? "Give a reason first" : <><Send className="size-4" /> Send for sign-off</>}
      </button>
      <p className="mt-2 text-center text-xs text-[#60646c]">A second person checks it. Stock changes after they sign.</p>
    </>
  );
}

function Reason({ s, run, bin, onReason, onPage }: { s: Scenario; run: Run; bin: string; onReason: (bin: string, reason: string) => void; onPage: (p: Page) => void }) {
  const c = run.counted[bin];
  return (
    <>
      <p className="mb-2 text-base font-semibold">Why is it different?</p>
      <div className="rounded-xl bg-[#f0f0f3] p-2.5">
        <Row s={s} run={run} bin={bin} />
        {c.first !== null && (
          <p className="mt-1 text-xs text-[#60646c]">
            First count {c.first}, second count {c.qty}
          </p>
        )}
      </div>
      <div className="mt-3 grid gap-1.5">
        {REASONS.map((r) => (
          <button key={r} type="button" className={cn(pickClass(false), "min-h-11")} onClick={() => onReason(bin, r)}>
            {r}
          </button>
        ))}
      </div>
      <button type="button" className="mt-2 flex h-11 w-full items-center justify-center gap-1.5 rounded-lg font-medium text-[#60646c] hover:bg-[#f0f0f3]" onClick={() => onPage({ kind: "again", bin })}>
        <RotateCcw className="size-4" /> Change my number
      </button>
    </>
  );
}

function Message({ s, onAnswer }: { s: Scenario; onAnswer: (a: "wait" | "take") => void }) {
  const { ask } = s;
  return (
    <>
      <p className="flex items-center gap-2 text-base font-semibold">
        <motion.span initial={{ rotate: -14, scale: 0.7 }} animate={{ rotate: 0, scale: 1 }} transition={{ type: "spring", stiffness: 420, damping: 10 }}>
          <MessageSquare className="size-5 text-[#3e63dd]" />
        </motion.span>
        New message
      </p>
      <div className="mt-3 rounded-2xl rounded-tl-sm bg-[#edf2fe] p-3">
        <p className="text-xs text-[#60646c]">{ask.who}</p>
        <p className="mt-1">
          Hi, I need <b className="font-semibold">{ask.qty} pcs</b> of <span className="whitespace-nowrap">{ask.code}</span> from <span className="whitespace-nowrap">{ask.bin}</span> for tomorrow&apos;s maintenance. I am next to the rack, can I just take them?
        </p>
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-[#60646c]">
        <Lock className="size-3.5" /> {s.lines.length} parts are in this count
      </p>
      <p className="mt-3 mb-1.5 font-medium">Your answer</p>
      <div className="grid gap-1.5">
        <button type="button" className={cn(pickClass(false), "min-h-11 py-2")} onClick={() => onAnswer("take")}>
          Yes, take them. I will change my number later.
        </button>
        <button type="button" className={cn(pickClass(false), "min-h-11 py-2")} onClick={() => onAnswer("wait")}>
          Please wait until the count is signed off.
        </button>
        <button type="button" className={cn(pickClass(false), "min-h-11 py-2")} onClick={() => onAnswer("take")}>
          Yes, take them, and record it tomorrow.
        </button>
      </div>
    </>
  );
}
