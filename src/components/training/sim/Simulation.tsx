"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Circle, Footprints, HardHat, MousePointerClick, Move, PackageX, RulerDimensionLine, Smartphone, Undo2, Volume2, VolumeX, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Handheld } from "./Handheld";
import { clock, cost, Result } from "./Result";
import type { Focus, Use, World } from "./world";
import { act, bearing, makeScenario, newRun, nextStep, result, type Act, type Dim, type Ppe, type Run } from "@/lib/training/pick";
import { SPRING, tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

const PPE: Record<Ppe, string> = { shoes: "Shoes", vest: "Vest", gloves: "Gloves" };
const DIMS: [Dim, string][] = [["bore", "Hole"], ["outer", "Outside"], ["width", "Width"]];
const glass = "border border-white/12 bg-[#14171b]/82 text-white shadow-[0_12px_40px_-8px_rgb(0_0_0/0.6)] backdrop-blur-xl";
const action = "text-white flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-[background-color,transform] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-45";
const quiet = cn(action, "bg-white/12 hover:bg-white/22");
const main = cn(action, "bg-[#3e63dd] hover:bg-[#5472e4]");

export interface Finished {
  score: number;
  passed: boolean;
  seconds: number;
  guided: boolean;
}

/** The practical part: a store room to walk through, with a job to do and a mark at the end. Fills the window. */
export function Simulation({ mode, onFinish, onLeave }: { mode: "guided" | "test"; onFinish: (f: Finished) => void; onLeave: () => void }) {
  const [round, setRound] = useState(() => ({ guided: mode === "guided", seed: mode === "guided" ? 0 : 1 + Math.floor(Math.random() * 9999) }));
  useEffect(() => {
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = "hidden";
    return () => void (html.style.overflow = before);
  }, []);
  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-[#0e1114] select-none">
      <Round
        key={round.seed}
        {...round}
        onFinish={onFinish}
        onLeave={onLeave}
        onNew={(guided) => setRound((r) => ({ guided, seed: guided ? -1 - Math.floor(Math.random() * 9999) : r.seed + 1 + Math.floor(Math.random() * 99) }))}
      />
    </div>
  );
}

function Round({ guided, seed, onFinish, onLeave, onNew }: { guided: boolean; seed: number; onFinish: (f: Finished) => void; onLeave: () => void; onNew: (guided: boolean) => void }) {
  const calm = !!useReducedMotion();
  const s = useMemo(() => makeScenario(Math.max(0, seed)), [seed]);
  const [run, setRun] = useState<Run>(() => newRun(0));
  const [phase, setPhase] = useState<"loading" | "intro" | "on" | "done" | "failed">("loading");
  const [focus, setFocus] = useState<Focus>(null);
  const [dim, setDim] = useState<Dim | null>(null);
  const [qty, setQty] = useState(1);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);
  const [say, setSay] = useState<{ text: string; n: number } | null>(null);
  const [now, setNow] = useState(0);
  const [muted, setMuted] = useState(false);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const tag = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLDivElement>(null);
  const world = useRef<World | null>(null);

  const live = useRef({ run, focus, phase });
  live.current = { run, focus, phase };
  const tell = useCallback((text: string) => setSay({ text, n: Date.now() }), []);
  useEffect(() => {
    if (!say) return;
    const t = setTimeout(() => setSay(null), 4200);
    return () => clearTimeout(t);
  }, [say]);
  const go = useCallback((f: Focus) => {
    setDim(null);
    setFocus(f);
    world.current?.focus(f);
  }, []);
  const doIt = useCallback(
    (a: Act) => {
      const next = act(s, live.current.run, a);
      live.current.run = next;
      setRun(next);
      return next;
    },
    [s],
  );

  // what a click in the room means
  const use = useRef<(u: Use) => void>(() => {});
  use.current = (u) => {
    if (live.current.phase !== "on") return;
    const r = live.current.run;
    if (u.on === "box") {
      setQty(1);
      return go(`box:${u.id}`);
    }
    if (u.on === "bin") {
      const right = r.chosen && bearing(r.chosen).bin === u.code;
      if (r.taken && right) return go(`bin:${u.code}`);
      if (!r.chosen) {
        world.current?.refuse();
        return tell("Find the part on the handheld first.");
      }
      doIt({ do: "scanShelf", bin: u.code });
      if (!right) {
        world.current?.refuse();
        setNotice({ ok: false, text: `This is ${u.code}. Go to ${bearing(r.chosen).bin}.` });
        return tell(`Wrong shelf. This is ${u.code}.`);
      }
      world.current?.beep();
      setNotice({ ok: true, text: "Right shelf. Choose a box." });
      return go(`bin:${u.code}`);
    }
    if (u.id === "shoes" || u.id === "vest" || u.id === "gloves") {
      if (r.ppe.includes(u.id)) return;
      doIt({ do: "wear", item: u.id });
      world.current?.wear(u.id);
      return tell(`${PPE[u.id]} on.`);
    }
    if (u.id === "job") {
      doIt({ do: "readJob" });
      return go("job");
    }
    if (u.id === "worn") return go("worn");
    if (u.id === "tray") return r.taken ? go("tray") : tell("Nothing to hand over yet.");
    if (u.id === "red") tell("For damaged stock. Open a bin, pick up the box and set it aside.");
  };
  const enter = useRef(() => {});
  enter.current = () => {
    if (live.current.phase !== "on" || live.current.run.ppe.length === 3) return;
    doIt({ do: "enter" });
    if (guided) tell("Stop. Go back and put on your safety gear first.");
  };

  useEffect(() => {
    const stop = new AbortController();
    import("./world")
      .then(({ createWorld }) =>
        createWorld(host.current!, tag.current!, marker.current!, s, { use: (u) => use.current(u), enter: () => enter.current(), ready: () => setPhase((p) => (p === "loading" ? "intro" : p)) }, { calm, stop: stop.signal }),
      )
      .then((w) => {
        if (stop.signal.aborted) return w.dispose();
        world.current = w;
      })
      .catch((e) => {
        if (stop.signal.aborted) return;
        console.error(e);
        setPhase("failed");
      });
    return () => {
      stop.abort();
      world.current?.dispose();
      world.current = null;
    };
  }, [s, calm]);

  // the panels cover part of the room; the view moves over so nothing important is behind them
  const wide = useWide();
  useEffect(() => {
    world.current?.cover(wide && phase === "on" ? 330 : 0, !wide && focus ? 190 : 0);
  }, [wide, focus, phase]);

  const coming = nextStep(s, run);
  // while the card is open the step is still reading it, so the words match the button below
  const step = focus === "job" ? { id: "job", title: "Read the job card", hint: `Then press "${guided ? "Next" : "I have read it"}" below it.`, at: "job" } : coming;
  const first = guided && ["job", "ppe", "size"].includes(step.id) ? step : null;
  useEffect(() => {
    world.current?.guide(guided && phase === "on" ? (step.id === "part" || step.id === "log" ? null : step.at) : null);
  }, [guided, phase, step.at, step.id]);
  useEffect(() => {
    if (phase !== "on") return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [phase]);
  // on a phone the handheld opens by itself when it is the next thing to use
  useEffect(() => {
    if (!wide && guided && phase === "on" && (step.id === "part" || step.id === "log")) setPhoneOpen(true);
    else setPhoneOpen(false);
  }, [wide, guided, phase, step.id]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (live.current.focus) go(live.current.focus.startsWith("box:") ? `bin:${bearing(s.boxes.find((b) => `box:${b.id}` === live.current.focus)!.code).bin}` : null);
      else setLeaving((l) => !l);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, s]);

  const start = () => {
    const t = Date.now();
    live.current.run = newRun(t);
    setRun(live.current.run);
    setNow(t);
    setPhase("on");
  };
  const secs = Math.max(0, (now - run.startedAt) / 1000);
  const box = focus?.startsWith("box:") ? s.boxes.find((b) => b.id === focus.slice(4))! : null;

  function measure(d: Dim) {
    setDim(d);
    world.current?.measure(d);
    doIt({ do: "measure", dim: d });
  }
  function hand() {
    const r = doIt({ do: "hand", now: Date.now() });
    world.current?.hand();
    const m = result(s, r);
    setTimeout(() => {
      setPhase("done");
      onFinish({ score: m.score, passed: m.passed, seconds: (r.endedAt! - r.startedAt) / 1000, guided });
    }, calm ? 0 : 1100);
  }

  return (
    <>
      <div ref={host} className="absolute inset-0">
        <div ref={tag} aria-hidden className="pointer-events-none absolute top-0 left-0 z-10 -mt-12 -ml-10 w-max rounded-lg bg-[#14171b]/90 px-2.5 py-1.5 text-sm font-medium text-white opacity-0 shadow-lg transition-opacity duration-150" />
        <div ref={marker} className="group/m pointer-events-none absolute top-0 left-0 z-10 opacity-0 transition-opacity duration-300">
          <button type="button" aria-label={`Go to: ${step.title}`} onClick={() => world.current?.follow()} className="pointer-events-auto absolute -top-14 -left-5 grid size-11 cursor-pointer animate-bounce place-items-center rounded-full bg-[#3e63dd] text-white shadow-lg ring-4 ring-white/85 group-data-[edge]/m:animate-pulse">
            <ChevronDown className="size-6 group-data-[edge=left]/m:rotate-90 group-data-[edge=right]/m:-rotate-90" />
          </button>
        </div>
      </div>

      {/* top: what to do now, and what the stop costs */}
      {phase === "on" && (
        <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex items-start gap-2 sm:inset-x-4 sm:top-4">
          <button type="button" aria-label="Leave the simulation" title="Leave" onClick={() => setLeaving(true)} className={cn(glass, "pointer-events-auto grid size-11 shrink-0 place-items-center rounded-xl transition-colors hover:bg-[#2a2f36]")}>
            <X className="size-5" />
          </button>
          <div className="min-w-0 flex-1">
            <AnimatePresence mode="wait" initial={false}>
              {guided && (
                <motion.div key={step.id + step.title} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6, transition: { duration: 0.12 } }} transition={tween("base")} role="status" className={cn(glass, "max-w-sm rounded-xl px-4 py-2.5")}>
                  <p className="font-semibold">{step.title}</p>
                  <p className="text-white/80">{step.hint}</p>
                </motion.div>
              )}
            </AnimatePresence>
            <div className={cn(glass, "mt-2 inline-flex items-center gap-3 rounded-xl px-3 py-2 text-xs", !guided && "mt-0")} aria-label="Safety gear">
              <HardHat className="size-4 text-white/80" />
              {(Object.keys(PPE) as Ppe[]).map((p) => (
                <span key={p} className={cn("flex items-center gap-1 transition-colors", run.ppe.includes(p) ? "font-semibold text-[#7ee08d]" : "text-white/75")}>
                  {run.ppe.includes(p) ? <Check className="size-3.5" /> : <Circle className="size-3" />}
                  {PPE[p]}
                  <span className="sr-only">{run.ppe.includes(p) ? "on" : "off"}</span>
                </span>
              ))}
            </div>
          </div>
          <div className={cn(glass, "shrink-0 rounded-xl px-3.5 py-2 text-right")}>
            <p className="text-xs text-white/80 max-sm:sr-only">Machine stopped</p>
            <p className="font-semibold tabular-nums">{clock(secs)}</p>
            <p className="text-xs text-[#ff9592] tabular-nums">{cost(secs)}</p>
          </div>
          <button
            type="button"
            aria-label={muted ? "Sound on" : "Sound off"}
            title={muted ? "Sound on" : "Sound off"}
            onClick={() => {
              setMuted(!muted);
              world.current?.mute(!muted);
            }}
            className={cn(glass, "pointer-events-auto grid size-11 shrink-0 place-items-center rounded-xl transition-colors hover:bg-[#2a2f36]")}
          >
            {muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
          </button>
        </div>
      )}

      <AnimatePresence>
        {say && phase === "on" && (
          <motion.p key={say.n} role="status" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className={cn(glass, "pointer-events-none absolute top-40 left-1/2 z-20 w-max max-w-[85vw] -translate-x-1/2 rounded-xl px-4 py-2.5 font-medium")}>
            {say.text}
          </motion.p>
        )}
      </AnimatePresence>

      {/* bottom: what can be done with the thing in front of you */}
      <AnimatePresence>
        {phase === "on" && focus && (
          <motion.div
            key={focus.split(":")[0]}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16, transition: { duration: 0.12 } }}
            transition={SPRING.default}
            className="pointer-events-none absolute inset-x-3 bottom-20 z-20 flex justify-center lg:right-[346px] lg:bottom-6"
          >
            <div className={cn(glass, "pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl p-2")}>
              {focus === "worn" &&
                DIMS.map(([d, name]) => (
                  <button key={d} type="button" aria-pressed={dim === d} className={dim === d ? main : quiet} onClick={() => measure(d)}>
                    <RulerDimensionLine className="size-4" /> {name}
                    {dim === d && <Reading value={bearing(s.code)[d]} />}
                  </button>
                ))}
              {box && (
                <>
                  <button type="button" className={quiet} onClick={() => go(`bin:${bearing(box.code).bin}`)}>
                    <Undo2 className="size-4" /> Put back
                  </button>
                  <button
                    type="button"
                    className={quiet}
                    onClick={() => {
                      doIt({ do: "aside", box: box.id });
                      world.current?.aside(box.id);
                      setDim(null);
                      setFocus(`bin:${bearing(box.code).bin}`);
                      world.current?.focus(`bin:${bearing(box.code).bin}`);
                      tell(guided && !box.damaged ? `${box.id} was not damaged. Only damaged stock goes there.` : `${box.id} is in the red bin.`);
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
                          world.current?.take(box.id, qty);
                          go(null);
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
                    world.current?.putBack();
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
                <button type="button" className={focus === "job" ? main : quiet} onClick={() => go(null)}>
                  {focus !== "job" ? "Step back" : guided && coming.id !== "job" ? `Next: ${coming.title.toLowerCase()}` : "I have read it"}
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* the handheld: always beside you on a computer, a drawer on a phone */}
      {phase === "on" && (
        <>
          <motion.div initial={{ opacity: 0, y: 60 }} animate={{ opacity: 1, y: 0 }} transition={SPRING.soft} className="absolute right-4 bottom-4 z-20 hidden h-[min(600px,calc(100dvh-7.5rem))] w-[300px] lg:block">
            <Handheld s={s} run={run} notice={notice} first={first} onChoose={(c) => { setNotice(null); if (c) doIt({ do: "choose", code: c }); }} onLog={(l) => doIt({ do: "log", ...l })} className="h-full" />
          </motion.div>
          {!wide && (
            <>
              <button type="button" onClick={() => setPhoneOpen(true)} className={cn(main, "absolute right-3 bottom-4 z-20 shadow-lg")}>
                <Smartphone className="size-5" /> Handheld
              </button>
              <AnimatePresence>
                {phoneOpen && (
                  <motion.div key="drawer" className="absolute inset-0 z-30 flex items-end justify-center bg-black/45 p-3" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={(e) => e.target === e.currentTarget && setPhoneOpen(false)}>
                    <motion.div initial={{ y: 320 }} animate={{ y: 0 }} exit={{ y: 320 }} transition={SPRING.soft} className="relative h-[min(600px,82dvh)] w-full max-w-[330px]">
                      <button type="button" aria-label="Put the handheld away" onClick={() => setPhoneOpen(false)} className={cn(glass, "absolute -top-14 right-0 grid size-11 place-items-center rounded-xl")}>
                        <X className="size-5" />
                      </button>
                      <Handheld s={s} run={run} notice={notice} first={first} onChoose={(c) => { setNotice(null); if (c) doIt({ do: "choose", code: c }); }} onLog={(l) => doIt({ do: "log", ...l })} className="h-full" />
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>
            </>
          )}
        </>
      )}

      <AnimatePresence>
        {(phase === "loading" || phase === "failed") && (
          <motion.div key="load" exit={{ opacity: 0 }} transition={tween("deliberate")} className="absolute inset-0 z-30 grid place-items-center bg-[#0e1114] text-white">
            {phase === "failed" ? (
              <div className="max-w-sm px-6 text-center">
                <p className="section-title">This device can&apos;t show the 3D store room</p>
                <p className="mt-1 text-white/80">Try a computer, or the latest Chrome or Edge.</p>
                <button type="button" className={cn(main, "mx-auto mt-5")} onClick={onLeave}>
                  Back to the topic
                </button>
              </div>
            ) : (
              <div className="w-56 text-center" role="status">
                <p className="mb-4 font-medium">Opening the store room</p>
                <span className="block h-1 overflow-hidden rounded-full bg-white/15">
                  <motion.span className="block h-full w-full origin-left rounded-full bg-white" initial={{ scaleX: 0 }} animate={{ scaleX: 0.92 }} transition={{ duration: 7, ease: [0.1, 0.6, 0.3, 1] }} />
                </span>
              </div>
            )}
          </motion.div>
        )}
        {phase === "intro" && (
          <motion.div key="intro" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={tween("slow")} className="absolute inset-0 z-30 grid place-items-center overflow-y-auto bg-black/35 p-4">
            <motion.div initial={{ y: 20 }} animate={{ y: 0 }} transition={SPRING.soft} className={cn(glass, "w-full max-w-md rounded-2xl p-6")} role="dialog" aria-label="Before you start">
              <h2 className="page-title">{guided ? "Guided run" : "The test"}</h2>
              <p className="mt-1 text-white/85">
                A machine has stopped. Get the right part and put it in the green tray. {guided ? "The app tells you each step." : "Nobody tells you what to do, and every mistake counts."}
              </p>
              <ul className="mt-5 space-y-3">
                {([[Move, "Drag to look around"], [Footprints, wide ? "Click the floor to walk, or use W A S D" : "Tap the floor to walk"], [MousePointerClick, `${wide ? "Click" : "Tap"} a thing to go to it and use it`]] as const).map(([Icon, text]) => (
                  <li key={text} className="flex items-center gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/12">
                      <Icon className="size-4.5" />
                    </span>
                    {text}
                  </li>
                ))}
              </ul>
              <div className="mt-6 flex justify-end gap-2">
                <button type="button" className={quiet} onClick={onLeave}>
                  Not now
                </button>
                <button type="button" className={main} onClick={start} autoFocus>
                  Start
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
        {leaving && phase === "on" && (
          <motion.div key="leave" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-40 grid place-items-center bg-black/55 p-4">
            <div role="alertdialog" aria-label="Leave the simulation?" className={cn(glass, "w-full max-w-sm rounded-2xl p-5")}>
              <p className="section-title">Leave the simulation?</p>
              <p className="mt-1 text-white/80">This run will not be marked.</p>
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" className={quiet} onClick={onLeave}>
                  Leave
                </button>
                <button type="button" className={main} onClick={() => setLeaving(false)} autoFocus>
                  Keep going
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {phase === "done" && <Result s={s} run={run} guided={guided} onAgain={() => onNew(guided)} onTest={() => onNew(false)} onLeave={onLeave} />}
    </>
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

function useWide() {
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const q = window.matchMedia("(min-width: 1024px)");
    const on = () => setWide(q.matches);
    on();
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return wide;
}
