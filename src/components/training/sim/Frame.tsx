"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Check, ChevronDown, Circle, Footprints, HardHat, Mouse, MousePointerClick, Move, Smartphone, Volume2, VolumeX, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { Engine, Focus, Stage, World } from "./engine";
import type { RoomOptions } from "./room";
import { Result } from "./Result";
import { PPE, type Finished, type Ppe, type Step, type Verdict } from "@/lib/training/sim";
import { SPRING, tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

// Everything around the 3D room that is the same in every topic: loading, the start card, the top bar with the next
// step, the marker, the bar with buttons, the handheld, leaving, and the mark at the end.

export const glass = "border border-white/12 bg-[#14171b]/92 text-white shadow-[0_12px_40px_-8px_rgb(0_0_0/0.6)]";
const action = "text-white flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-[background-color,transform] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-45";
export const quiet = cn(action, "bg-white/12 hover:bg-white/22");
export const main = cn(action, "bg-[#3e63dd] hover:bg-[#5472e4]");

/** What the topic page gives every simulation. */
export interface SimProps {
  mode: "guided" | "test";
  onFinish: (f: Finished) => void;
  onLeave: () => void;
}
/** What one round gets. `seed` 0 is the first guided run; every other round is drawn from its number. */
export interface RoundProps {
  guided: boolean;
  seed: number;
  onFinish: (f: Finished) => void;
  onLeave: () => void;
  onNew: (guided: boolean) => void;
}

/** Fills the window and starts a fresh round whenever the person tries again. */
export function Rounds({ mode, onFinish, onLeave, Round }: SimProps & { Round: (p: RoundProps) => ReactNode }) {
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
        key={`${round.guided}${round.seed}`}
        {...round}
        onFinish={onFinish}
        onLeave={onLeave}
        onNew={(guided) => setRound({ guided, seed: 1 + Math.floor(Math.random() * 9999) })}
      />
    </div>
  );
}

export type Phase = "loading" | "intro" | "on" | "done" | "failed";
export interface Sim<S extends Stage> {
  phase: Phase;
  setPhase: (p: Phase) => void;
  focus: Focus;
  /** Moves the camera to a thing, or back to walking with `null`. */
  go: (f: Focus) => void;
  /** Says something for a few seconds. */
  tell: (text: string) => void;
  said: { text: string; n: number } | null;
  /** The engine, once the room is open. `world.current?.stage` holds the topic's own moves. */
  world: RefObject<World<S> | null>;
  host: RefObject<HTMLDivElement | null>;
  tag: RefObject<HTMLDivElement | null>;
  marker: RefObject<HTMLDivElement | null>;
  /** The time, moving on twice a second while the round runs. */
  now: number;
  setNow: (t: number) => void;
  /** a computer: the handheld stays beside the room */
  wide: boolean;
  calm: boolean;
}

/**
 * Opens the room with the topic's stage. `stage` must keep its identity (useCallback), or the room is built again.
 * `use` hears every thing that was used while the round runs, `enter` every step past the yellow line.
 */
export function useSim<S extends Stage>({ stage, room, use, enter }: { stage: (e: Engine) => S; room?: RoomOptions; use: (id: string) => void; enter?: () => void }): Sim<S> {
  const calm = !!useReducedMotion();
  const wide = useWide();
  const [phase, setPhase] = useState<Phase>("loading");
  const [focus, setFocus] = useState<Focus>(null);
  const [said, setSaid] = useState<{ text: string; n: number } | null>(null);
  const [now, setNow] = useState(0);
  const host = useRef<HTMLDivElement>(null);
  const tag = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLDivElement>(null);
  const world = useRef<World<S> | null>(null);

  const live = useRef({ phase, use, enter });
  live.current = { phase, use, enter };
  const tell = useCallback((text: string) => setSaid({ text, n: Date.now() }), []);
  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(null), 4200);
    return () => clearTimeout(t);
  }, [said]);
  const go = useCallback((f: Focus) => {
    setFocus(f);
    world.current?.focus(f);
  }, []);

  const options = useRef(room);
  useEffect(() => {
    const stop = new AbortController();
    import("./engine")
      .then(({ openWorld }) =>
        openWorld(host.current!, tag.current!, marker.current!, stage, {
          use: (id) => live.current.phase === "on" && live.current.use(id),
          enter: () => live.current.phase === "on" && live.current.enter?.(),
          ready: () => setPhase((p) => (p === "loading" ? "intro" : p)),
        }, { calm, stop: stop.signal, room: options.current }),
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
  }, [stage, calm]);

  // the panels cover part of the room; the view moves over so nothing important is behind them
  useEffect(() => {
    world.current?.cover(wide && phase === "on" ? 330 : 0, !wide && focus ? 190 : 0);
  }, [wide, focus, phase]);
  useEffect(() => {
    if (phase !== "on") return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [phase]);

  return { phase, setPhase, focus, go, tell, said, world, host, tag, marker, now, setNow, wide, calm };
}

export interface FrameProps<S extends Stage> {
  sim: Sim<S>;
  guided: boolean;
  /** one or two sentences: what happened and what has to be done */
  intro: { guided: string; test: string };
  /** The round begins. `now` is its first moment. */
  onStart: (now: number) => void;
  onLeave: () => void;
  onNew: (guided: boolean) => void;
  /** the next step; only shown in the guided run */
  step: Step;
  /** the step is done on the handheld, so there is no marker and a phone opens the handheld by itself */
  onHandheld?: boolean;
  ppe: Ppe[];
  /** the box at the top right: what matters while this job runs */
  meter?: ReactNode;
  /** buttons for the thing in front of the person; nothing when walking */
  dock?: ReactNode;
  /** a change of this slides the bar in again (what kind of thing it is) */
  dockKey?: string;
  handheld: ReactNode;
  /** Escape was pressed in a close-up. Steps back to walking when left out. */
  onBack?: () => void;
  verdict: Verdict | null;
  /** under the result's heading: what the run cost or saved */
  outcome?: ReactNode;
}

export function Frame<S extends Stage>({ sim, guided, intro, onStart, onLeave, onNew, step, onHandheld = false, ppe, meter, dock, dockKey, handheld, onBack, verdict, outcome }: FrameProps<S>) {
  const { phase, setPhase, focus, go, said, world, wide } = sim;
  const [muted, setMuted] = useState(false);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    world.current?.guide(guided && phase === "on" && !onHandheld ? step.at : null);
  }, [world, guided, phase, step.at, onHandheld]);
  // on a phone the handheld opens by itself when it is the next thing to use
  useEffect(() => {
    setPhoneOpen(!wide && guided && phase === "on" && onHandheld);
  }, [wide, guided, phase, onHandheld, step.id]);
  // the cursor comes back when it is needed: for the handheld, a question or the result
  const needsCursor = phase !== "on" || leaving || (guided && onHandheld && !focus);
  useEffect(() => {
    if (needsCursor) world.current?.aim(false);
  }, [world, needsCursor, step.id]);
  const back = useRef(() => {});
  back.current = () => {
    if (phoneOpen) setPhoneOpen(false);
    else if (!focus) setLeaving((l) => !l);
    else if (onBack) onBack();
    else go(null);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && back.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const start = () => {
    const t = Date.now();
    onStart(t);
    sim.setNow(t);
    setPhase("on");
    if (!(guided && onHandheld)) world.current?.aim(true);
  };

  return (
    <>
      <div ref={sim.host} className="group/r absolute inset-0">
        {/* the dot to aim with, while the mouse turns the view */}
        <span aria-hidden className={cn("pointer-events-none absolute z-10 size-2 -translate-1/2 rounded-full bg-white opacity-0 shadow-[0_0_0_2px_rgb(0_0_0/0.45)] transition-[opacity,scale] duration-150 group-data-[aim]/r:opacity-100 group-data-[aim]/r:group-data-[hit]/r:scale-[2.2]", wide ? "top-1/2 left-[calc(50%-165px)]" : "top-1/2 left-1/2")} />
        {phase === "on" && !focus && (
          <p className={cn(glass, "pointer-events-none absolute bottom-4 z-10 hidden -translate-x-1/2 items-center gap-2 rounded-xl px-3 py-2 text-sm any-pointer-fine:flex", wide ? "left-[calc(50%-165px)]" : "left-1/2")}>
            <span className="hidden items-center gap-2 group-data-[aim]/r:flex">
              <kbd className="rounded-md border border-white/30 bg-white/12 px-1.5 text-xs font-semibold">Tab</kbd> to use the handheld
            </span>
            <span className="flex items-center gap-2 group-data-[aim]/r:hidden">
              <MousePointerClick className="size-4" /> Move to look, click the room to hide the cursor
            </span>
          </p>
        )}
        <div ref={sim.tag} aria-hidden className="pointer-events-none absolute top-0 left-0 z-10 -mt-12 -ml-10 w-max rounded-lg bg-[#14171b]/90 px-2.5 py-1.5 text-sm font-medium text-white opacity-0 shadow-lg transition-opacity duration-150" />
        <div ref={sim.marker} className="group/m pointer-events-none absolute top-0 left-0 z-10 opacity-0 transition-opacity duration-300">
          <button type="button" aria-label={`Go to: ${step.title}`} onClick={() => world.current?.follow()} className="pointer-events-auto absolute -top-14 -left-5 grid size-11 cursor-pointer animate-bounce place-items-center rounded-full bg-[#3e63dd] text-white shadow-lg ring-4 ring-white/85 group-data-[edge]/m:animate-pulse">
            <ChevronDown className="size-6 group-data-[edge=left]/m:rotate-90 group-data-[edge=right]/m:-rotate-90" />
          </button>
        </div>
      </div>

      {/* top: what to do now, and what is at stake */}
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
            <div className={cn(glass, "mt-2 inline-flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-3 py-2 text-xs", !guided && "mt-0")} aria-label="Safety gear">
              <HardHat className="size-4 text-white/80" />
              {(Object.keys(PPE) as Ppe[]).map((p) => (
                <span key={p} className={cn("flex items-center gap-1 transition-colors", ppe.includes(p) ? "font-semibold text-[#7ee08d]" : "text-white/75")}>
                  {ppe.includes(p) ? <Check className="size-3.5" /> : <Circle className="size-3" />}
                  {PPE[p]}
                  <span className="sr-only">{ppe.includes(p) ? "on" : "off"}</span>
                </span>
              ))}
            </div>
          </div>
          {meter && <div className={cn(glass, "shrink-0 rounded-xl px-3.5 py-2 text-right")}>{meter}</div>}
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
        {said && phase === "on" && (
          <motion.p key={said.n} role="status" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className={cn(glass, "pointer-events-none absolute top-40 left-1/2 z-20 w-max max-w-[85vw] -translate-x-1/2 rounded-xl px-4 py-2.5 font-medium")}>
            {said.text}
          </motion.p>
        )}
      </AnimatePresence>

      {/* bottom: what can be done with the thing in front of you */}
      <AnimatePresence>
        {phase === "on" && focus && dock && (
          <motion.div
            key={dockKey ?? focus.split(":")[0]}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16, transition: { duration: 0.12 } }}
            transition={SPRING.default}
            className="pointer-events-none absolute inset-x-3 bottom-20 z-20 flex justify-center lg:right-[346px] lg:bottom-6"
          >
            <div className={cn(glass, "pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl p-2")}>{dock}</div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* the handheld: always beside you on a computer, a drawer on a phone */}
      {phase === "on" && wide && (
        <motion.div initial={{ opacity: 0, y: 60 }} animate={{ opacity: 1, y: 0 }} transition={SPRING.soft} className="absolute right-4 bottom-4 z-20 h-[min(600px,calc(100dvh-7.5rem))] w-[300px]">
          {handheld}
        </motion.div>
      )}
      {phase === "on" && !wide && (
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
                  {handheld}
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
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
              <p className="mt-1 text-white/85">{guided ? `${intro.guided} The app tells you each step.` : `${intro.test} Nobody tells you what to do, and every mistake counts.`}</p>
              <ul className="mt-5 space-y-3">
                {((wide
                  ? [[Mouse, "Move the mouse to look around"], [Footprints, "W A S D to walk, hold Shift to run"], [MousePointerClick, "Click a thing to go to it and use it"], [Smartphone, "Press Tab to get the cursor for the handheld"]]
                  : [[Move, "Drag to look around"], [Footprints, "Tap the floor to walk"], [MousePointerClick, "Tap a thing to go to it and use it"]]) as [typeof Move, string][]).map(([Icon, text]) => (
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
      {phase === "done" && verdict && (
        <Result r={verdict} guided={guided} onAgain={() => onNew(guided)} onTest={() => onNew(false)} onLeave={onLeave}>
          {outcome}
        </Result>
      )}
    </>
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
