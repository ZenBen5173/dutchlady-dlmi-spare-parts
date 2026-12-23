"use client";
import { useEffect, useState, type Dispatch, type SetStateAction } from "react";

// What each page last showed, kept in memory until the tab is reloaded or the person signs out.
const seen = new Map<string, unknown>();

/**
 * useState that remembers its value after the page is left, so coming back shows the last data at once while the
 * page's own query fetches it again. Only effects write to it, so on the server it is always empty and the first
 * render still matches.
 */
export function useLastSeen<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => (seen.has(key) ? (seen.get(key) as T) : initial));
  useEffect(() => {
    seen.set(key, value);
  }, [key, value]);
  return [value, setValue];
}

/** Forget everything, so the next person to sign in on this tab never sees the last one's numbers. */
export const forgetLastSeen = () => seen.clear();
