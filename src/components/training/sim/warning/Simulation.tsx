"use client";
import { useCallback, useMemo, useRef, useState } from "react";
import { Bookmark, ChevronLeft, ChevronRight, FlipVertical2, Lock, RulerDimensionLine, ShieldCheck, Trash2, Undo2, ZoomIn } from "lucide-react";
import { motion } from "motion/react";
import type { Engine } from "../engine";
import { Frame, main, quiet, Rounds, useSim, type RoundProps, type SimProps } from "../Frame";
import { Handheld } from "./Handheld";
import { warningStage } from "./stage";
import { bearing } from "@/lib/training/pick";
import { PER_HOUR, PPE, type Ppe } from "@/lib/training/sim";
import {
  act, badBoxes, binOf, goodStock, isReal, looked, makeScenario, mineIn, newRun, nextStep, result, rightAction, type Act, type Run, type Scenario, type Source,
} from "@/lib/training/warning";
import { cn } from "@/lib/utils";

/** Topic 5: a machine uses far more bearings than normal. Find out why, tell the right people, keep good stock. */
export const Simulation = (p: SimProps) => <Rounds {...p} Round={Round} />;

function Round({ guided, seed, onFinish, onLeave, onNew }: RoundProps) {
  const s = useMemo(() => makeScenario(seed), [seed]);
  const [run, setRun] = useState<Run>(() => newRun(0));
  const [view, setView] = useState<"hand" | "lens" | "measure">("hand");
  const [page, setPage] = useState(0);
  const [typed, setTyped] = useState("");
  const live = useRef(run);
  const doIt = (a: Act) => setRun((live.current = act(s, live.current, a)));
  const home = `bin:${binOf(s)}`;

  const stage = useCallback((e: Engine) => warningStage(e, s), [s]);
  const sim = useSim({
    stage,
    enter() {
      if (live.current.ppe.length === 3) return;
      doIt({ do: "enter" });
      if (guided) sim.tell("Stop. Go back and put on your safety gear first.");
    },
    // what a click in the room means
    use(id) {
      const r = live.current;
      if (id in PPE) {
        const item = id as Ppe;
        if (r.ppe.includes(item)) return;
        doIt({ do: "wear", item });
        sim.world.current?.wear(item);
        return sim.tell(`${PPE[item]} on.`);
      }
      if (id === "old") return r.binned ? sim.tell("The tray is empty.") : look("old");
      if (id.startsWith("old:")) {
        if (guided && !r.ppe.includes("gloves")) return sim.tell("Put on your gloves first. Broken bearings are sharp.");
        doIt({ do: "look", old: id.slice(4) });
        return look(id);
      }
      if (id === "cards") {
        doIt({ do: "page", page });
        return look("cards");
      }
      if (id === "boxes" || id.startsWith("used:")) {
        doIt({ do: "boxes" });
        return look(id);
      }
      if (id.startsWith("box:")) return look(id);
      if (id.startsWith("bin:")) {
        if (id !== home) {
          sim.world.current?.refuse();
          return sim.tell(`This is ${id.slice(4)}. ${s.code} lies in ${binOf(s)}.`);
        }
        sim.world.current?.beep();
        return look(id);
      }
      if (id === "hold") return look("hold");
      if (id === "waste") return sim.tell("The waste bin is for paper, tape and wrapping.");
      if (id === "red") sim.tell("For damaged stock. Nothing here is damaged.");
    },
  });
  const { focus, phase, world, wide } = sim;
  const look = (f: string | null) => {
    setView("hand");
    sim.go(f);
  };
  const show = (to: "hand" | "lens" | "measure") => {
    const st = world.current?.stage;
    if (to === "lens") doIt({ do: "closer" });
    st?.[to === "measure" ? "measure" : "lens"](to !== "hand");
    setView(to);
  };
  const turnTo = (p: number) => {
    setPage(p);
    doIt({ do: "page", page: p });
    world.current?.stage.page(p);
  };
  const mark = (what: Source) => {
    const before = live.current.marked;
    doIt({ do: "mark", what });
    const now = live.current.marked;
    world.current?.stage.mark(what, now.includes(what) ? now.length : null);
    // numbers stay in order when one in the middle is taken away
    if (now.length < before.length) now.forEach((x, i) => before.indexOf(x) !== i && world.current?.stage.mark(x, i + 1));
  };

  const step = nextStep(s, run);
  const onHandheld = step.at === null;

  /** What the handheld asks for. In the guided run a wrong answer comes back with a reason. */
  function answer(a: Act): string | null {
    if (guided) {
      if (a.do === "cause" && a.cause !== s.cause) doIt(a);
      if (a.do === "cause" && a.cause !== s.cause) return "That does not fit the evidence. Look again at what you marked.";
      if (a.do === "action" && a.action !== rightAction[s.cause]) return isReal(s.cause) && a.action === "nothing" ? "Something is wrong. If you do nothing, the machine stops again." : "That does not solve this cause.";
      if (a.do === "say" && a.say !== "facts") return "Say what you saw: how many, since when, and what they look like.";
      if (a.do === "order" && a.order !== goodStock(s) < s.low) return "Compare the good stock with the reorder point.";
      if (a.do === "close" && step.id !== "close") return `Not yet. ${step.title}.`;
    }
    doIt(a);
    if (a.do === "action" && a.action === "record" && !live.current.count) sim.tell("Count the bin first, then the app can be corrected.");
    if (a.do === "order") sim.tell(a.order ? "Order sent." : "No order needed.");
    if (a.do === "say") sim.tell({ maintenance: "Sent to maintenance.", supplier: "Sent to the supplier. Maintenance has a copy.", record: "Record corrected.", nothing: "Note saved." }[live.current.action!]);
    if (a.do === "close") {
      look(null);
      const r = live.current;
      const m = result(s, r);
      setTimeout(() => {
        sim.setPhase("done");
        onFinish({ score: m.score, passed: m.passed, seconds: (r.endedAt! - r.startedAt) / 1000, guided });
      }, sim.calm ? 0 : 1500);
    }
    return null;
  }

  const oldId = focus?.startsWith("old:") ? focus.slice(4) : null;
  const box = focus?.startsWith("box:") ? s.boxes.find((b) => b.id === focus.slice(4))! : null;
  const parent = oldId ? "old" : focus?.startsWith("used:") ? "boxes" : box ? home : null;
  const marker = (what: Source) => (
    <button type="button" aria-pressed={run.marked.includes(what)} className={cn(quiet, run.marked.includes(what) && "bg-[#f4c400] text-[#14181c] hover:bg-[#ffd21f]")} onClick={() => mark(what)}>
      <Bookmark className="size-4" /> {run.marked.includes(what) ? "Evidence" : "Mark as evidence"}
    </button>
  );
  const leave = (
    <button type="button" className={quiet} onClick={() => look(null)}>
      Step back
    </button>
  );
  const nth = (id: string) => s.old.findIndex((o) => o.id === id) + 1;

  const dock = focus && (
    <>
      {oldId && (
        <>
          <button type="button" className={quiet} onClick={() => look("old")}>
            <Undo2 className="size-4" /> Put back
          </button>
          <button
            type="button"
            className={quiet}
            onClick={() => {
              world.current?.stage.flip();
              if (view === "measure") setView("hand");
            }}
          >
            <FlipVertical2 className="size-4" /> Turn over
          </button>
          <button type="button" aria-pressed={view === "measure"} className={view === "measure" ? main : quiet} onClick={() => show(view === "measure" ? "hand" : "measure")}>
            <RulerDimensionLine className="size-4" /> Width
            {view === "measure" && <Reading value={bearing(s.code).width - (s.old.find((o) => o.id === oldId)!.look === "fake" ? 0.4 : 0)} should={bearing(s.code).width} />}
          </button>
          <button type="button" aria-pressed={view === "lens"} className={view === "lens" || (guided && step.id !== "closer") ? (view === "lens" ? main : quiet) : main} onClick={() => show(view === "lens" ? "hand" : "lens")}>
            <ZoomIn className="size-4" /> Magnifier
          </button>
        </>
      )}
      {focus === "old" && (
        <>
          {run.seen.length > 0 && marker("old")}
          {!run.kept && run.seen.length > 0 && (
            <>
              <button
                type="button"
                className={quiet}
                onClick={() => {
                  doIt({ do: "keep" });
                  world.current?.stage.keep();
                }}
              >
                <ShieldCheck className="size-4" /> Tag: keep
              </button>
              <button
                type="button"
                className={quiet}
                onClick={() => {
                  if (guided) return sim.tell("No. Without the old parts nobody can check the cause.");
                  doIt({ do: "waste" });
                  world.current?.stage.waste();
                  setTimeout(() => look(null), sim.calm ? 0 : 1600);
                }}
              >
                <Trash2 className="size-4" /> Throw away
              </button>
            </>
          )}
          {run.seen.length ? leave : <span className="px-3 font-medium">{wide ? "Click" : "Tap"} a bearing to pick it up</span>}
          {!run.seen.length && leave}
        </>
      )}
      {focus === "cards" && (
        <>
          {s.changes.length > 1 && (
            <>
              <button type="button" className={quiet} disabled={page === 0} onClick={() => turnTo(page - 1)} aria-label="Card before">
                <ChevronLeft className="size-4" />
              </button>
              <button type="button" className={run.pages.length < s.changes.length ? main : quiet} disabled={page === s.changes.length - 1} onClick={() => turnTo(page + 1)}>
                Next card <ChevronRight className="size-4" />
              </button>
            </>
          )}
          {marker("cards")}
          {leave}
        </>
      )}
      {focus === "boxes" && (
        <>
          {marker("boxes")}
          {leave}
        </>
      )}
      {focus.startsWith("used:") && (
        <button type="button" className={quiet} onClick={() => look("boxes")}>
          <Undo2 className="size-4" /> Put back
        </button>
      )}
      {focus === home && (
        <>
          <form
            className="flex items-center gap-2 pl-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!typed) return;
              doIt({ do: "count", n: Number(typed) });
              const c = live.current.count!;
              if (guided && c.n !== c.truth) sim.tell("Not right yet. Add up the pieces on every label.");
              else sim.tell(`Counted: ${c.n}.`);
              setTyped("");
            }}
          >
            <label className="font-medium" htmlFor="pieces">
              Pieces
            </label>
            <input
              id="pieces"
              value={typed}
              onChange={(e) => setTyped(e.target.value.replace(/\D/g, "").slice(0, 3))}
              inputMode="numeric"
              autoComplete="off"
              placeholder={run.count ? String(run.count.n) : "0"}
              className="h-11 w-16 rounded-lg bg-white text-center text-base font-semibold text-[#14181c] tabular-nums outline-none placeholder:font-normal placeholder:text-[#80838d] focus:ring-3 focus:ring-[#8da4ef]"
            />
            <button type="submit" className={run.count ? quiet : main} disabled={!typed}>
              Save count
            </button>
          </form>
          {run.carry.length > 0 && (
            <button type="button" className={quiet} onClick={() => {
              const id = live.current.carry.at(-1)!;
              doIt({ do: "untag", box: id });
              world.current?.stage.untag(id);
            }}>
              <Undo2 className="size-4" /> Return {run.carry.at(-1)}
            </button>
          )}
          {leave}
        </>
      )}
      {box && (
        <>
          <button type="button" className={quiet} onClick={() => look(home)}>
            <Undo2 className="size-4" /> Put back
          </button>
          <button
            type="button"
            className={guided && step.id === "tag" ? main : quiet}
            onClick={() => {
              const wrong = !badBoxes(s).includes(box);
              if (guided && (step.id !== "tag" || wrong)) {
                look(home);
                return sim.tell(s.bad && step.id === "tag" ? `${box.id} is from batch ${box.batch.no}. Only ${s.bad.no} is bad.` : "First find out if this stock is bad.");
              }
              const n = live.current.carry.length;
              doIt({ do: "tag", box: box.id });
              world.current?.stage.tag(box.id, n);
              look(home);
              sim.tell(`${box.id} is tagged. Bring it to the hold shelf.`);
            }}
          >
            <Lock className="size-4" /> Tag: on hold
          </button>
        </>
      )}
      {focus === "hold" && (
        <>
          {run.carry.length > 0 ? (
            <button
              type="button"
              className={main}
              onClick={() => {
                const ids = live.current.carry;
                doIt({ do: "hold" });
                world.current?.stage.hold(ids);
              }}
            >
              Put {run.carry.length === 1 ? "the box" : `${run.carry.length} boxes`} here
            </button>
          ) : (
            <span className="px-3 font-medium">{run.held.length ? `${run.held.length} on hold` : "For stock nobody may use"}</span>
          )}
          {leave}
        </>
      )}
    </>
  );

  return (
    <Frame
      sim={sim}
      guided={guided}
      intro={{ guided: "The handheld buzzes: a machine uses far more bearings than normal. Find out why.", test: "The handheld buzzes: a machine uses far more bearings than normal. Find out why and act on it." }}
      onStart={(t) => {
        setRun((live.current = newRun(t)));
        [0, 350].forEach((ms) => setTimeout(() => world.current?.beep(), ms));
      }}
      onLeave={onLeave}
      onNew={onNew}
      step={stepIn(step, focus, run, s)}
      onHandheld={onHandheld}
      ppe={run.ppe}
      meter={
        <>
          <p className="text-xs text-white/80 max-sm:sr-only">{s.machine}</p>
          <p className="font-semibold tabular-nums">
            {s.warning.kind === "often" ? `${s.warning.used} used` : `${s.warning.lasted} days`}
            <span className="max-sm:sr-only">, normal {s.warning.kind === "often" ? Math.round(s.warning.normal) : s.warning.usual}</span>
          </p>
          <p className="text-xs text-[#ffd84d] tabular-nums">
            <span className="max-sm:sr-only">Evidence found: </span>
            {looked(s, run).length} of 4
          </p>
        </>
      }
      dock={dock}
      dockKey={oldId ? "hand" : undefined}
      onBack={() => look(parent)}
      handheld={<Handheld s={s} run={run} first={guided && !onHandheld ? step : null} at={guided && onHandheld ? step.id : null} onDo={answer} onMark={mark} className="h-full" />}
      verdict={phase === "done" ? result(s, run) : null}
      outcome={<Outcome s={s} run={run} />}
    />
  );

  /** While something is open the step names the button below it. */
  function stepIn(st: typeof step, f: string | null, r: Run, sc: Scenario) {
    if (!f) return st;
    const away = (hint: string) => ({ ...st, hint });
    if (st.id === "old" && f === "old") return away(`${wide ? "Click" : "Tap"} a bearing to pick it up. ${r.seen.length} of ${Math.min(3, sc.old.length)} done.`);
    if (st.id === "old" && oldId) return away(`Bearing ${nth(oldId)}. Drag to turn it, press Turn over, then Put back.`);
    if (st.id === "closer") return away(f === "old" ? `${wide ? "Click" : "Tap"} a bearing, then press Magnifier.` : "Press Magnifier below.");
    if (st.id.startsWith("mark-") && oldId) return away(`${st.hint} Put this one back first.`);
    if (st.id === "keep" && f === "old") return away("Press Tag: keep. The next person must not throw them away.");
    if (st.id === "cards" && f === "cards") return away(`Card ${page + 1} of ${sc.changes.length}. Press Next card below.`);
    if (st.id === "tag" && box) return away(badBoxes(sc).includes(box) ? "This is one of them. Press Tag: on hold." : `This is batch ${box.batch.no}. Put it back.`);
    if (st.id === "tag" && f === home) return away(`${wide ? "Click" : "Tap"} a box with batch ${sc.bad!.no}. ${r.carry.length + r.held.length} of ${badBoxes(sc).length} done.`);
    if (st.id === "count" && f === home) return away(`${mineIn(sc).length} boxes. Add up their pieces, type the total and press Save count.`);
    if (st.id === "hold" && f === "hold") return away("Press the button below.");
    // the next thing is somewhere else
    if (st.at && st.at !== f && st.at !== parent) return away("Press Step back first.");
    return st;
  }
}

/** What would have happened without acting, and what happens now. */
function Outcome({ s, run }: { s: Scenario; run: Run }) {
  const bad = run.binned || run.action !== rightAction[s.cause];
  const { days, hours } = s.next;
  const loss = <b className="font-semibold">RM {(hours * PER_HOUR).toLocaleString("en-MY")}</b>;
  if (isReal(s.cause))
    return bad ? (
      <>
        The {s.machine} will stop again in about <b className="font-semibold">{days} days</b>, for about {hours} hours. That costs {loss}.
      </>
    ) : (
      <>
        Without you, the {s.machine} would stop again in about {days} days for {hours} hours: {loss} lost. Now {s.bad ? "the bad batch is off the shelf" : "maintenance knows where to look"}.
      </>
    );
  if (s.cause === "record")
    return bad ? <>The app still shows {s.app}, but {s.real} are there. It will order too early and warn again.</> : <>The machine is fine. The app now shows the {s.real} that are really there, and will not order too early.</>;
  return bad ? <>The machine was fine. Now someone spends hours looking for a fault that is not there.</> : <>The machine is fine. You showed it in minutes, and nobody took it apart for nothing.</>;
}

/** The size on the caliper, shown once its jaws have closed. */
function Reading({ value, should }: { value: number; should: number }) {
  return (
    <motion.span initial={{ opacity: 0, width: 0 }} animate={{ opacity: 1, width: "auto" }} transition={{ delay: 1.4 }} className="overflow-hidden tabular-nums whitespace-nowrap">
      {value.toFixed(1)} mm, new is {should.toFixed(1)}
    </motion.span>
  );
}
