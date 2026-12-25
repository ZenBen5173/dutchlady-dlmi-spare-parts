"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Check, RotateCcw, X } from "lucide-react";
import { animate, motion, useReducedMotion } from "motion/react";
import { PASS, type Verdict } from "@/lib/training/sim";
import { SPRING, tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** The mark at the end: passed or not, what was right, and what to do next time for each mistake. */
export function Result({ r, guided, onAgain, onTest, onLeave, children }: { r: Verdict; guided: boolean; onAgain: () => void; onTest: () => void; onLeave: () => void; children?: ReactNode }) {
  const calm = useReducedMotion();
  const [shown, setShown] = useState(calm ? r.score : 0);
  useEffect(() => {
    if (calm) return;
    const a = animate(0, r.score, { duration: 1.1, delay: 0.25, ease: [0.16, 1, 0.3, 1], onUpdate: (v) => setShown(Math.round(v)) });
    return () => a.stop();
  }, [calm, r.score]);
  const wrong = r.list.filter((m) => !m.ok);
  const right = r.list.filter((m) => m.ok);
  const R = 52;
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={tween("slow")} className="absolute inset-0 z-30 overflow-y-auto bg-black/65 p-4 backdrop-blur-md">
      <motion.div initial={{ y: 28, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...SPRING.soft, delay: 0.1 }} role="dialog" aria-label="Your result" className="card mx-auto my-4 max-w-2xl p-5 sm:my-10 sm:p-7">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
          <div className="relative size-30 shrink-0">
            <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden>
              <circle cx="60" cy="60" r={R} fill="none" strokeWidth="10" className="stroke-muted" />
              <circle cx="60" cy="60" r={R} fill="none" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(shown / 100) * 2 * Math.PI * R} 999`} className={r.passed ? "stroke-emerald-600" : "stroke-red-600"} />
            </svg>
            <span className="absolute inset-0 grid place-items-center figure-lg">{shown}</span>
          </div>
          <div className="min-w-0 flex-1 basis-56">
            <h2 className="page-title">{r.passed ? (guided ? "Well done" : "Passed") : "Not passed yet"}</h2>
            <p className="mt-1 text-muted-foreground">
              {r.failed.length ? r.failed[0].fix : r.passed ? (guided ? "Now do it without help. That is the one that counts." : "You can do this job on your own.") : `You need ${PASS} to pass.`}
            </p>
            {children && <p className="mt-3 text-sm">{children}</p>}
          </div>
        </div>

        {wrong.length > 0 && (
          <ul className="mt-6 divide-y divide-border border-y border-border">
            {wrong.map((m, i) => (
              <motion.li key={m.id} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ ...tween("base"), delay: 0.5 + i * 0.07 }} className="flex gap-3 py-3">
                <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-red-600 text-white dark:text-black">
                  <X className="size-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="item-title">{m.label}</p>
                  <p className="mt-0.5 text-muted-foreground">{m.fix}</p>
                </div>
                <span className="text-muted-foreground tabular-nums">{m.points ? `-${m.points}` : "Fail"}</span>
              </motion.li>
            ))}
          </ul>
        )}
        <ul className={cn("mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-2", !wrong.length && "mt-6")}>
          {right.map((m, i) => (
            <motion.li key={m.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ ...tween("base"), delay: 0.6 + (wrong.length + i) * 0.05 }} className="flex items-start gap-2">
              <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" /> {m.label}
            </motion.li>
          ))}
        </ul>

        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onLeave}>
            Back to the topic
          </button>
          {guided && r.passed ? (
            <button type="button" className="btn-primary" onClick={onTest}>
              Start the test
            </button>
          ) : (
            <button type="button" className={r.passed ? "btn-secondary" : "btn-primary"} onClick={onAgain}>
              <RotateCcw className="size-4" /> Try again
            </button>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
