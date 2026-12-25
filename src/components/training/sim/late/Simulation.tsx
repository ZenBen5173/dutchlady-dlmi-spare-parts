"use client";
import { useCallback, useMemo, useRef, useState } from "react";
import { CalendarCheck2, CalendarX2, FastForward, PackageOpen, Phone, PhoneOff, Undo2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { Engine } from "../engine";
import { Frame, main, quiet, Rounds, useSim, type RoundProps, type SimProps } from "../Frame";
import type { PinId } from "./board";
import { Handheld } from "./Handheld";
import { lateStage, type Caller, type Live } from "./stage";
import { ASSUMED } from "@/lib/downtime";
import { bearing } from "@/lib/training/pick";
import { act, dayName, days, makeScenario, MACHINE, mine, newRun, nextStep, result, rm, safe, simulate, stopCost, SUPPLIERS, type Act, type Run } from "@/lib/training/late";
import { PER_HOUR, PPE, type Ppe, type Step } from "@/lib/training/sim";
import { cn } from "@/lib/utils";

/** Topic 4: a supplier is late. Find out how long the stock lasts, cover the gap, and see what the days bring. */
export const Simulation = (p: SimProps) => <Rounds {...p} Round={Round} />;

const PINS: { id: PinId; name: string; icon: React.ElementType }[] = [
  { id: "runsOut", name: "Stock runs out", icon: CalendarX2 },
  { id: "arrives", name: "Delivery arrives", icon: CalendarCheck2 },
];
const WHO: Record<Caller, string> = { supplier: SUPPLIERS.late.name, maintenance: "Maintenance", production: "Production" };

function Round({ guided, seed, onFinish, onLeave, onNew }: RoundProps) {
  const s = useMemo(() => makeScenario(seed), [seed]);
  const [run, setRun] = useState<Run>(() => newRun(0));
  const [call, setCall] = useState<{ who: Caller; says: string } | null>(null);
  const [pin, setPin] = useState<PinId>("runsOut");
  const [sure, setSure] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [days_, setDays] = useState<Live | null>(null);
  const live = useRef(run);
  const doIt = (a: Act) => setRun((live.current = act(s, live.current, a)));

  const stage = useCallback((e: Engine) => lateStage(e, s), [s]);
  const bin = bearing(s.code).bin;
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
      const st = sim.world.current?.stage;
      if (r.started) return;
      if (id in PPE) {
        const item = id as Ppe;
        if (r.ppe.includes(item)) return;
        doIt({ do: "wear", item });
        sim.world.current?.wear(item);
        return sim.tell(`${PPE[item]} on.`);
      }
      if (id === "answer") return answer();
      if (id.startsWith("call:")) return call || dial(id.slice(5) as Caller);
      if (id.startsWith("pin:")) return setPin(id.slice(4) as PinId);
      if (id.startsWith("cell:")) return put(Number(id.slice(5)) - s.today);
      if (id.startsWith("box:")) {
        setOpen(null);
        return look(id);
      }
      if (id.startsWith("bin:")) {
        const code = id.slice(4);
        if (code !== bin) {
          sim.world.current?.refuse();
          return sim.tell(`This is ${code}. The late part is in ${bin}.`);
        }
        sim.world.current?.beep();
        return look(id);
      }
      if (id === "phone") return look("phone");
      if (id === "pc") {
        if (!r.answered) return sim.tell("Answer the phone first. It is ringing.");
        doIt({ do: "readMail" });
        return look("pc");
      }
      if (id === "board") {
        doIt({ do: "sawPlan" });
        st?.moveOverhaul(r.plan.moved);
        return look("board");
      }
      if (id === "window") return look("days");
      if (id === "red") sim.tell("For damaged stock.");
    },
  });
  const { focus, phase, world, wide } = sim;
  const st = () => world.current?.stage;
  function look(f: string | null) {
    setSure(false);
    if (call && f !== "phone") hangUp();
    sim.go(f);
  }

  // ---- phone
  function answer() {
    st()?.answer();
    doIt({ do: "answer" });
    setCall({ who: "supplier", says: "Good morning. Bad news: one of your orders will be late. All the details are in my email." });
  }
  function dial(who: Caller) {
    st()?.call(who);
    setCall({ who, says: { supplier: "Selat Bearings, good morning.", maintenance: "Maintenance, good morning.", production: "Production, good morning." }[who] });
  }
  function hangUp() {
    st()?.hangUp();
    setCall(null);
  }
  const say = (says: string) => setCall((c) => c && { ...c, says });
  const before = s.overhaul.day < s.arrives;

  // ---- planner
  function put(day: number) {
    if (day < 0) return sim.tell("That day is already over.");
    doIt({ do: "pin", what: pin, day });
    st()?.pin(pin, day + s.today);
    // the other magnet comes next, once this one hangs where it should
    if (guided ? nextStep(s, live.current).id !== "runout" : live.current[pin === "runsOut" ? "arrives" : "runsOut"] === null) setPin(pin === "runsOut" && live.current.arrives === null ? "arrives" : pin);
  }
  function start() {
    if (!guided && !sure) return setSure(true);
    doIt({ do: "start", now: Date.now() });
    sim.go("days");
    st()?.run(simulate(s, live.current.plan), setDays);
  }
  function finish() {
    const r = live.current;
    const m = result(s, r);
    sim.setPhase("done");
    onFinish({ score: m.score, passed: m.passed, seconds: (r.endedAt! - r.startedAt) / 1000, guided });
  }

  const coming = nextStep(s, run);
  const box = focus?.startsWith("box:") ? mine(s).find((b) => b.id === focus.slice(4)) : undefined;
  const story = useMemo(() => simulate(s, run.plan), [s, run.plan]);
  // while something is open the step says which button to press there
  const step: Step = run.started
    ? { id: "days", title: days_?.over ? "Look at the display" : days_?.stop ? "The machine has stopped" : "The days go by", hint: days_?.over ? 'Then press "See your result".' : "Watch the shelf, the planner and the line.", at: null }
    : focus === "phone" && call
      ? { ...coming, id: `talk-${coming.id}`, title: call.who === "supplier" && !run.readMail ? "Listen to the supplier" : `Talk to ${WHO[call.who].toLowerCase()}`, hint: "Choose what to say below. Then end the call.", at: null }
      : focus === "phone" && coming.id === "phone"
        ? { ...coming, hint: 'Press "Pick up" below.' }
        : focus === "phone" && ["maintenance", "move", "production"].includes(coming.id)
          ? { ...coming, hint: `Press "${coming.id === "production" ? "Production" : "Maintenance"}" below.` }
          : focus === "pc"
            ? { id: "mail", title: "Read the email", hint: "Which part, which order, what new date? Then press the button below it.", at: null }
            : box
              ? { ...coming, title: open === box.id ? "Count what is in it" : "Open the box", hint: open === box.id ? (box.damaged ? "Wet and rusty. These do not count. Put it back." : `The label says ${box.pcs}. Is that right? Then put it back.`) : "Press the button below it.", at: null }
              : focus?.startsWith("bin:") && coming.id === "count"
                ? { ...coming, title: "Open every box", hint: `${wide ? "Click" : "Tap"} a box to pick it up. ${run.opened.length} of ${mine(s).length} opened.` }
                : focus === "board" && coming.id === "runout"
                  ? { ...coming, title: run.runsOut === null ? coming.title : "Not that day. Do the sum again" }
                  : focus === "board" && coming.id === "go"
                    ? { ...coming, hint: 'Press "Let the days run" below.' }
                    : coming;
  const here = ["part", "save", "cover", "record", "follow"].includes(coming.id);
  const onHandheld = here && !(focus && ["phone", "pc"].includes(focus)) && !box && !run.started;

  const dock = focus && (
    <>
      {focus === "phone" && call && (
        <div className="basis-full px-2 pt-1 pb-0.5" role="status">
          <p className="text-xs text-white/75">{WHO[call.who]}</p>
          <p className="max-w-md font-medium">{call.says}</p>
        </div>
      )}
      {focus === "phone" && !run.answered && (
        <button type="button" className={main} onClick={answer}>
          <Phone className="size-4" /> Pick up
        </button>
      )}
      {focus === "phone" && run.answered && !call && (["maintenance", "production", "supplier"] as const).map((w) => (
        <button key={w} type="button" className={guided && ((w === "maintenance" && ["maintenance", "move"].includes(coming.id)) || coming.id === w) ? main : quiet} onClick={() => dial(w)}>
          <Phone className="size-4" /> {WHO[w]}
        </button>
      ))}
      {call?.who === "maintenance" && !run.told.includes("maintenance") && (
        <button
          type="button"
          className={main}
          onClick={() => {
            doIt({ do: "tell", who: "maintenance" });
            say(before ? `Good that you call now. The overhaul on ${dayName(s, s.overhaul.day)} takes ${s.overhaul.needs} of them.` : `Good that you call now. The overhaul is on ${dayName(s, s.overhaul.day)}, after the delivery.`);
          }}
        >
          Tell them {s.code} is late
        </button>
      )}
      {call?.who === "maintenance" && run.told.includes("maintenance") && before && !run.askedMove && (
        <button
          type="button"
          className={main}
          onClick={() => {
            doIt({ do: "askMove" });
            say(s.overhaul.movable ? `Yes. ${dayName(s, s.overhaul.to)} is also possible. Shall I move it?` : "No. The contractor is booked for that day. It has to stay.");
          }}
        >
          Can the overhaul move?
        </button>
      )}
      {call?.who === "maintenance" && run.askedMove && s.overhaul.movable && (
        <button
          type="button"
          className={run.plan.moved ? quiet : main}
          onClick={() => {
            const yes = !run.plan.moved;
            doIt({ do: "move", yes });
            say(`Done. The overhaul is on ${dayName(s, yes ? s.overhaul.to : s.overhaul.day)}.`);
          }}
        >
          {run.plan.moved ? "Move it back" : `Move it to ${dayName(s, s.overhaul.to)}`}
        </button>
      )}
      {call?.who === "production" && !run.told.includes("production") && (
        <button
          type="button"
          className={main}
          onClick={() => {
            doIt({ do: "tell", who: "production" });
            say(`Thank you. Then we can plan around it. If the filler stops, we lose about ${rm(PER_HOUR)} an hour.`);
          }}
        >
          Tell them {s.code} is late
        </button>
      )}
      {call?.who === "supplier" && run.readMail && (
        <button type="button" className={quiet} onClick={() => say(`Yes. By express it comes on ${dayName(s, s.expressDay)}, for ${rm(ASSUMED.express_fee)}. You can order it on your handheld.`)}>
          Can it come faster?
        </button>
      )}
      {focus === "phone" && call && (
        <button type="button" className={call.who === "supplier" || run.told.includes(call.who) ? main : quiet} onClick={hangUp}>
          <PhoneOff className="size-4" /> {!run.readMail ? "Thank you, I will read it" : "End the call"}
        </button>
      )}

      {box && open !== box.id && (
        <button
          type="button"
          className={main}
          onClick={() => {
            setOpen(box.id);
            doIt({ do: "open", box: box.id });
            st()?.openBox(box.id);
          }}
        >
          <PackageOpen className="size-4" /> Open the box
        </button>
      )}
      {box && (
        <button type="button" className={open === box.id ? main : quiet} onClick={() => look(`bin:${bin}`)}>
          <Undo2 className="size-4" /> Put back
        </button>
      )}
      {focus.startsWith("bin:") && <span className="px-3 font-medium">{wide ? "Click" : "Tap"} a box to pick it up</span>}

      {focus === "board" && !sure && (
        <>
          {PINS.map(({ id, name, icon: Icon }) => (
            <button key={id} type="button" aria-pressed={pin === id} className={cn(quiet, "relative max-sm:px-3", pin === id && (id === "runsOut" ? "bg-[#c4161d] hover:bg-[#d3262d]" : "bg-[#2454b8] hover:bg-[#3465cb]"))} onClick={() => setPin(id)}>
              <Icon className="size-4" />
              <span className="text-left">
                <span className="block">{name}</span>
                <span className="block text-xs font-normal text-white/85">{run[id] === null ? `${wide ? "Click" : "Tap"} a day` : dayName(s, run[id])}</span>
              </span>
            </button>
          ))}
          <button type="button" className={guided && coming.id === "go" ? main : quiet} disabled={guided && coming.id !== "go"} onClick={start}>
            <FastForward className="size-4" /> Let the days run
          </button>
        </>
      )}
      {focus === "board" && sure && (
        <>
          <span className="px-3 font-medium">Are you done? Time does not go back.</span>
          <button type="button" className={quiet} onClick={() => setSure(false)}>
            Not yet
          </button>
          <button type="button" className={main} onClick={start}>
            Yes, let the days run
          </button>
        </>
      )}

      {focus === "days" && !run.started && <span className="px-3 font-medium">The {MACHINE} needs a new bearing every {days(s.every)}</span>}
      {focus === "days" && run.started && days_ && (
        <AnimatePresence mode="wait" initial={false}>
          <motion.p key={days_.say || "day"} role="status" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} className="flex min-h-11 items-center px-3 text-center font-medium">
            {days_.say || dayName(s, days_.day)}
          </motion.p>
        </AnimatePresence>
      )}
      {focus === "days" && days_?.over && (
        <button type="button" className={main} onClick={finish}>
          See your result
        </button>
      )}

      {!box && !run.started && !call && !sure && (
        <button type="button" className={focus === "pc" ? main : quiet} onClick={() => look(null)}>
          {focus === "pc" ? "I have read it" : "Step back"}
        </button>
      )}
    </>
  );

  const gap = run.runsOut;
  return (
    <Frame
      sim={sim}
      guided={guided}
      intro={{ guided: "A supplier calls: bearings for the filler will be late. Make sure the machine does not stop.", test: "A supplier calls: bearings for the filler will be late. Make sure the machine does not stop. When you are ready, let the days run at the wall planner." }}
      onStart={(t) => {
        setRun((live.current = newRun(t)));
        st()?.ring();
      }}
      onLeave={onLeave}
      onNew={onNew}
      step={step}
      onHandheld={onHandheld}
      ppe={run.ppe}
      meter={
        days_?.stop ? (
          <>
            <p className="text-xs text-white/80">{days_.over ? "This stop cost" : "Machine stopped"}</p>
            <p className="text-lg font-semibold text-[#ff9592] tabular-nums">{rm(days_.lost)}</p>
            <p className="text-xs tabular-nums">{days_.hours} hours</p>
          </>
        ) : days_ ? (
          <>
            <p className="text-xs text-white/80">{dayName(s, days_.day)}</p>
            <p className="font-semibold tabular-nums">{days_.left} left</p>
          </>
        ) : gap === null ? (
          <>
            <p className="text-xs text-white/80">Today</p>
            <p className="font-semibold tabular-nums">{dayName(s, 0)}</p>
          </>
        ) : (
          <>
            <p className="text-xs text-white/80">Stock runs out</p>
            <p className="font-semibold tabular-nums">{dayName(s, gap)}</p>
            <p className="text-xs text-[#ff9592] tabular-nums">in {days(gap)}</p>
          </>
        )
      }
      dock={dock}
      dockKey={focus ? `${focus.split(":")[0]}${call ? "-call" : ""}` : undefined}
      onBack={() => (run.started ? undefined : box ? look(`bin:${bin}`) : look(null))}
      handheld={<Handheld s={s} run={run} step={guided && !run.started ? step : null} here={onHandheld} live={days_} onAct={doIt} className="h-full" />}
      verdict={phase === "done" ? result(s, run) : null}
      outcome={
        story.stop ? (
          <>
            The stop cost <b className="font-semibold">{rm(story.stop.cost)}</b>: {story.stop.hours} hours x {rm(PER_HOUR)}{story.stop.rescue ? `, and ${rm(story.stop.rescue)} for express` : ""}. You had spent <b className="font-semibold">{rm(story.spent)}</b> to prevent it.
          </>
        ) : safe(s, run.plan) ? (
          <>
            You spent <b className="font-semibold">{rm(story.spent)}</b>. A stop would have cost about <b className="font-semibold">{rm(stopCost(s))}</b>.
          </>
        ) : undefined
      }
    />
  );
}
