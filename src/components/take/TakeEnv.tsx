"use client";
import { createContext, useContext } from "react";
import type { TakeEnv } from "@/lib/boxes";

const Ctx = createContext<TakeEnv | null>(null);
export const TakeEnvProvider = Ctx.Provider;

export function useTakeEnv() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useTakeEnv outside TakeEnvProvider");
  return v;
}
