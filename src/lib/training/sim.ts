// What every simulation shares: how a run is marked, the safety gear, and a repeatable random.

export type Ppe = "shoes" | "vest" | "gloves";
export const PPE: Record<Ppe, string> = { shoes: "Shoes", vest: "Vest", gloves: "Gloves" };

export interface Mark {
  id: string;
  label: string;
  points: number;
  ok: boolean;
  /** shown when it went wrong: what happened and what to do next time */
  fix: string;
  /** failing this fails the whole run, whatever the score */
  critical?: boolean;
}
export interface Verdict {
  list: Mark[];
  score: number;
  failed: Mark[];
  passed: boolean;
}
export const PASS = 80;
/** The points of every mark in a topic add up to 100. */
export function verdict(list: Mark[]): Verdict {
  const score = list.reduce((n, m) => n + (m.ok ? m.points : 0), 0);
  const failed = list.filter((m) => !m.ok && m.critical);
  return { list, score, failed, passed: score >= PASS && !failed.length };
}

/** The next thing to do, for the guided run. `at` is the thing in the room to point at. */
export interface Step {
  id: string;
  title: string;
  hint: string;
  at: string | null;
}

/** What a finished run hands back to the topic page. */
export interface Finished {
  score: number;
  passed: boolean;
  seconds: number;
  guided: boolean;
}

/** A small repeatable random, so a run can be drawn again from its number. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const addTo = <T,>(list: T[], x: T) => (list.includes(x) ? list : [...list, x]);

/** The app's assumed cost of a stopped machine (Planning > Downtime). */
export const PER_HOUR = 2000;
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const cost = (s: number) => `RM ${Math.round((s / 3600) * PER_HOUR).toLocaleString("en-MY")}`;
