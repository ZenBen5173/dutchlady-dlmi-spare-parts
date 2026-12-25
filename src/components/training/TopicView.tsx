"use client";
import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Award, Check, FileText, Lightbulb, Timer } from "lucide-react";
import { motion } from "motion/react";
import dynamic from "next/dynamic";
import { STEPS } from "./StoreModel";
import { Learn } from "./Learn";
import { BackLink } from "@/components/ui/back-link";
import type { Topic } from "@/lib/training/course";
import type { SimProps } from "./sim/Frame";
import { clock } from "@/lib/training/sim";
import { slugOf, sopsOf } from "@/lib/training/sop";
import { stepsOf, useProgress, type StepId } from "@/lib/training/progress";
import { SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";

// the questions are drawn at random, so they are only made in the browser
const Quiz = dynamic(() => import("./Quiz").then((m) => m.Quiz), { ssr: false });
/** Each topic has its own simulation, loaded only when someone starts it. */
const SIMS: Record<string, React.ComponentType<SimProps>> = {
  "right-part": dynamic(() => import("./sim/pick/Simulation").then((m) => m.Simulation), { ssr: false }),
  delivery: dynamic(() => import("./sim/delivery/Simulation").then((m) => m.Simulation), { ssr: false }),
  count: dynamic(() => import("./sim/count/Simulation").then((m) => m.Simulation), { ssr: false }),
  late: dynamic(() => import("./sim/late/Simulation").then((m) => m.Simulation), { ssr: false }),
  warning: dynamic(() => import("./sim/warning/Simulation").then((m) => m.Simulation), { ssr: false }),
};

/** One topic: learn it, answer questions about it, then do it in the 3D store room. */
export function TopicView({ topic, base, who }: { topic: Topic; base: string; who: string }) {
  const { of, change } = useProgress(who);
  const d = of(topic.id);
  const { done, next } = stepsOf(topic, d);
  const router = useRouter();
  const path = usePathname();
  const asked = useSearchParams().get("step") as StepId | null;
  const at: StepId = asked && STEPS.some((s) => s.id === asked) ? asked : (next ?? "sim");
  const go = (s: StepId) => router.replace(`${path}?step=${s}`, { scroll: false });
  const [lesson, setLesson] = useState<string>();
  const Simulation = SIMS[topic.id];
  const [playing, setPlaying] = useState<"guided" | "test" | null>(null);

  return (
    <div className="mx-auto max-w-4xl">
      <BackLink fallback={base} label="Training" />
      <div className="mt-2 mb-5 flex flex-wrap items-center gap-3">
        <h1 className="page-title">{topic.title}</h1>
        {!next && (
          <motion.span initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={SPRING.default} className="flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1 font-medium text-white dark:text-black">
            <Award className="size-4" /> Passed
          </motion.span>
        )}
        <span className="ml-auto flex gap-2">
          {sopsOf(topic.id).map((doc) => (
            <Link key={doc} href={`${base}/procedures/${slugOf(doc)}`} title="The written procedure" className="group flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 tabular-nums transition-colors hover:border-primary">
              <FileText className="size-4 text-muted-foreground transition-transform duration-200 group-hover:-rotate-6" /> {doc}
            </Link>
          ))}
        </span>
      </div>

      <nav aria-label="Parts of this topic" className="mb-6 grid grid-cols-3 gap-2 sm:gap-3">
        {STEPS.map((s, i) => {
          const on = s.id === at;
          return (
            <button key={s.id} type="button" aria-current={on ? "step" : undefined} onClick={() => go(s.id)} className={cn("group relative flex min-h-14 items-center gap-3 rounded-xl border px-3 text-left transition-colors sm:px-4", on ? "border-primary bg-primary/8" : "border-border bg-card hover:border-[var(--slate-8)]")}>
              <span className={cn("grid size-8 shrink-0 place-items-center rounded-full transition-colors max-sm:hidden", done[s.id] ? "bg-emerald-600 text-white dark:text-black" : on ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                {done[s.id] ? <Check className="size-4.5" /> : <s.icon className="size-4.5 transition-transform duration-200 group-hover:-rotate-6 group-hover:scale-110" />}
              </span>
              <span className="min-w-0">
                <span className={cn("block", on ? "font-semibold" : "font-medium")}>{s.label}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {done[s.id] ? "Done" : i === 0 ? `${d.read.length} of ${topic.lessons.length} read` : i === 1 ? (d.quiz.tries ? `Best ${d.quiz.best}%` : "10 questions") : d.sim.tries ? `Best ${d.sim.best}` : "3D practice"}
                </span>
              </span>
            </button>
          );
        })}
      </nav>

      {at === "learn" && (
        <Learn
          key={lesson}
          topic={topic}
          read={d.read}
          first={lesson}
          onRead={(id) => change(topic.id, (x) => (x.read.includes(id) ? x : { ...x, read: [...x.read, id] }))}
          onQuiz={() => go("quiz")}
        />
      )}
      {at === "quiz" && (
        <Quiz
          topic={topic}
          best={d.quiz.best}
          onDone={(score, passed) => change(topic.id, (x) => ({ ...x, quiz: { best: Math.max(x.quiz.best, score), tries: x.quiz.tries + 1, passed: x.quiz.passed || passed } }))}
          onLesson={(id) => {
            setLesson(id);
            go("learn");
          }}
          onSim={() => go("sim")}
        />
      )}
      {at === "sim" && (
        <div>
          <div className="card overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={topic.poster ?? "/training/store.webp"} decoding="async" alt="The 3D store room" className="aspect-[16/9] w-full object-cover sm:aspect-[21/9]" />
            <div className="grid gap-3 p-5 sm:grid-cols-2">
              <Choice icon={Lightbulb} title="Guided run" text="The app shows you each step. Do this first." first={!d.sim.guided} onClick={() => setPlaying("guided")} />
              <Choice icon={Timer} title="The test" text="No help, and a different job each time. 80 to pass." first={d.sim.guided} onClick={() => setPlaying("test")} />
            </div>
          </div>
          {d.sim.passed && d.sim.seconds !== null && (
            <p className="mt-3 text-muted-foreground">
              Your best test: {d.sim.best} points. Fastest pass: {clock(d.sim.seconds)}.
            </p>
          )}
        </div>
      )}

      {playing && (
        <Simulation
          mode={playing}
          onLeave={() => setPlaying(null)}
          onFinish={(f) =>
            change(topic.id, (x) =>
              f.guided
                ? { ...x, sim: { ...x.sim, guided: x.sim.guided || f.passed } }
                : { ...x, sim: { ...x.sim, best: Math.max(x.sim.best, f.score), tries: x.sim.tries + 1, passed: x.sim.passed || f.passed, seconds: f.passed ? Math.min(x.sim.seconds ?? Infinity, f.seconds) : x.sim.seconds } },
            )
          }
        />
      )}
    </div>
  );
}

function Choice({ icon: Icon, title, text, first, onClick }: { icon: React.ElementType; title: string; text: string; first: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={cn("group flex items-center gap-4 rounded-xl border p-4 text-left transition-[border-color,background-color,transform] duration-150 active:scale-[0.99]", first ? "border-primary bg-primary text-primary-foreground hover:bg-brand-600" : "border-border hover:border-primary")}>
      <Icon className="size-6 shrink-0 transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6" />
      <span>
        <span className="block font-semibold">{title}</span>
        <span className={cn("block", first ? "text-primary-foreground/90" : "text-muted-foreground")}>{text}</span>
      </span>
    </button>
  );
}
