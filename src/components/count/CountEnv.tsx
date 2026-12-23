"use client";
import { createContext, useContext } from "react";
import type { CountEnv } from "@/lib/counts";

const Ctx = createContext<CountEnv | null>(null);

/** What the count screens run on, so the real count and the practice one are the same screens. */
export const CountEnvProvider = Ctx.Provider;

export function useCountEnv() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useCountEnv outside CountEnvProvider");
  return v;
}
