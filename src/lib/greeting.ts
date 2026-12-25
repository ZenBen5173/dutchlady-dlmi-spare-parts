import type { Profile } from "@/lib/types";

/** The nickname, or the first name when none is set (also before migration 0016 adds nicknames). */
export function callName(p: Pick<Profile, "full_name" | "username"> & { nickname?: string | null }) {
  return p.nickname?.trim() || (p.full_name || p.username).trim().split(/\s+/)[0];
}

type Part = "morning" | "afternoon" | "evening" | "night";

/** A few lines for each part of the day, and some that fit any time. `{n}` is the name. */
const LINES: Record<Part | "any", string[]> = {
  morning: ["Good morning, {n}", "Morning, {n}", "Fresh start, {n}"],
  afternoon: ["Good afternoon, {n}", "Afternoon, {n}", "Back at it, {n}"],
  evening: ["Good evening, {n}", "Evening, {n}", "Winding down, {n}?"],
  night: ["Working late, {n}?", "Still going, {n}?"],
  any: ["Welcome back, {n}", "Hey there, {n}", "Good to see you, {n}"],
};

export function dayPart(hour: number): Part {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 18) return "afternoon";
  if (hour >= 18 && hour < 22) return "evening";
  return "night";
}

/** One line for this hour: mostly about the time of day, sometimes one for any time. */
export function pickGreeting(hour: number, name: string, random: () => number = Math.random) {
  const lines = random() < 0.7 ? LINES[dayPart(hour)] : LINES.any;
  return lines[Math.floor(random() * lines.length)].replace("{n}", () => name);
}
