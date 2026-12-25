"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, RotateCcw, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { QUIZ_LENGTH, QUIZ_PASS, drawQuiz, type Topic } from "@/lib/training/course";
import { SPRING, tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** Ten multiple choice questions, one at a time. The reason is shown straight after each answer. */
export function Quiz({ topic, best, onDone, onLesson, onSim }: { topic: Topic; best: number; onDone: (score: number, passed: boolean) => void; onLesson: (id: string) => void; onSim: () => void }) {
  const [paper, setPaper] = useState(() => drawQuiz(topic, Math.random));
  const [i, setI] = useState(0);
  const [pick, setPick] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [answers, setAnswers] = useState<number[]>([]);
  const q = paper[i];
  const over = i >= paper.length;
  const good = answers.filter((a, n) => a === paper[n].right).length;
  const score = Math.round((good / paper.length) * 100);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (i) heading.current?.focus({ preventScroll: true });
  }, [i]);

  const check = () => {
    if (pick === null) return;
    setChecked(true);
    setAnswers((a) => [...a, pick]);
  };
  const next = () => {
    if (i === paper.length - 1) onDone(score, score >= QUIZ_PASS);
    setI(i + 1);
    setPick(null);
    setChecked(false);
  };
  const again = () => {
    setPaper(drawQuiz(topic, Math.random));
    setI(0);
    setAnswers([]);
    setPick(null);
    setChecked(false);
  };

  if (over) {
    const passed = score >= QUIZ_PASS;
    const missed = paper.filter((x, n) => answers[n] !== x.right);
    return (
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={SPRING.soft} className="card mx-auto max-w-2xl p-6">
        <p className="figure-lg">
          {good} of {paper.length}
        </p>
        <h2 className="mt-1 section-title">{passed ? "Passed. Now do it for real in the simulation." : `Not passed yet. You need ${Math.ceil((QUIZ_LENGTH * QUIZ_PASS) / 100)}.`}</h2>
        {missed.length > 0 && (
          <ul className="mt-5 divide-y divide-border border-y border-border">
            {missed.map((m) => (
              <li key={m.id} className="py-3">
                <p className="item-title">{m.ask}</p>
                <p className="mt-1 text-emerald-700">{m.options[m.right]}</p>
                <button type="button" className="mt-1 min-h-8 text-[var(--indigo-11)] underline-offset-2 hover:underline" onClick={() => onLesson(m.lesson)}>
                  Read the lesson again
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button type="button" className={cn("h-11", passed ? "btn-secondary" : "btn-primary")} onClick={again}>
            <RotateCcw className="size-4" /> New questions
          </button>
          {passed && (
            <button type="button" className="group btn-primary h-11 px-5" onClick={onSim}>
              Go to the simulation <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-1" />
            </button>
          )}
        </div>
      </motion.div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-3 flex items-center gap-3">
        <div className="grid flex-1 auto-cols-fr grid-flow-col gap-1" aria-hidden>
          {paper.map((x, n) => (
            <span key={x.id} className={cn("h-1.5 rounded-full transition-colors duration-300", n < answers.length ? (answers[n] === x.right ? "bg-emerald-600" : "bg-red-600") : n === i ? "bg-primary" : "bg-muted")} />
          ))}
        </div>
        <span className="text-muted-foreground tabular-nums">
          {i + 1} of {paper.length}
        </span>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.form
          key={q.id}
          initial={{ opacity: 0, x: 26 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -18, transition: { duration: 0.12 } }}
          transition={tween("base")}
          className="card p-5 sm:p-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (checked) next();
            else check();
          }}
        >
          <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold outline-none">
            {q.ask}
          </h2>
          <div role="radiogroup" aria-label="Answers" className="mt-4 grid gap-2">
            {q.options.map((o, n) => {
              const right = checked && n === q.right;
              const wrong = checked && n === pick && n !== q.right;
              return (
                <motion.label
                  key={o}
                  animate={wrong ? { x: [0, -6, 5, -3, 0] } : {}}
                  transition={{ duration: 0.35 }}
                  className={cn(
                    "flex min-h-12 items-center gap-3 rounded-xl border px-4 py-2.5 transition-[border-color,background-color] duration-150 has-focus-visible:ring-2 has-focus-visible:ring-ring",
                    !checked && "cursor-pointer hover:border-primary",
                    right ? "border-emerald-600 bg-emerald-50" : wrong ? "border-red-600 bg-red-50" : pick === n ? "border-primary bg-primary/8" : "border-border",
                  )}
                >
                  <input type="radio" name={q.id} className="sr-only" checked={pick === n} disabled={checked} onChange={() => setPick(n)} />
                  <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold transition-colors", right ? "bg-emerald-600 text-white dark:text-black" : wrong ? "bg-red-600 text-white dark:text-black" : pick === n ? "bg-primary text-primary-foreground" : "bg-muted")}>
                    {right ? <Check className="size-4" /> : wrong ? <X className="size-4" /> : "ABCD"[n]}
                  </span>
                  {o}
                </motion.label>
              );
            })}
          </div>
          <AnimatePresence initial={false}>
            {checked && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} transition={tween("base")} className="overflow-hidden" role="status">
                <p className="mt-4 rounded-lg bg-muted px-4 py-3">
                  <b className="font-semibold">{pick === q.right ? "Right." : "Not quite."}</b> {q.why}
                </p>
              </motion.div>
            )}
          </AnimatePresence>
          <div className="mt-5 flex items-center justify-between gap-3">
            <span className="text-muted-foreground">{best > 0 && !answers.length && `Your best: ${best}%`}</span>
            <button className="btn-primary h-11 px-6" disabled={pick === null}>
              {checked ? (i === paper.length - 1 ? "See the result" : "Next") : "Check"}
            </button>
          </div>
        </motion.form>
      </AnimatePresence>
    </div>
  );
}
