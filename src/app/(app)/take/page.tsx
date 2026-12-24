"use client";
import { Suspense, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { useApp } from "@/components/AppProvider";
import { TakeEnvProvider } from "@/components/take/TakeEnv";
import { TakeFlow } from "@/components/take/TakeFlow";
import type { TakeEnv } from "@/lib/boxes";
import { liveTakeStore } from "@/lib/takeStore";

function Take() {
  const { machines, stations } = useApp();
  const sp = useSearchParams();
  const box = sp.get("box") ?? undefined;
  const shelf = sp.get("shelf") ?? undefined;
  const part = Number(sp.get("part")) || undefined;
  const env = useMemo<TakeEnv>(() => ({ base: "/take", store: liveTakeStore, machines, stations, practice: false }), [machines, stations]);
  // another label opened while this page is on screen starts over
  return (
    <TakeEnvProvider value={env}>
      <TakeFlow key={`${box}|${shelf}|${part}`} start={{ box, shelf, part }} />
    </TakeEnvProvider>
  );
}

export default function TakePage() {
  return (
    <Suspense>
      <Take />
    </Suspense>
  );
}
