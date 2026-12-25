"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Award, BookOpenText, Check, ListChecks, PackageSearch, ZoomOut } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { Topic } from "@/lib/training/course";
import { both } from "@/lib/training/pictures";
import { stepsOf, type Done, type StepId } from "@/lib/training/progress";
import { SPRING, tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

export const STEPS: { id: StepId; label: string; icon: React.ElementType }[] = [
  { id: "learn", label: "Learn", icon: BookOpenText },
  { id: "quiz", label: "Quiz", icon: ListChecks },
  { id: "sim", label: "Simulation", icon: PackageSearch },
];

/** Where the work of each topic happens in the picture (percent from the left and the top), and its short name. */
const PLACES: Record<string, { x: number; y: number; name: string }> = {
  "right-part": { x: 59, y: 31, name: "Take a part" },
  delivery: { x: 22, y: 44, name: "Delivery" },
  count: { x: 31, y: 20, name: "Stock count" },
  late: { x: 40, y: 45, name: "Late supplier" },
  warning: { x: 77, y: 56, name: "Machine warning" },
};
const PICTURE = "/training/store-model.webp";
const NEAR = 2.3;

/**
 * The whole store from above, a photograph of the 3D store room itself, with every topic where its work happens. It is
 * one picture that is moved and enlarged, so it asks nothing of a slow computer. Beside it is the chosen topic.
 */
export function StoreModel({ topics, at, onPick, of, base }: { topics: Topic[]; at: number; onPick: (i: number) => void; of: (id: string) => Done; base: string }) {
  const [near, setNear] = useState(false);
  const still = useReducedMotion();
  const tilt = useRef<HTMLDivElement>(null);
  const topic = topics[at];
  const place = PLACES[topic.id];
  const zoom = near ? NEAR : 1;
  // the chosen place comes to the middle, but the picture never leaves its frame half empty
  const shift = (p: number) => (near ? Math.min(6, Math.max(94 - 100 * NEAR, 50 - p * NEAR)) : 0);
  const pick = (i: number) => {
    onPick(i);
    setNear(true);
  };
  const lean = (e: React.PointerEvent) => {
    if (still || e.pointerType !== "mouse" || !tilt.current) return;
    const b = e.currentTarget.getBoundingClientRect();
    const [x, y] = [(e.clientX - b.left) / b.width - 0.5, (e.clientY - b.top) / b.height - 0.5];
    tilt.current.style.transform = `rotateX(${(-y * 5).toFixed(2)}deg) rotateY(${(x * 6).toFixed(2)}deg)`;
  };
  const d = of(topic.id);
  const { done, next } = stepsOf(topic, d);
  const started = d.read.length > 0 || d.quiz.tries > 0 || d.sim.tries > 0 || d.sim.guided;

  return (
    <div className="card grid overflow-hidden lg:grid-cols-[minmax(0,1fr)_21rem]">
      <div
        onPointerMove={lean}
        onPointerLeave={() => tilt.current && (tilt.current.style.transform = "")}
        className="relative overflow-hidden bg-[radial-gradient(ellipse_at_50%_35%,var(--slate-1),var(--slate-5))] [perspective:1400px] dark:bg-[radial-gradient(ellipse_at_50%_35%,var(--slate-4),var(--slate-1))]"
      >
        <div ref={tilt} className="p-3 transition-transform duration-300 ease-out max-md:pt-9 sm:p-5">
          <div
            className="relative aspect-[1900/1349] origin-top-left transition-transform duration-[900ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
            style={{ transform: `translate(${shift(place.x)}%, ${shift(place.y)}%) scale(${zoom})` }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={PICTURE}
              srcSet={both(PICTURE).replace("480w", "960w").replace("1120w", "1900w")}
              // looking closer asks for the large copy
              sizes={near ? "1900px" : "(min-width: 1024px) 760px, 100vw"}
              fetchPriority="high"
              decoding="async"
              alt="The spare parts store and the filling line, seen from above"
              className={cn("absolute inset-0 size-full", near && "cursor-zoom-out")}
              onClick={() => setNear(false)}
            />
            {topics.map((t, i) => {
              const p = PLACES[t.id];
              const on = i === at;
              const passed = !stepsOf(t, of(t.id)).next;
              return (
                <div key={t.id} className="absolute" style={{ left: `${p.x}%`, top: `${p.y}%`, zIndex: on ? 2 : 1 }}>
                  <div className="transition-transform duration-[900ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none" style={{ transform: `scale(${1 / zoom})` }}>
                    <motion.button
                      type="button"
                      aria-label={`${i + 1}. ${t.title}${passed ? ", passed" : ""}`}
                      aria-pressed={on}
                      onClick={() => pick(i)}
                      initial={still ? false : { opacity: 0, y: -26 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ ...SPRING.soft, delay: 0.15 + i * 0.07 }}
                      className="group absolute bottom-0 left-0 flex -translate-x-5 flex-col items-start focus-visible:outline-none"
                    >
                      <span
                        className={cn(
                          "flex h-10 items-center gap-2 rounded-full border-2 border-white pr-0 shadow-lg transition-[background-color,transform] duration-200 group-hover:-translate-y-1 group-focus-visible:ring-3 group-focus-visible:ring-ring ",
                          !(near && !on) && "md:pr-3.5",
                          on ? "bg-primary text-primary-foreground" : "bg-[#1c2024] text-white group-hover:bg-[#3a3f45]",
                        )}
                      >
                        <span className={cn("grid size-9 shrink-0 place-items-center rounded-full font-semibold tabular-nums", passed && "bg-emerald-600 text-white dark:text-black")}>{passed ? <Check className="size-4.5" /> : i + 1}</span>
                        <span className={cn("font-medium whitespace-nowrap max-md:sr-only md:-ml-2", near && !on && "sr-only")}>{p.name}</span>
                      </span>
                      <span className={cn("ml-[1.15rem] h-5 w-0.5", on ? "bg-primary" : "bg-[#1c2024]")} />
                      <span className="relative ml-[0.9rem] size-2.5">
                        {on && !still && <span className="absolute inset-0 animate-ping rounded-full bg-primary [animation-iteration-count:4]" />}
                        <span className={cn("absolute inset-0 rounded-full ring-2 ring-white", on ? "bg-primary" : "bg-[#1c2024]")} />
                      </span>
                    </motion.button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <AnimatePresence>
          {near && (
            <motion.button type="button" onClick={() => setNear(false)} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={tween("fast")} className="btn-secondary absolute top-3 left-3 z-10 shadow-md">
              <ZoomOut className="size-4" /> Whole store
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      <div className="flex min-w-0 flex-col border-border p-5 max-lg:border-t lg:border-l">
        <div className="mb-4 flex items-center justify-between">
          <span className="text-muted-foreground tabular-nums">
            {at + 1} of {topics.length}
          </span>
          <span className="flex gap-1">
            <button type="button" aria-label="Topic before" onClick={() => pick((at + topics.length - 1) % topics.length)} className="group grid size-9 place-items-center rounded-lg transition-colors hover:bg-muted">
              <ArrowLeft className="size-4 transition-transform group-hover:-translate-x-0.5" />
            </button>
            <button type="button" aria-label="Next topic" onClick={() => pick((at + 1) % topics.length)} className="group grid size-9 place-items-center rounded-lg transition-colors hover:bg-muted">
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </button>
          </span>
        </div>
        <motion.div key={topic.id} initial={still ? false : { opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} transition={tween("base")} className="flex flex-1 flex-col" aria-live="polite">
          <h2 className="section-title">{topic.title}</h2>
          <p className="mt-1 text-muted-foreground">{topic.about}</p>
          <ol className="mt-4 mb-5 grid gap-1 lg:gap-2">
            {STEPS.map((s) => (
              <li key={s.id}>
                <Link href={`${base}/${topic.id}?step=${s.id}`} className="group flex min-h-11 items-center gap-3 rounded-lg transition-colors max-lg:-mx-2 max-lg:px-2 max-lg:hover:bg-muted lg:min-h-16 lg:border lg:border-border lg:px-3.5 lg:hover:border-primary">
                  <span className={cn("grid size-7 shrink-0 place-items-center rounded-full", done[s.id] ? "bg-emerald-600 text-white dark:text-black" : "bg-muted text-muted-foreground")}>
                    {done[s.id] ? <Check className="size-4" /> : <s.icon className="size-4 transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6" />}
                  </span>
                  <span className={cn("flex-1", next === s.id && "font-medium")}>{s.label}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {done[s.id] ? "Done" : s.id === "learn" ? `${d.read.length} of ${topic.lessons.length}` : s.id === "quiz" ? (d.quiz.tries ? `Best ${d.quiz.best}%` : "10 questions") : d.sim.tries ? `Best ${d.sim.best}` : "3D"}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
          <div className="mt-auto flex items-center gap-3">
            <Link href={`${base}/${topic.id}`} className="btn-primary group h-11 flex-1 px-5">
              {!next ? "Practise again" : started ? "Continue" : "Start"}
              <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-1" />
            </Link>
            {!next && (
              <span className="flex items-center gap-1.5 font-medium text-emerald-700">
                <Award className="size-4.5" /> Passed
              </span>
            )}
          </div>
        </motion.div>
      </div>
    </div>
  );
}
