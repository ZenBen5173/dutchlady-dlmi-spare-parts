"use client";
import { useCallback, useSyncExternalStore } from "react";
import type { Topic } from "./course";

/** How far this person is. Kept in this browser only, like everything else in the demo. */
export interface Done {
  read: string[];
  quiz: { best: number; tries: number; passed: boolean };
  sim: { best: number; tries: number; passed: boolean; seconds: number | null; guided: boolean };
}
const NONE: Done = { read: [], quiz: { best: 0, tries: 0, passed: false }, sim: { best: 0, tries: 0, passed: false, seconds: null, guided: false } };
type All = Record<string, Done>;

const EMPTY: All = {};
const cache = new Map<string, All>();
const listeners = new Set<() => void>();
const keyOf = (who: string) => `dlmi-training:${who}`;

function load(who: string): All {
  const had = cache.get(who);
  if (had) return had;
  let all = EMPTY;
  try {
    all = (JSON.parse(localStorage.getItem(keyOf(who)) ?? "null") as All | null) ?? EMPTY;
  } catch {
    // storage is blocked or damaged: start from nothing
  }
  cache.set(who, all);
  return all;
}

export function useProgress(who: string) {
  const all = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => load(who),
    () => EMPTY,
  );
  const of = useCallback((topic: string): Done => all[topic] ?? NONE, [all]);
  const change = useCallback(
    (topic: string, f: (d: Done) => Done) => {
      const next = { ...load(who), [topic]: f(load(who)[topic] ?? NONE) };
      cache.set(who, next);
      try {
        localStorage.setItem(keyOf(who), JSON.stringify(next));
      } catch {
        // kept until this tab closes
      }
      listeners.forEach((l) => l());
    },
    [who],
  );
  return { of, change };
}

export type StepId = "learn" | "quiz" | "sim";
export function stepsOf(t: Topic, d: Done) {
  const done = { learn: t.lessons.length > 0 && t.lessons.every((l) => d.read.includes(l.id)), quiz: d.quiz.passed, sim: d.sim.passed };
  const next = (["learn", "quiz", "sim"] as const).find((s) => !done[s]) ?? null;
  return { done, next, count: Object.values(done).filter(Boolean).length };
}
