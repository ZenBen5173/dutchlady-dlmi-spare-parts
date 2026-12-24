"use client";
import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, GraduationCap, RotateCcw } from "lucide-react";
import { MotionConfig } from "motion/react";
import { TakeEnvProvider } from "@/components/take/TakeEnv";
import { TakeFlow } from "@/components/take/TakeFlow";
import type { TakeEnv } from "@/lib/boxes";
import { SAMPLE_MACHINES, SAMPLE_STATIONS, createSampleTakeStore } from "@/lib/takeStore.sample";

/** Practice taking a part: the real screens on sample parts. No sign-in, and no connection to the database. */
function Practice() {
  const sp = useSearchParams();
  const [store] = useState(createSampleTakeStore);
  const [run, setRun] = useState(0);
  const env = useMemo<TakeEnv>(() => ({ base: "/try/take", store, machines: SAMPLE_MACHINES, stations: SAMPLE_STATIONS, practice: true }), [store]);
  return (
    <MotionConfig reducedMotion="user">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-xl items-center gap-2.5 px-4 py-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-amber-100 text-amber-800">
            <GraduationCap className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm leading-tight font-semibold">Practice</span>
            <span className="block text-xs text-muted-foreground">Sample parts. Real stock is not touched.</span>
          </span>
          <button
            className="grid size-11 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
            title="Start the practice over"
            aria-label="Start the practice over"
            onClick={() => {
              store.reset();
              setRun((n) => n + 1);
            }}
          >
            <RotateCcw className="size-4" />
          </button>
          <Link href="/" className="grid size-11 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground" title="Back to the app" aria-label="Back to the app">
            <ArrowLeft className="size-4" />
          </Link>
        </div>
      </header>
      <main className="px-4 py-5">
        <TakeEnvProvider value={env}>
          <TakeFlow key={run} start={{ box: sp.get("box") ?? undefined, shelf: sp.get("shelf") ?? undefined }} />
        </TakeEnvProvider>
      </main>
    </MotionConfig>
  );
}

export default function PracticeTakePage() {
  return (
    <Suspense>
      <Practice />
    </Suspense>
  );
}
