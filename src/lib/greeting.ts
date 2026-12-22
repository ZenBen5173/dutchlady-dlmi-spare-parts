import type { Profile } from "@/lib/types";

/** The nickname, or the first name when none is set (also before migration 0016 adds nicknames). */
export function callName(p: Pick<Profile, "full_name" | "username"> & { nickname?: string | null }) {
  return p.nickname?.trim() || (p.full_name || p.username).trim().split(/\s+/)[0];
}

export function greetingFor(hour: number) {
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 18) return "Good afternoon";
  return "Good evening";
}
