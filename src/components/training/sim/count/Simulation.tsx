"use client";
import { useCallback, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, MoveDown, PackageOpen, PackageX, Undo2 } from "lucide-react";
import type { Engine } from "../engine";
import { Frame, main, quiet, Rounds, useSim, type RoundProps, type SimProps } from "../Frame";
import { Handheld, type Page } from "./Handheld";
import { countStage } from "./stage";
import { act, allCounted, asking, caseOf, helpWith, lineOf, makeScenario, need, newRun, nextStep, result, type Act, type Run } from "@/lib/training/count";
import { bearing } from "@/lib/training/pick";
import { clock, PPE, type Ppe } from "@/lib/training/sim";

/** Topic 3: count five bins, find out why two of them differ, and send the count to a second person. */
export const Simulation = (p: SimProps) => <Rounds {...p} Round={Round} />;

function Round({ guided, seed, onFinish, onLeave, onNew }: RoundProps) {
  const s = useMemo(() => makeScenario(seed), [seed]);
  const [run, setRun] = useState<Run>(() => newRun(0));
  const [page, setPage] = useState<Page>(null);
  /** the lid of the box in the hand is up */
  const [lid, setLid] = useState(false);
  const [out, setOut] = useState(false);
  const live = useRef(run);
  const doIt = (a: Act) => setRun((live.current = act(s, live.current, a)));

  const stage = useCallback((e: Engine) => countStage(e, s), [s]);
  const sim = useSim({
    stage,
    enter() {
      if (live.current.ppe.length === 3) return;
      doIt({ do: "enter" });
      if (guided) sim.tell("Stop. Go back and put on your safety gear first.");
    },
    use(id) {
      const r = live.current;
      if (id.startsWith("box:")) return look(id);
      if (id === "slip") {
        doIt({ do: "slip" });
        return look("slip");
      }
      if (id.startsWith("bin:")) {
        const bin = id.slice(4);
        if (!lineOf(s, bin)) {
          sim.world.current?.refuse();
          return sim.tell(`${bin} is not in this count.`);
        }
        doIt({ do: "scan", bin });
        sim.world.current?.beep();
        const todo = allCounted(s, r) && need(s, r, bin);
        if (todo) setPage({ kind: todo === "recount" ? "again" : "reason", bin });
        if (todo === "recount") sim.world.current?.stage.tag(bin, false);
        return look(id);
      }
      if (id in PPE) {
        const item = id as Ppe;
        if (r.ppe.includes(item)) return;
        doIt({ do: "wear", item });
        sim.world.current?.wear(item);
        return sim.tell(`${PPE[item]} on.`);
      }
      if (id === "task") {
        doIt({ do: "readTask" });
        return look("task");
      }
      if (id === "red") sim.tell("For damaged stock. Open a bin, pick up the box and put it here.");
    },
  });
  const { focus, phase, world, wide } = sim;
  const look = (f: string | null) => {
    setLid(false);
    if (!f) {
      setOut(false);
      doIt({ do: "leave" });
    }
    sim.go(f);
  };

  const box = focus?.startsWith("box:") ? caseOf(s, focus.slice(4)) : null;
  const coming = nextStep(s, run);
  // while the paper is open the step is still reading it, so the words match the button below
  const step =
    focus === "task" ? { id: "task", title: "Read the count task", hint: `Then press "${guided && coming.id !== "task" ? "Next" : "I have read it"}" below it.`, at: "task" }
    : focus === "slip" ? { id: "slip", title: "Read the slip", hint: "Then press “Put it back” below it.", at: "task" }
    : coming;
  const onHandheld = step === coming && !!coming.onHandheld;
  const first = guided && ["task", "ppe"].includes(step.id) ? step : null;
  const secs = Math.max(0, ((run.endedAt ?? sim.now) - run.startedAt) / 1000);
  const done = Object.keys(run.counted).length;
  const no = (text: string) => {
    world.current?.refuse();
    sim.tell(text);
  };

  function count(bin: string, qty: number) {
    const help = guided && helpWith(s, live.current, bin, qty);
    if (help) return no(help);
    doIt({ do: "count", bin, qty });
    world.current?.stage.tag(bin);
    look(null);
    if (asking(s, live.current)) {
      world.current?.beep();
      sim.tell("New message on the handheld.");
    }
  }
  function again(bin: string, qty: number) {
    const help = guided && helpWith(s, live.current, bin, qty);
    if (help) return no(help);
    doIt({ do: "recount", bin, qty });
    world.current?.stage.tag(bin);
    const why = need(s, live.current, bin) === "reason";
    setPage(why ? { kind: "reason", bin } : null);
    if (!why) look(null);
  }
  function reason(bin: string, text: string) {
    const c = nextStep(s, live.current);
    if (guided && c.id === "slip") return no("First find out why. Look in the bin.");
    if (guided && !fits(bin, text)) return no(lineOf(s, bin)!.trap === "taken" ? "That does not fit the slip in the bin." : "That does not fit the box in the red bin.");
    doIt({ do: "reason", bin, reason: text });
    setPage(null);
    look(null);
  }
  const fits = (bin: string, text: string) => ({ taken: "Taken without logging", damaged: "Damaged or thrown away" } as Record<string, string>)[lineOf(s, bin)!.trap] === text;
  function answer(a: "wait" | "take") {
    if (guided && a === "take") return no("Then your count is wrong before it is finished. Try the other answer.");
    doIt({ do: "answer", answer: a });
    if (a === "take") world.current?.stage.lend(s.ask.bin, s.ask.qty);
    sim.tell(a === "take" ? `${s.ask.qty} pcs were taken from ${s.ask.bin}.` : "Answer sent.");
  }
  function send() {
    doIt({ do: "send", now: Date.now() });
    const r = live.current;
    if (!r.sent) return;
    look(null);
    world.current?.beep();
    const m = result(s, r);
    setTimeout(() => {
      sim.setPhase("done");
      onFinish({ score: m.score, passed: m.passed, seconds: (r.endedAt! - r.startedAt) / 1000, guided });
    }, sim.calm ? 0 : 1900);
  }

  const dock = focus && (
    <>
      {box && (
        <>
          <button type="button" className={quiet} onClick={() => look(`bin:${run.open}`)}>
            <Undo2 className="size-4" /> Put back
          </button>
          <button
            type="button"
            className={quiet}
            onClick={() => {
              if (box.state !== "open") return sim.tell(box.state === "damaged" ? "It is wet and crushed. Leave it closed." : "The tape is not cut. Trust the label and keep it closed.");
              setLid(!lid);
              world.current?.stage.open(box.id, !lid);
              doIt({ do: "open", box: box.id });
            }}
          >
            <PackageOpen className="size-4" /> {lid ? "Close" : "Open"}
            {wide && " the box"}
          </button>
          <button
            type="button"
            className={quiet}
            onClick={() => {
              const to = bearing(box.code).bin;
              if (to === run.open) return no(`${box.code} belongs in this bin.`);
              doIt({ do: "move", box: box.id });
              world.current?.stage.move(box.id);
              look(`bin:${run.open}`);
              sim.tell(`${box.id} is in ${to} now.`);
            }}
          >
            <ArrowLeftRight className="size-4" /> {wide ? "Move to its own bin" : "Own bin"}
          </button>
          <button
            type="button"
            className={quiet}
            onClick={() => {
              if (guided && box.state !== "damaged") return no("This box is not damaged. Keep it.");
              doIt({ do: "aside", box: box.id });
              world.current?.stage.aside(box.id);
              look(`bin:${run.open}`);
              sim.tell(`${box.id} is in the red bin.`);
            }}
          >
            <PackageX className="size-4" /> {wide ? "Damaged, red bin" : "Red bin"}
          </button>
        </>
      )}
      {focus.startsWith("bin:") && (
        <>
          <span className="px-3 font-medium">{wide ? "Click" : "Tap"} a box to pick it up. Drag to look around.</span>
          {!out && (
            <button
              type="button"
              className={quiet}
              onClick={() => {
                setOut(true);
                doIt({ do: "pull", bin: run.open! });
                world.current?.stage.pullOut(run.open!);
              }}
            >
              <MoveDown className="size-4" /> Pull the bin out
            </button>
          )}
          <button type="button" className={quiet} onClick={() => look(null)}>
            Step back
          </button>
        </>
      )}
      {focus === "slip" && (
        <button type="button" className={main} onClick={() => look(`bin:${run.open}`)}>
          <Undo2 className="size-4" /> Put it back
        </button>
      )}
      {focus === "task" && (
        <button type="button" className={main} onClick={() => look(null)}>
          {guided && coming.id !== "task" ? `Next: ${coming.title.replace(/^\w/, (c) => c.toLowerCase())}` : "I have read it"}
        </button>
      )}
    </>
  );

  const off = s.lines.filter((l) => run.counted[l.bin] && run.counted[l.bin].qty !== l.system);
  const words = "Count five bins in rack B. Find out why numbers differ, then send the count for sign-off.";
  return (
    <Frame
      sim={sim}
      guided={guided}
      intro={{ guided: words, test: words }}
      onStart={(t) => setRun((live.current = newRun(t)))}
      onLeave={onLeave}
      onNew={onNew}
      step={step}
      onHandheld={onHandheld}
      ppe={run.ppe}
      meter={
        <>
          <p className="text-xs text-white/80 max-sm:sr-only">Bins counted</p>
          <p className="font-semibold tabular-nums">
            {done} of {s.lines.length}
          </p>
          <p className="text-xs text-white/80 tabular-nums">{clock(secs)}</p>
        </>
      }
      dock={dock}
      onBack={() => look(box || focus === "slip" ? `bin:${run.open}` : null)}
      handheld={
        <Handheld
          s={s}
          run={run}
          page={page}
          first={first}
          guided={guided}
          onCount={count}
          onAgain={again}
          onReason={reason}
          onPage={setPage}
          onAnswer={answer}
          onSend={send}
          className="h-full"
        />
      }
      verdict={phase === "done" ? result(s, run) : null}
      outcome={
        <>
          Counted in <b className="font-semibold tabular-nums">{clock(secs)}</b>. {off.length === 0 ? "You reported no differences." : `You reported ${off.length === 1 ? "a difference" : "differences"} in ${off.map((l) => l.bin).join(" and ")}.`}
        </>
      }
    />
  );
}
