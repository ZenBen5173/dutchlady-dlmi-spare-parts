"use client";
import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, Bookmark, Check, ChevronRight, TriangleAlert } from "lucide-react";
import { motion } from "motion/react";
import { Device, DoFirst, pickClass, saveClass, Saved } from "../Device";
import { normalText, WATCH } from "@/lib/machineWatch";
import { EASE } from "@/lib/motion";
import { ACTIONS, binOf, CAUSES, chart, inApp, onHold, sayText, shortDate, SOURCES, type Action, type Act, type Cause, type Run, type Scenario, type Source } from "@/lib/training/warning";
import { cn } from "@/lib/utils";

type Screen = "home" | "record" | "cause" | "action" | "say" | "stock" | "close";
/** the screen that belongs to a step of the guided run */
const SCREEN: Record<string, Screen> = { read: "home", "mark-record": "record", cause: "cause", action: "action", say: "say", stock: "stock", close: "home" };

/** The storekeeper's handheld: the warning, the stock record, and what is decided and done about it. */
export function Handheld({
  s, run, first, at, onDo, onMark, className,
}: {
  s: Scenario;
  run: Run;
  /** guided run: what still has to be done away from the handheld */
  first: { title: string; hint: string } | null;
  /** guided run: the step now */
  at: string | null;
  /** Says no with a reason, or nothing when it is done. */
  onDo: (a: Act) => string | null;
  onMark: (what: Source) => void;
  className?: string;
}) {
  const [screen, setScreen] = useState<Screen>("home");
  const [no, setNo] = useState<string | null>(null);
  const go = (x: Screen) => {
    setNo(null);
    setScreen(x);
  };
  useEffect(() => {
    if (at && SCREEN[at]) go(SCREEN[at]);
  }, [at]);
  const doIt = (a: Act, then?: Screen) => {
    const why = onDo(a);
    setNo(why);
    if (!why && then) setScreen(then);
  };
  const back = (
    <button type="button" onClick={() => go("home")} className="-mt-1 -ml-1 flex min-h-9 items-center gap-1 rounded-md px-1 text-[#60646c] hover:text-[#1c2024]">
      <ArrowLeft className="size-4" /> Warning
    </button>
  );
  const refused = no && (
    <p role="alert" className="mt-3 flex items-start gap-2 rounded-lg bg-[#feebec] px-3 py-2.5 font-medium text-[#641723]">
      <TriangleAlert className="size-4 shrink-0 translate-y-0.5" /> {no}
    </p>
  );
  const w = s.warning;
  const app = inApp(s, run);
  const held = onHold(s, run);

  return (
    <Device screen={run.closed ? "closed" : screen} className={cn("text-sm", className)}>
      {run.closed ? (
        <Saved title="Checked" text={`${s.machine} is off the list until it uses this part again.`} />
      ) : screen === "home" ? (
        <>
          {first && <DoFirst {...first} />}
          <div className={cn("rounded-xl p-3", run.read ? "bg-[#f0f0f3]" : "bg-[#feebec]")}>
            <p className="flex items-center gap-1.5 text-xs text-[#641723]">
              <motion.span initial={{ rotate: 0 }} animate={run.read ? {} : { rotate: [0, -14, 14, -10, 10, 0] }} transition={{ duration: 0.5, repeat: run.read ? 0 : Infinity, repeatDelay: 1.6 }}>
                <TriangleAlert className="size-4" />
              </motion.span>
              Machine to check
            </p>
            <p className="mt-1 text-base font-semibold">{s.machine}</p>
            <p className="text-[#60646c]">Ball bearing {s.code}</p>
            {run.read ? (
              <p className="font-semibold text-[#ce2c31]">{w.kind === "often" ? `${w.used} used in ${WATCH.windowDays} days, ${normalText(w.normal)}` : `Lasted ${w.lasted} days, normally ${w.usual}`}</p>
            ) : (
              <>
                <p className="mt-2 text-2xl font-semibold text-[#ce2c31]">{w.kind === "often" ? `${w.used} used` : `${w.lasted} days`}</p>
                <p className="text-[#60646c]">{w.kind === "often" ? `in ${WATCH.windowDays} days, ${normalText(w.normal)}` : `lasted, normally ${w.usual} days`}</p>
              </>
            )}
          </div>
          {!run.read ? (
            <>
              <Bars s={s} />
              <button type="button" className={saveClass} onClick={() => doIt({ do: "read" })}>
                Start checking
              </button>
            </>
          ) : (
            <>
              <div className="mt-2 divide-y divide-[#e8e8ec]">
                <Row label="Stock record" value={run.count ? `Counted ${run.count.n}` : `${app} in the app`} done={!!run.count} onClick={() => go("record")} />
                <Row label="Cause" value={run.cause ? CAUSES[run.cause] : "Not chosen"} done={!!run.cause} onClick={() => go("cause")} />
                <Row label="What to do" value={run.action ? ACTIONS[run.action] : "Not chosen"} done={!!run.action && !!run.say} onClick={() => go(run.action && !run.say ? "say" : "action")} />
                <Row label="Enough good stock?" value={run.order === null ? "Not checked" : run.order ? "Order sent" : "Enough"} done={run.order !== null} onClick={() => go("stock")} />
              </div>
              {refused}
              <button type="button" className={saveClass} onClick={() => go("close")}>
                Checked
              </button>
            </>
          )}
        </>
      ) : screen === "close" ? (
        <>
          {back}
          <p className="mt-1 text-base font-semibold">Close this warning?</p>
          <p className="mt-1 text-[#60646c]">It goes off the list. It comes back only when the {s.machine} uses this part again.</p>
          {refused}
          <button type="button" className={saveClass} onClick={() => doIt({ do: "close", now: Date.now() })}>
            Yes, it is checked
          </button>
        </>
      ) : screen === "record" ? (
        <>
          {back}
          <p className="mt-1 font-semibold">Taken in the last {WATCH.windowDays} days</p>
          <ul className="mt-1.5 divide-y divide-[#e8e8ec] rounded-lg border border-[#e8e8ec]">
            {s.takes.map((t, i) => (
              <li key={i} className="grid grid-cols-[1fr_auto] px-2.5 py-1.5">
                <span className="font-medium">{t.job}</span>
                <span className="font-semibold tabular-nums">{t.qty} pcs</span>
                <span className="col-span-2 text-xs text-[#60646c]">
                  {shortDate(t.at)}, {new Date(t.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kuala_Lumpur" })} · {t.reason}
                </span>
              </li>
            ))}
          </ul>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-center">
            <Figure label={`App says, ${binOf(s)}`} value={app} />
            <Figure label="You counted" value={run.count?.n ?? "–"} tone={run.count ? (run.count.n === app ? "ok" : "bad") : undefined} />
          </dl>
          {!run.count && <p className="mt-2 text-[#60646c]">Go to {binOf(s)}, add up the pieces and type the total there.</p>}
          {run.count && (
            <button type="button" aria-pressed={run.marked.includes("record")} className={cn(pickClass(run.marked.includes("record")), "mt-3 flex min-h-11 w-full items-center justify-center gap-2")} onClick={() => onMark("record")}>
              <Bookmark className="size-4" /> {run.marked.includes("record") ? "Marked as evidence" : "Mark as evidence"}
            </button>
          )}
        </>
      ) : screen === "cause" ? (
        <>
          {back}
          <p className="mt-1 font-semibold">Why did it use so many?</p>
          <p className="text-[#60646c]">Evidence marked: {run.marked.length ? run.marked.map((m) => SOURCES[m].toLowerCase()).join(", ") : "none"}</p>
          <div className="mt-3 grid gap-1.5">
            {(Object.keys(CAUSES) as Cause[]).map((c) => (
              <button key={c} type="button" aria-pressed={run.cause === c} className={cn(pickClass(run.cause === c), "min-h-11")} onClick={() => doIt({ do: "cause", cause: c }, "home")}>
                {CAUSES[c]}
              </button>
            ))}
          </div>
          {refused}
        </>
      ) : screen === "action" ? (
        <>
          {back}
          <p className="mt-1 mb-3 font-semibold">What do you do now?</p>
          <div className="grid gap-1.5">
            {(Object.keys(ACTIONS) as Action[]).map((a) => (
              <button key={a} type="button" aria-pressed={run.action === a} className={cn(pickClass(run.action === a), "min-h-11")} onClick={() => doIt({ do: "action", action: a }, "say")}>
                {ACTIONS[a]}
              </button>
            ))}
          </div>
          {refused}
        </>
      ) : screen === "say" && run.action ? (
        <>
          {back}
          <p className="mt-1 font-semibold">{{ maintenance: "Message to maintenance", supplier: "Message to the supplier", record: "Note with the correction", nothing: "Note with the check" }[run.action]}</p>
          <p className="mb-2 text-[#60646c]">Which one do you send?</p>
          <div className="grid gap-2">
            {s.says.map((x) => (
              <button key={x} type="button" aria-pressed={run.say === x} className={cn(pickClass(run.say === x), "py-2 font-normal")} onClick={() => doIt({ do: "say", say: x }, "home")}>
                {sayText(s, run.action!, x)}
              </button>
            ))}
          </div>
          {refused}
          <button type="button" onClick={() => go("action")} className="mt-2 min-h-10 text-[#3358d4]">
            Do something else
          </button>
        </>
      ) : (
        <>
          {back}
          <p className="mt-1 font-semibold">{s.code} for the next job</p>
          <dl className="mt-2 divide-y divide-[#e8e8ec] rounded-lg border border-[#e8e8ec] px-3">
            {([["In the app", app], ["On hold", held ? `− ${held}` : 0], ["Good stock", app - held], ["Reorder point", s.low]] as const).map(([label, v], i) => (
              <div key={label} className={cn("flex min-h-10 items-center justify-between", i === 2 && "font-semibold")}>
                <dt>{label}</dt>
                <dd className="tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-[#60646c]">Below the reorder point, order more.</p>
          {refused}
          <div className="mt-3 grid gap-1.5">
            <button type="button" aria-pressed={run.order === true} className={cn(pickClass(run.order === true), "min-h-11")} onClick={() => doIt({ do: "order", order: true }, "home")}>
              Order more now
            </button>
            <button type="button" aria-pressed={run.order === false} className={cn(pickClass(run.order === false), "min-h-11")} onClick={() => doIt({ do: "order", order: false }, "home")}>
              There is enough
            </button>
          </div>
        </>
      )}
    </Device>
  );
}

function Row({ label, value, done, onClick }: { label: string; value: ReactNode; done: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="group flex min-h-13 w-full items-center gap-2 rounded-lg px-1.5 text-left transition-colors hover:bg-[#edf2fe]">
      <span className={cn("grid size-5 shrink-0 place-items-center rounded-full", done ? "bg-[#2a7e3b] text-white" : "border border-[#b9bbc6]")}>{done && <Check className="size-3.5" />}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{label}</span>
        <span className="block truncate text-xs text-[#60646c]">{value}</span>
      </span>
      <ChevronRight className="size-4 text-[#80838d] transition-transform group-hover:translate-x-0.5" />
    </button>
  );
}

function Figure({ label, value, tone }: { label: string; value: ReactNode; tone?: "ok" | "bad" }) {
  return (
    <div className={cn("flex flex-col-reverse rounded-lg py-2", tone === "bad" ? "bg-[#feebec] text-[#641723]" : tone === "ok" ? "bg-[#e9f6e9] text-[#203c25]" : "bg-[#f0f0f3]")}>
      <dt className="text-xs">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

/** The same small chart as on the app's own page: grey is history, red is now, the dashed line is normal. */
function Bars({ s }: { s: Scenario }) {
  const { bars, line, caption } = chart(s.warning);
  const max = Math.max(...bars, line, 1);
  return (
    <figure className="mt-3">
      <div className="relative flex h-20 items-end gap-1" role="img" aria-label={`${caption}: ${bars.join(", ")}`}>
        {bars.map((v, i) => (
          <motion.span
            key={i}
            className={cn("flex-1 origin-bottom rounded-sm", i === bars.length - 1 ? "bg-[#e5484d]" : "bg-[#cdced6]")}
            style={{ height: `${Math.max(3, (v / max) * 100)}%` }}
            initial={{ scaleY: 0 }}
            animate={{ scaleY: 1 }}
            transition={{ duration: 0.5, delay: 0.3 + i * 0.03, ease: EASE.expressive }}
          />
        ))}
        <span className="absolute inset-x-0 border-t border-dashed border-[#1c2024]/60" style={{ bottom: `${(line / max) * 100}%` }} aria-hidden />
      </div>
      <figcaption className="mt-1.5 text-xs text-[#60646c]">{caption}. Dashed line: normal.</figcaption>
    </figure>
  );
}
