"use client";
import { useCallback, useMemo, useRef, useState } from "react";
import { PackageX, RulerDimensionLine, Undo2 } from "lucide-react";
import { motion } from "motion/react";
import type { Engine } from "../engine";
import { Frame, main, quiet, Rounds, useSim, type RoundProps, type SimProps } from "../Frame";
import { Handheld } from "./Handheld";
import { pickStage } from "./stage";
import { act, bearing, makeScenario, newRun, nextStep, result, type Act, type Dim, type Run } from "@/lib/training/pick";
import { clock, cost, PPE, type Ppe } from "@/lib/training/sim";

const DIMS: [Dim, string][] = [["bore", "Hole"], ["outer", "Outside"], ["width", "Width"]];

/** Topic 1: a machine has stopped. Find, take, record and hand over the right bearing. */
export const Simulation = (p: SimProps) => <Rounds {...p} Round={Round} />;

function Round({ guided, seed, onFinish, onLeave, onNew }: RoundProps) {
  const s = useMemo(() => makeScenario(seed), [seed]);
  const [run, setRun] = useState<Run>(() => newRun(0));
  const [dim, setDim] = useState<Dim | null>(null);
  const [qty, setQty] = useState(1);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);
  const live = useRef(run);
  const doIt = (a: Act) => setRun((live.current = act(s, live.current, a)));

  const stage = useCallback((e: Engine) => pickStage(e, s), [s]);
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
      if (id.startsWith("box:")) {
        setQty(1);
        return look(id);
      }
      if (id.startsWith("bin:")) {
        const code = id.slice(4);
        const right = r.chosen && bearing(r.chosen).bin === code;
        if (r.taken && right) return look(id);
        if (!r.chosen) {
          sim.world.current?.refuse();
          return sim.tell("Find the part on the handheld first.");
        }
        doIt({ do: "scanShelf", bin: code });
        if (!right) {
          sim.world.current?.refuse();
          setNotice({ ok: false, text: `This is ${code}. Go to ${bearing(r.chosen).bin}.` });
          return sim.tell(`Wrong shelf. This is ${code}.`);
        }
        sim.world.current?.beep();
        setNotice({ ok: true, text: "Right shelf. Choose a box." });
        return look(id);
      }
      if (id in PPE) {
        const item = id as Ppe;
        if (r.ppe.includes(item)) return;
        doIt({ do: "wear", item });
        sim.world.current?.wear(item);
        return sim.tell(`${PPE[item]} on.`);
      }
      if (id === "job") {
        doIt({ do: "readJob" });
        return look("job");
      }
      if (id === "worn") return look("worn");
      if (id === "tray") return r.taken ? look("tray") : sim.tell("Nothing to hand over yet.");
      if (id === "red") sim.tell("For damaged stock. Open a bin, pick up the box and set it aside.");
    },
  });
  const { focus, phase, world, wide } = sim;
  const look = (f: string | null) => {
    setDim(null);
    sim.go(f);
  };

  const box = focus?.startsWith("box:") ? s.boxes.find((b) => b.id === focus.slice(4))! : null;
  const coming = nextStep(s, run);
  // while the card is open the step is still reading it, so the words match the button below
  const step = focus === "job" ? { id: "job", title: "Read the job card", hint: `Then press "${guided ? "Next" : "I have read it"}" below it.`, at: "job" } : coming;
  const first = guided && ["job", "ppe", "size"].includes(step.id) ? step : null;
  const secs = Math.max(0, ((run.endedAt ?? sim.now) - run.startedAt) / 1000);

  function hand() {
    doIt({ do: "hand", now: Date.now() });
    world.current?.stage.hand();
    const r = live.current;
    const m = result(s, r);
    setTimeout(() => {
      sim.setPhase("done");
      onFinish({ score: m.score, passed: m.passed, seconds: (r.endedAt! - r.startedAt) / 1000, guided });
    }, sim.calm ? 0 : 1100);
  }

  const dock = focus && (
    <>
      {focus === "worn" &&
        DIMS.map(([d, name]) => (
          <button
            key={d}
            type="button"
            aria-pressed={dim === d}
            className={dim === d ? main : quiet}
            onClick={() => {
              setDim(d);
              world.current?.stage.measure(d);
              doIt({ do: "measure", dim: d });
            }}
          >
            <RulerDimensionLine className="size-4" /> {name}
            {dim === d && <Reading value={bearing(s.code)[d]} />}
          </button>
        ))}
      {box && (
        <>
          <button type="button" className={quiet} onClick={() => look(`bin:${bearing(box.code).bin}`)}>
            <Undo2 className="size-4" /> Put back
          </button>
          <button
            type="button"
            className={quiet}
            onClick={() => {
              doIt({ do: "aside", box: box.id });
              world.current?.stage.aside(box.id);
              look(`bin:${bearing(box.code).bin}`);
              sim.tell(guided && !box.damaged ? `${box.id} was not damaged. Only damaged stock goes there.` : `${box.id} is in the red bin.`);
            }}
          >
            <PackageX className="size-4" /> Damaged, set aside
          </button>
          {!run.taken && (
            <span className="flex items-center gap-1 rounded-xl bg-white/10 pl-1">
              <button type="button" aria-label="One less" className="grid size-10 place-items-center rounded-lg text-lg hover:bg-white/15 disabled:opacity-40" disabled={qty <= 1} onClick={() => setQty(qty - 1)}>
                −
              </button>
              <output className="w-5 text-center font-semibold tabular-nums">{qty}</output>
              <button type="button" aria-label="One more" className="grid size-10 place-items-center rounded-lg text-lg hover:bg-white/15 disabled:opacity-40" disabled={qty >= box.pcs} onClick={() => setQty(qty + 1)}>
                +
              </button>
              <button
                type="button"
                className={main}
                onClick={() => {
                  doIt({ do: "take", box: box.id, qty });
                  world.current?.stage.take(box.id, qty);
                  look(null);
                }}
              >
                Take {qty}
              </button>
            </span>
          )}
        </>
      )}
      {focus.startsWith("bin:") && <span className="px-3 font-medium">{wide ? "Click" : "Tap"} a box to pick it up</span>}
      {focus.startsWith("bin:") && run.taken && !run.logged && (
        <button
          type="button"
          className={quiet}
          onClick={() => {
            doIt({ do: "putBack" });
            world.current?.stage.putBack();
          }}
        >
          <Undo2 className="size-4" /> Return what I took
        </button>
      )}
      {focus === "tray" && (
        <button type="button" className={main} onClick={hand} disabled={run.handed}>
          Hand over {run.taken?.qty} pcs
        </button>
      )}
      {!box && !run.handed && (
        <button type="button" className={focus === "job" ? main : quiet} onClick={() => look(null)}>
          {focus !== "job" ? "Step back" : guided && coming.id !== "job" ? `Next: ${coming.title.replace(/^\w/, (c) => c.toLowerCase())}` : "I have read it"}
        </button>
      )}
    </>
  );

  return (
    <Frame
      sim={sim}
      guided={guided}
      intro={{ guided: "A machine has stopped. Get the right part and put it in the green tray.", test: "A machine has stopped. Get the right part and put it in the green tray." }}
      onStart={(t) => setRun((live.current = newRun(t)))}
      onLeave={onLeave}
      onNew={onNew}
      step={step}
      onHandheld={step.id === "part" || step.id === "log"}
      ppe={run.ppe}
      meter={
        <>
          <p className="text-xs text-white/80 max-sm:sr-only">Machine stopped</p>
          <p className="font-semibold tabular-nums">{clock(secs)}</p>
          <p className="text-xs text-[#ff9592] tabular-nums">{cost(secs)}</p>
        </>
      }
      dock={dock}
      onBack={() => look(box ? `bin:${bearing(box.code).bin}` : null)}
      handheld={
        <Handheld
          s={s}
          run={run}
          notice={notice}
          first={first}
          onChoose={(c) => {
            setNotice(null);
            if (c) doIt({ do: "choose", code: c });
          }}
          onLog={(l) => doIt({ do: "log", ...l })}
          className="h-full"
        />
      }
      verdict={phase === "done" ? result(s, run) : null}
      outcome={
        <>
          Machine stopped for <b className="font-semibold tabular-nums">{clock(secs)}</b>, about <b className="font-semibold">{cost(secs)}</b> lost
        </>
      }
    />
  );
}

/** The size on the caliper, shown once its jaws have closed. */
function Reading({ value }: { value: number }) {
  return (
    <motion.span initial={{ opacity: 0, width: 0 }} animate={{ opacity: 1, width: "auto" }} transition={{ delay: 1.3 }} className="overflow-hidden tabular-nums whitespace-nowrap">
      {value} mm
    </motion.span>
  );
}
