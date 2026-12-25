"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArchiveRestore, Check, FileText, Hand, PackageCheck, PackageX, PenLine, RotateCw, Scissors, Tag as TagIcon, Undo2 } from "lucide-react";
import type { Engine } from "../engine";
import { Frame, main, quiet, Rounds, useSim, type RoundProps, type SimProps } from "../Frame";
import { Handheld } from "./Handheld";
import { deliveryStage } from "./stage";
import { act, busyHands, inHands, labelsOf, makeScenario, newRun, nextStep, objection, onBench, orderOf, REMARKS, result, truth, where, type Act, type Run } from "@/lib/training/delivery";
import { bearing } from "@/lib/training/pick";
import { clock, PPE, type Ppe } from "@/lib/training/sim";
import { cn } from "@/lib/utils";

/** Topic 2: a delivery stands by the door. Check it, sign for what really came, count it, label it and shelve it. */
export const Simulation = (p: SimProps) => <Rounds {...p} Round={Round} />;

const ROOM = { noPallet: true };
/** the thing in the room a close-up belongs to */
const rootOf = (f: string) => (f.startsWith("carton:") ? "pallet" : f.startsWith("piece:") ? "bench" : f.startsWith("box:") ? "bin" : f === "write" ? "note" : f);

function Round({ guided, seed, onFinish, onLeave, onNew }: RoundProps) {
  const s = useMemo(() => makeScenario(seed), [seed]);
  const [run, setRun] = useState<Run>(() => newRun(0));
  const live = useRef(run);
  /** something is moving: no buttons until it is done */
  const [wait, setWait] = useState(false);
  /** the note was opened to read it, so the step stays with it until the person moves on */
  const [reading, setReading] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const side = useRef<(carton: string, side: number) => void>(() => {});

  const stage = useCallback((e: Engine) => deliveryStage(e, s, { side: (c, n) => side.current(c, n) }), [s]);
  const doIt = (a: Act) => setRun((live.current = act(s, live.current, a)));
  /** Does it, unless the guided run knows better. */
  const attempt = (a: Act) => {
    const no = guided ? objection(s, live.current, a) : null;
    if (no) {
      sim.world.current?.refuse();
      sim.tell(no);
      return false;
    }
    doIt(a);
    return true;
  };
  const sim = useSim({
    stage,
    room: ROOM,
    enter() {
      if (live.current.ppe.length === 3) return;
      doIt({ do: "enter" });
      if (guided) sim.tell("Stop. Go back and put on your safety gear first.");
    },
    // what a click in the room means
    use(id) {
      const r = live.current;
      const st = sim.world.current?.stage;
      if (!st) return;
      if (id in PPE) {
        const item = id as Ppe;
        if (r.ppe.includes(item)) return;
        doIt({ do: "wear", item });
        sim.world.current?.wear(item);
        return sim.tell(`${PPE[item]} on.`);
      }
      if (id === "note" || (id === "po" && sim.wide)) {
        const known = r.readNote;
        setReading(guided && !known);
        doIt({ do: "readNote" });
        // in the guided run the paper opens where the writing goes, once that is the next step
        return look(guided && known && r.signedAt === null && ["remarks", "sign"].includes(nextStep(s, r).id) ? "write" : "note");
      }
      if (id === "po") return look("po");
      if (id === "pallet") return busyHands(s, r) ? sim.tell("Your hands are full. Put down what you carry first.") : look("pallet");
      if (id.startsWith("carton:")) {
        const no = guided ? (r.signedAt === null ? objection(s, r, { do: "look", carton: id.slice(7), side: 0 }) : objection(s, r, { do: "take", carton: id.slice(7) })) : null;
        if (!no) return look(id);
        sim.world.current?.refuse();
        return sim.tell(no);
      }
      if (id === "bench") {
        const c = inHands(s, r);
        if (c) {
          doIt({ do: "place" });
          st.placeCarton(c.id);
          return look("bench");
        }
        return onBench(s, r) ? look("bench") : sim.tell("Nothing to open yet. Bring a carton here.");
      }
      if (id.startsWith("piece:") || id.startsWith("box:")) return look(id);
      if (id === "hold") {
        if (r.tray !== "bench") return;
        return r.hold.length ? look("hold") : sim.tell("For wrong and damaged pieces. It is empty.");
      }
      if (id === "cage") return r.tray === "hands" ? look("cage") : sim.tell("For parts nobody may use. Bring the red tray here.");
      if (id === "printer") return r.labels === "printer" ? look("printer") : sim.tell(r.labels === "hand" ? "You have the labels already." : "Nothing printed yet. Print labels on the handheld.");
      if (id === "boxes") return r.packed.length && !r.carrying ? look("boxes") : sim.tell("Good pieces go in here, in their stock box.");
      if (id === "red") return sim.tell("For stock that got damaged in here. Problems with a delivery go in the ON HOLD cage.");
      if (id.startsWith("bin:")) {
        if (!r.carrying || r.packed.every((b) => r.shelved[b.carton])) return sim.tell("Nothing to put here yet.");
        sim.world.current?.beep();
        setChosen(null);
        return look(id);
      }
    },
  });
  const { focus, phase, world, wide, calm } = sim;
  const st = () => world.current!.stage;
  const look = (f: string | null) => {
    if (f !== "note") setReading(false);
    sim.go(f);
  };
  side.current = (carton, n) => {
    if (phase !== "on" || live.current.signedAt !== null) return;
    doIt({ do: "look", carton, side: n });
    if (live.current.seen[carton]?.length === 4) st().ticked(carton);
  };
  const later = (ms: number, then: () => void) => {
    setWait(true);
    setTimeout(() => {
      setWait(false);
      then();
    }, calm ? 60 : ms);
  };

  const coming = nextStep(s, run);
  const root = focus && rootOf(focus);
  const onHandheld = ["order", "count", "receive", "print", "finish"].includes(coming.id) && !reading && !wait;
  const step = reading
    ? { id: "note", title: "Read the delivery note", hint: wide ? 'Right: what the supplier says it sent. Left: what we ordered. The order number and the supplier must match. Then press "Next" below.' : 'Find the order number and the supplier. Then press "Next" below it.', at: "note" }
    : coming;
  const first = guided && !run.order && step.id !== "order" ? step : null;
  const secs = Math.max(0, ((run.endedAt ?? sim.now) - run.startedAt) / 1000);
  const driver = Math.max(0, ((run.signedAt ?? run.endedAt ?? sim.now) - run.startedAt) / 1000);

  // the box that waits for a label is lifted a little
  const bare = run.packed.find((b) => !(b.carton in run.stuck)) ?? null;
  const labels = labelsOf(s, run).filter((l) => !Object.values(run.stuck).includes(l.line));
  const sticking = focus === "boxes" && run.labels === "hand" && !!bare && labels.length > 0;
  const upNext = sticking ? bare!.carton : null;
  useEffect(() => {
    if (focus === "boxes") world.current?.stage.next(upNext);
  }, [focus, upNext, world]);

  function sign() {
    if (!attempt({ do: "sign", now: Date.now() })) return;
    st().sign();
    later(1700, () => {
      const back = s.cartons.find((c) => c.line === null && where(live.current, c.id) === "back");
      if (back) st().driverTakes(back.id);
      sim.tell(back ? "The driver leaves and takes the other company's carton back." : "The driver leaves.");
    });
  }
  function pack() {
    const c = onBench(s, live.current)!;
    if (!attempt({ do: "pack" })) return;
    st().pack(c.id, live.current.packed.find((b) => b.carton === c.id)?.packets ?? []);
    later(2300, () => look(null));
  }
  function finish() {
    if (!attempt({ do: "finish", now: Date.now() })) return;
    const r = live.current;
    const m = result(s, r);
    world.current?.beep();
    setTimeout(() => {
      sim.setPhase("done");
      onFinish({ score: m.score, passed: m.passed, seconds: (r.endedAt! - r.startedAt) / 1000, guided });
    }, calm ? 0 : 1100);
  }

  const bench = onBench(s, run);
  const cut = !!bench && run.cut.includes(bench.id);
  const carton = focus?.startsWith("carton:") ? s.cartons.find((c) => c.id === focus.slice(7))! : null;
  const sides = carton ? (run.seen[carton.id]?.length ?? 0) : 0;
  const piece = focus?.startsWith("piece:") ? focus.slice(6) : null;
  const waiting = run.packed.filter((b) => !run.shelved[b.carton]);
  const nameOf = (id: string) => {
    const l = labelsOf(s, run).find((x) => x.line === run.stuck[id]);
    return l ? l.id : `No label ${run.packed.findIndex((b) => b.carton === id) + 1}`;
  };
  const back = () => look(focus === "write" && !guided ? "note" : carton ? "pallet" : piece ? "bench" : focus?.startsWith("box:") ? `bin:${bearing(s.stock.find((b) => b.id === focus.slice(4))!.code).bin}` : null);
  // the work here is done: the way back is the main button and says what comes next
  const over = guided && !onHandheld && (reading ? false : root !== null && coming.at !== root);
  const leave = (
    <button type="button" className={reading || over ? main : quiet} onClick={() => look(null)}>
      {reading || over ? `Next: ${(reading ? coming : step).title.replace(/^[A-Z](?=[a-z])/, (x) => x.toLowerCase())}` : "Step back"}
    </button>
  );
  const chip = (on: boolean) => cn(quiet, on && "bg-white text-[#14171b] hover:bg-white/90");

  const dock = focus && !wait && (
    <>
      {(focus === "note" || focus === "write") && (
        <>
          {focus === "write" && run.signedAt === null && (
            <>
              {REMARKS.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  aria-pressed={run.remarks.includes(x.id)}
                  className={chip(run.remarks.includes(x.id))}
                  onClick={() => {
                    if (!attempt({ do: "remark", id: x.id })) return;
                    st().remarks(live.current.remarks);
                    later(run.remarks.length < live.current.remarks.length ? 1200 : 100, () => {});
                  }}
                >
                  {run.remarks.includes(x.id) && <Check className="size-4" />} {x.name}
                </button>
              ))}
              <button type="button" className={!guided || step.id === "sign" ? main : quiet} onClick={sign}>
                <PenLine className="size-4" /> Sign
              </button>
            </>
          )}
          {focus === "note" && run.signedAt === null && !reading && (!guided || step.id === "remarks" || step.id === "sign") && (
            <button type="button" className={main} onClick={() => sim.go("write")}>
              <PenLine className="size-4" /> Write or sign
            </button>
          )}
          {!wide && focus === "note" && (
            <button type="button" className={quiet} onClick={() => sim.go("po")}>
              <FileText className="size-4" /> See our order
            </button>
          )}
          {leave}
        </>
      )}
      {focus === "po" && (
        <>
          <button type="button" className={quiet} onClick={() => sim.go("note")}>
            <FileText className="size-4" /> Delivery note
          </button>
          {leave}
        </>
      )}
      {focus === "pallet" && (
        <>
          {!over && <span className="px-3 font-medium">{wide ? "Click" : "Tap"} a carton to pick it up</span>}
          {leave}
        </>
      )}
      {carton && (
        <>
          <button type="button" className={run.signedAt === null && sides < 4 ? main : quiet} onClick={() => st().turnCarton()}>
            <RotateCw className="size-4" /> Turn
            {guided && run.signedAt === null && <span className="text-white/80 tabular-nums">{sides} of 4 sides</span>}
          </button>
          {run.signedAt !== null && !bench && (
            <button
              type="button"
              className={main}
              onClick={() => {
                if (!attempt({ do: "take", carton: carton.id })) return;
                st().carryCarton(carton.id);
                look(null);
              }}
            >
              <Hand className="size-4" /> Carry to the bench
            </button>
          )}
          <button type="button" className={run.signedAt === null && sides === 4 ? main : quiet} onClick={back}>
            <Undo2 className="size-4" /> Put it down
          </button>
        </>
      )}
      {focus === "bench" && (
        <>
          {bench && !cut && (
            <button
              type="button"
              className={main}
              onClick={() => {
                doIt({ do: "cut" });
                setWait(true);
                st().cutTape(bench.id, () => setWait(false));
              }}
            >
              <Scissors className="size-4" /> Cut the tape
            </button>
          )}
          {bench && cut && (
            <>
              <span className="px-3 font-medium">{wide ? "Click" : "Tap"} a piece to pick it up</span>
              {bench.line !== null ? (
                <button type="button" className={!guided || step.id === "pack" ? main : quiet} onClick={pack}>
                  <PackageCheck className="size-4" /> Pack the good ones
                </button>
              ) : (
                <button
                  type="button"
                  className={main}
                  onClick={() => {
                    doIt({ do: "sendBack" });
                    st().sendBack(bench.id);
                    later(1700, () => look(null));
                  }}
                >
                  <Undo2 className="size-4" /> Not ours, close it
                </button>
              )}
            </>
          )}
          {leave}
        </>
      )}
      {piece && (
        <>
          <button type="button" className={quiet} onClick={back}>
            <Undo2 className="size-4" /> Put back
          </button>
          <button
            type="button"
            className={run.hold.includes(piece) ? quiet : main}
            onClick={() => {
              if (!attempt({ do: "hold", packet: piece })) return;
              st().hold(piece);
              back();
            }}
          >
            {run.hold.includes(piece) ? <ArchiveRestore className="size-4" /> : <PackageX className="size-4" />}
            {run.hold.includes(piece) ? "It is good after all" : "Wrong or damaged, put on hold"}
          </button>
        </>
      )}
      {focus === "hold" && (
        <>
          <button
            type="button"
            className={!guided || step.id === "tray" ? main : quiet}
            disabled={!!bench || busyHands(s, run)}
            onClick={() => {
              doIt({ do: "liftTray" });
              st().liftTray();
              look(null);
            }}
          >
            <Hand className="size-4" /> Pick up the tray
          </button>
          {leave}
        </>
      )}
      {focus === "cage" && run.tray === "hands" && (
        <button
          type="button"
          className={main}
          onClick={() => {
            const bad = s.order.lines.flatMap((l, i) => {
              const t = truth(s, i);
              return [t.wrong && `${t.wrong} x wrong for ${l.code}`, t.damaged && `${t.damaged} x ${l.code} wet`].filter((x) => typeof x === "string");
            });
            doIt({ do: "cage" });
            st().cageTray(bad);
            later(2500, () => {});
          }}
        >
          <ArchiveRestore className="size-4" /> Put it in the cage
        </button>
      )}
      {focus === "cage" && run.tray !== "hands" && leave}
      {focus === "printer" && (
        <>
          {run.labels === "printer" && (
            <button
              type="button"
              className={main}
              onClick={() => {
                doIt({ do: "takeLabels" });
                st().takeLabels();
                look(null);
              }}
            >
              <TagIcon className="size-4" /> Take the labels
            </button>
          )}
          {leave}
        </>
      )}
      {focus === "boxes" && (
        <>
          {sticking && (
            <>
              <span className="px-3 font-medium">Which label for this box?</span>
              {labels.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  className={main}
                  onClick={() => {
                    if (!attempt({ do: "stick", carton: bare!.carton, line: l.line })) return;
                    st().stick(bare!.carton, { id: l.id, code: l.code, pcs: l.pcs, received: s.today });
                    later(1000, () => {});
                  }}
                >
                  <TagIcon className="size-4" /> {l.code}
                </button>
              ))}
            </>
          )}
          {(!guided || step.id === "carry") && (
            <button
              type="button"
              className={sticking ? quiet : main}
              onClick={() => {
                doIt({ do: "carry" });
                st().carryBoxes();
                look(null);
              }}
            >
              <Hand className="size-4" /> Pick up the boxes
            </button>
          )}
          {leave}
        </>
      )}
      {focus.startsWith("bin:") && (
        <>
          {waiting.map((b) => (
            <button key={b.carton} type="button" aria-pressed={chosen === b.carton} className={chip(chosen === b.carton)} onClick={() => setChosen(b.carton)}>
              {nameOf(b.carton)}
            </button>
          ))}
          {!!waiting.length &&
            ([["Behind", true], ["In front", false]] as const).map(([name, behind]) => (
              <button
                key={name}
                type="button"
                className={main}
                disabled={!chosen}
                onClick={() => {
                  const bin = focus.slice(4);
                  if (!attempt({ do: "shelve", carton: chosen!, bin, behind })) return;
                  st().shelve(chosen!, bin, behind);
                  setChosen(null);
                  later(1400, () => {});
                }}
              >
                {name}
              </button>
            ))}
          {leave}
        </>
      )}
      {focus.startsWith("box:") && (
        <button type="button" className={quiet} onClick={back}>
          <Undo2 className="size-4" /> Put back
        </button>
      )}
    </>
  );

  return (
    <Frame
      sim={sim}
      guided={guided}
      intro={{ guided: "A delivery stands by the door and the driver waits. Check it, sign for it and put it on the shelves.", test: "A delivery stands by the door and the driver waits. Check it, sign for it and put it on the shelves." }}
      onStart={(t) => setRun((live.current = newRun(t)))}
      onLeave={onLeave}
      onNew={onNew}
      step={step}
      onHandheld={onHandheld}
      ppe={run.ppe}
      meter={
        run.signedAt === null ? (
          <>
            <p className="text-xs text-white/80 max-sm:sr-only">Driver waiting</p>
            <p className="font-semibold tabular-nums">{clock(driver)}</p>
          </>
        ) : (
          <>
            <p className="text-xs text-white/80 max-sm:sr-only">Since it arrived</p>
            <p className="font-semibold tabular-nums">{clock(secs)}</p>
          </>
        )
      }
      dock={dock}
      onBack={back}
      handheld={
        <Handheld
          s={s}
          run={run}
          first={first}
          onOrder={(id) => attempt({ do: "order", id })}
          onCount={(line, count) => attempt({ do: "count", line, count })}
          onReceive={() => attempt({ do: "receive" }) && world.current?.beep()}
          onPrint={() => {
            doIt({ do: "print" });
            st().print(labelsOf(s, live.current).map((l) => ({ id: l.id, code: l.code, pcs: l.pcs, received: s.today })));
          }}
          onFinish={finish}
          className="h-full"
        />
      }
      verdict={phase === "done" ? result(s, run) : null}
      outcome={
        <>
          The driver waited <b className="font-semibold tabular-nums">{clock(driver)}</b>. The whole delivery took <b className="font-semibold tabular-nums">{clock(secs)}</b>
          {orderOf(s, run) ? "." : ""}
        </>
      }
    />
  );
}
