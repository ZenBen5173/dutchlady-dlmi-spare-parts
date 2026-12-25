"use client";
import Link from "next/link";
import { ArrowRight, Award, BookOpenText, Check, ListChecks, PackageSearch } from "lucide-react";
import { motion } from "motion/react";
import { TOPICS } from "@/lib/training/course";
import { stepsOf, useProgress, type StepId } from "@/lib/training/progress";
import { SPRING, tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

export const STEPS: { id: StepId; label: string; icon: React.ElementType }[] = [
  { id: "learn", label: "Learn", icon: BookOpenText },
  { id: "quiz", label: "Quiz", icon: ListChecks },
  { id: "sim", label: "Simulation", icon: PackageSearch },
];

/** The whole course: the topic to do now in front, the rest as a path below it. */
export function Course({ base, who }: { base: string; who: string }) {
  const { of } = useProgress(who);
  const ready = TOPICS.filter((t) => !t.soon);
  const now = ready.find((t) => stepsOf(t, of(t.id)).next) ?? ready[0];
  const at = stepsOf(now, of(now.id));
  const started = at.count > 0 || of(now.id).read.length > 0;
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="page-title mb-4">Training</h1>

      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={tween("slow")}>
        <Link href={`${base}/${now.id}`} className="group card relative block overflow-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
          <div className="relative aspect-[16/9] overflow-hidden sm:aspect-[5/2]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/training/store.jpg" alt="The spare parts store room in the simulation" className="size-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.035]" />
            {at.next === null && (
              <span className="absolute top-3 right-3 flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1 font-medium text-white dark:text-black">
                <Award className="size-4" /> Passed
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-4 p-5">
            <div className="min-w-0 flex-1 basis-72">
              <h2 className="section-title">{now.title}</h2>
              <p className="mt-1 text-muted-foreground">{now.about}</p>
              <ol className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
                {STEPS.map((s) => (
                  <li key={s.id} className={cn("flex items-center gap-1.5", at.done[s.id] ? "text-emerald-700" : at.next === s.id ? "font-medium" : "text-muted-foreground")}>
                    {at.done[s.id] ? <Check className="size-4" /> : <s.icon className="size-4" />}
                    {s.label}
                    {at.done[s.id] && <span className="sr-only">, done</span>}
                  </li>
                ))}
              </ol>
            </div>
            <span className="btn-primary h-11 px-5">
              {at.next === null ? "Practise again" : started ? "Continue" : "Start"}
              <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-1" />
            </span>
          </div>
        </Link>
      </motion.div>

      <h2 className="section-title mt-8 mb-3">Coming next</h2>
      <ol className="grid gap-3 sm:grid-cols-2">
        {TOPICS.filter((t) => t.soon).map((t, i) => (
          <motion.li key={t.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SPRING.soft, delay: 0.12 + i * 0.05 }} className="rounded-xl border border-dashed border-border p-4">
            <p className="item-title">{t.title}</p>
            <p className="mt-0.5 text-muted-foreground">{t.about}</p>
          </motion.li>
        ))}
      </ol>
    </div>
  );
}
