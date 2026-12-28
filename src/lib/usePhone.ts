"use client";
import { useSyncExternalStore } from "react";

/** Below Tailwind's `sm`, where a wide table would run off the screen. */
const QUERY = "(max-width: 639px)";

const subscribe = (changed: () => void) => {
  const m = window.matchMedia(QUERY);
  m.addEventListener("change", changed);
  return () => m.removeEventListener("change", changed);
};

/** True on a phone-sized screen. False on the server and in the first render, so the two match. */
export const usePhone = () => useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false);
