"use client";
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, GraduationCap, RotateCcw } from "lucide-react";
import { MotionConfig } from "motion/react";
import { CountEnvProvider } from "@/components/count/CountEnv";
import { SAMPLE_MACHINES, SAMPLE_PEOPLE, createSampleStore, type SamplePerson } from "@/lib/countStore.sample";
import type { CountEnv } from "@/lib/counts";
import { cn } from "@/lib/utils";

/** Practice stock count: the real count screens on sample parts. No sign-in, and no connection to the database. */
export default function PracticeLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [who, setWho] = useState<SamplePerson>("siti");
  const [run, setRun] = useState(0);
  const person = useRef(who);
  person.current = who;
  const [store] = useState(() => createSampleStore(() => person.current));

  const env = useMemo<CountEnv>(
    () => ({
      base: "/try/count",
      me: SAMPLE_PEOPLE.find((p) => p.id === who)!.name,
      machines: SAMPLE_MACHINES,
      machineName: (id) => SAMPLE_MACHINES.find((m) => m.id === id)?.name ?? "Any machine",
      store,
      practice: { onShelf: store.onShelf, fillRest: store.fillRest },
    }),
    [who, store],
  );

  return (
    <MotionConfig reducedMotion="user">
      <header className="sticky top-0 z-20 border-b border-border bg-card">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
          <span className="flex min-w-0 flex-1 basis-full items-center gap-2.5 sm:basis-0">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-amber-100 text-amber-800">
              <GraduationCap className="size-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold leading-tight">Practice stock count</span>
              <span className="block text-xs text-muted-foreground">Sample parts. Real stock is not touched.</span>
            </span>
          </span>
          <span className="flex w-full items-center gap-2 sm:w-auto">
            <span className="text-xs text-muted-foreground">You are</span>
            <span className="inline-flex rounded-lg border border-border p-0.5">
              {SAMPLE_PEOPLE.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setWho(p.id)}
                  aria-pressed={who === p.id}
                  title={p.job}
                  className={cn("rounded-md px-3 py-1 text-sm font-medium transition-colors", who === p.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
                >
                  {p.name}
                </button>
              ))}
            </span>
            <button
              className="ml-auto rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
              title="Start the practice over"
              aria-label="Start the practice over"
              onClick={() => {
                store.reset();
                setRun((n) => n + 1);
                router.push("/try/count");
              }}
            >
              <RotateCcw className="size-4" />
            </button>
            <Link href="/" className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground" title="Back to the app" aria-label="Back to the app">
              <ArrowLeft className="size-4" />
            </Link>
          </span>
        </div>
      </header>
      <main className="px-4 py-6">
        <CountEnvProvider value={env}>
          {/* switching person or starting over loads the screen again, as that person */}
          <div key={`${who}-${run}`}>{children}</div>
        </CountEnvProvider>
      </main>
    </MotionConfig>
  );
}
