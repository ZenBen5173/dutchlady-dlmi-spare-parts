"use client";
import type { ReactNode } from "react";
import { BatteryFull, Check, Minus, Plus, Signal } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** The storekeeper's handheld: the case, and a screen that slides when `screen` changes. The screen is always light. */
export function Device({ screen, children, className }: { screen: string; children: ReactNode; className?: string }) {
  return (
    <section aria-label="Handheld" className={cn("rounded-[2rem] bg-[#1b1d21] p-2.5 shadow-[0_24px_60px_-12px_rgb(0_0_0/0.65),inset_0_0_0_1.5px_#3a3e45,inset_0_2px_3px_rgb(255_255_255/0.18)]", className)}>
      <div className="mb-1.5 flex items-center justify-center gap-2" aria-hidden>
        <span className="h-1 w-12 rounded-full bg-black shadow-[inset_0_1px_1px_#000]" />
        <span className="size-1.5 rounded-full bg-[#0d1b33] ring-1 ring-[#2c3340]" />
      </div>
      <div className="light flex h-[calc(100%-2.6rem)] flex-col overflow-hidden rounded-[1.1rem] bg-white text-[#1c2024]">
        <div className="flex items-center justify-between bg-[#123a6b] px-3 py-1 text-xs text-white" aria-hidden>
          <span>Spare parts</span>
          <span className="flex items-center gap-1">
            <Signal className="size-3" />
            <BatteryFull className="size-3.5" />
          </span>
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={screen} initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10, transition: { duration: 0.1 } }} transition={tween("fast")} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
            {children}
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="mt-2 flex justify-center" aria-hidden>
        <span className="h-3 w-16 rounded-full bg-[#e9a90f] shadow-[inset_0_-2px_2px_rgb(0_0_0/0.35),inset_0_1px_1px_rgb(255_255_255/0.5)]" />
      </div>
    </section>
  );
}

/** The guided run's next step, on top of the handheld when the handheld is not needed yet. */
export function DoFirst({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="mb-3 rounded-lg bg-[#123a6b] px-3 py-2.5 text-white">
      <p className="text-xs text-white/85">Do this first</p>
      <p className="font-semibold">{title}</p>
      <p className="text-white/90">{hint}</p>
    </div>
  );
}

/** The big green tick after something was saved. */
export function Saved({ title, text }: { title: string; text: ReactNode }) {
  return (
    <div className="flex h-full flex-col items-center justify-center py-8 text-center">
      <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 320, damping: 18 }} className="grid size-14 place-items-center rounded-full bg-[#2a7e3b] text-white">
        <Check className="size-8" />
      </motion.span>
      <p className="mt-3 text-base font-semibold">{title}</p>
      <p className="mt-1 text-[#60646c]">{text}</p>
    </div>
  );
}

/** A choice on the handheld: one of a few, blue when picked. */
export const pickClass = (on: boolean) => cn("min-h-9 rounded-lg border px-3 text-left font-medium transition-colors active:scale-[0.98]", on ? "border-[#3e63dd] bg-[#3e63dd] text-white" : "border-[#d9d9e0] hover:border-[#3e63dd]");
/** The main button at the bottom of a handheld screen. */
export const saveClass = "mt-3 h-11 w-full rounded-lg bg-[#3e63dd] font-semibold text-white transition-colors hover:bg-[#3358d4] disabled:bg-[#e8e8ec] disabled:text-[#60646c]";

/** Minus, number, plus. */
export function Stepper({ value, min = 0, max, onChange }: { value: number; min?: number; max: number; onChange: (n: number) => void }) {
  const step = "grid size-11 place-items-center rounded-lg border border-[#d9d9e0] transition-colors hover:bg-[#f0f0f3] active:scale-95 disabled:opacity-40";
  return (
    <span className="flex items-center gap-2">
      <button type="button" className={step} onClick={() => onChange(value - 1)} disabled={value <= min} aria-label="One less">
        <Minus className="size-4" />
      </button>
      <output className="w-7 text-center text-lg font-semibold tabular-nums">{value}</output>
      <button type="button" className={step} onClick={() => onChange(value + 1)} disabled={value >= max} aria-label="One more">
        <Plus className="size-4" />
      </button>
    </span>
  );
}
