"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { Topic } from "@/lib/training/course";
import { tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** The theory, one short lesson at a time. A lesson counts as read when the person moves on from it. */
export function Learn({ topic, read, first, onRead, onQuiz }: { topic: Topic; read: string[]; first?: string; onRead: (id: string) => void; onQuiz: () => void }) {
  const [i, setI] = useState(() => {
    const asked = topic.lessons.findIndex((l) => l.id === first);
    if (asked >= 0) return asked;
    const open = topic.lessons.findIndex((l) => !read.includes(l.id));
    return open < 0 ? 0 : open;
  });
  const [way, setWay] = useState(1);
  const top = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const l = topic.lessons[i];
  const last = i === topic.lessons.length - 1;
  const go = (n: number) => {
    setWay(n > i ? 1 : -1);
    moved.current = true;
    setI(n);
  };
  useEffect(() => {
    if (moved.current) top.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [i]);
  const next = () => {
    onRead(l.id);
    if (last) onQuiz();
    else go(i + 1);
  };
  return (
    <div ref={top} className="grid scroll-mt-20 gap-6 md:grid-cols-[13rem_minmax(0,1fr)]">
      <ol className="hidden content-start gap-0.5 md:grid" aria-label="Lessons">
        {topic.lessons.map((x, n) => (
          <li key={x.id}>
            <button type="button" aria-current={n === i ? "step" : undefined} onClick={() => go(n)} className={cn("relative flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors", n === i ? "font-medium" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")}>
              {n === i && <motion.span layoutId="lesson-now" transition={tween("base")} className="absolute inset-0 -z-10 rounded-lg bg-muted" />}
              <span className={cn("grid size-5 shrink-0 place-items-center rounded-full text-xs tabular-nums", read.includes(x.id) ? "bg-emerald-600 text-white dark:text-black" : "ring-1 ring-border")}>{read.includes(x.id) ? <Check className="size-3.5" /> : n + 1}</span>
              {x.title}
            </button>
          </li>
        ))}
      </ol>
      <div className="min-w-0">
        <AnimatePresence mode="wait" initial={false} custom={way}>
          <motion.article key={l.id} initial={{ opacity: 0, x: 26 * way }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -18 * way, transition: { duration: 0.12 } }} transition={tween("base")} className="card overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={l.picture} decoding="async" alt={l.alt} className="aspect-[16/9] w-full bg-muted object-cover" />
            <div className="p-5 sm:p-6">
              <p className="text-xs text-muted-foreground md:hidden">
                Lesson {i + 1} of {topic.lessons.length}
              </p>
              <h2 className="page-title">{l.title}</h2>
              <p className="mt-3 max-w-prose">{l.idea}</p>
              <dl className="mt-5 space-y-4">
                {l.points.map((p, n) => (
                  <motion.div key={p.head} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...tween("base"), delay: 0.08 + n * 0.06 }}>
                    <dt className="font-semibold">{p.head}</dt>
                    <dd className="mt-0.5 max-w-prose text-muted-foreground">{p.text}</dd>
                  </motion.div>
                ))}
              </dl>
              <div className="mt-5 max-w-prose border-l-2 border-[var(--slate-7)] pl-4">
                <p className="text-sm font-semibold">Example</p>
                <p className="mt-0.5 text-muted-foreground">{l.example}</p>
              </div>
              <p className="mt-5 rounded-lg bg-primary/8 px-4 py-3 font-semibold">{l.keep}</p>
            </div>
          </motion.article>
        </AnimatePresence>
        <div className="mt-4 flex justify-between gap-2">
          <button type="button" className="btn-secondary h-11" disabled={!i} onClick={() => go(i - 1)}>
            <ArrowLeft className="size-4" /> Back
          </button>
          <button type="button" className="group btn-primary h-11 px-5" onClick={next}>
            {last ? "Go to the quiz" : "Next"} <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-1" />
          </button>
        </div>
      </div>
    </div>
  );
}
