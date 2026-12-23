"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { ModelStatus } from "@/lib/useStockModel";
import { HOLO, LIQUID, SWARM } from "@/components/model/cores/programs";
import { cn } from "@/lib/utils";

// WebGL only runs in the browser, and only this page loads it
const GLStage = dynamic(() => import("@/components/model/cores/GLStage").then((m) => m.GLStage), { ssr: false });

const CORES = [
  { key: "holo", name: "Holo core", program: HOLO },
  { key: "liquid", name: "Liquid light", program: LIQUID },
  { key: "swarm", name: "Particle swarm", program: SWARM },
] as const;

/** Three live versions of the Prediction model's core, side by side, to pick one. No sign-in needed. */
export default function TryModelCores() {
  const [status, setStatus] = useState<ModelStatus>("idle");
  const [progress, setProgress] = useState(0);
  const [pulseKey, setPulseKey] = useState(0);
  const [freezeAt, setFreezeAt] = useState<number | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);

  // ?t=2.5 draws one still frame at that time, ?s=learning sets the state (used to check the shaders)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("t")) setFreezeAt(Number(q.get("t")));
    const s = q.get("s") as ModelStatus | null;
    if (s) setStatus(s);
    if (q.get("p")) setProgress(Number(q.get("p")));
  }, []);

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    if (tick.current) clearInterval(tick.current);
  };
  const learnOne = () => {
    clear();
    setStatus("learning");
    setPulseKey((k) => k + 1);
    timer.current = setTimeout(() => setStatus("idle"), 2400);
  };
  const retrain = () => {
    clear();
    setProgress(0);
    setStatus("replaying");
    const t0 = performance.now();
    tick.current = setInterval(() => {
      const p = Math.min(1, (performance.now() - t0) / 4000);
      setProgress(p);
      if (p >= 1) {
        clear();
        setStatus("idle");
      }
    }, 50);
  };
  useEffect(() => clear, []);

  return (
    <main className="min-h-screen bg-[#05070d] px-4 py-8 text-slate-100">
      <div className="mx-auto max-w-6xl">
        <h1 className="text-xl font-semibold">Prediction model core</h1>
        <p className="mt-1 text-sm text-slate-400">Three live versions. Move your cursor over them, then try each state.</p>

        <div className="mt-4 flex flex-wrap gap-2">
          <Btn on={status === "idle"} onClick={() => (clear(), setStatus("idle"))}>
            Idle
          </Btn>
          <Btn on={status === "learning"} onClick={learnOne}>
            Learn a movement
          </Btn>
          <Btn on={status === "replaying"} onClick={retrain}>
            Retrain
          </Btn>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {CORES.map((c) => (
            <section key={c.key} className="rounded-2xl border border-white/10 bg-gradient-to-b from-[#0a0f1c] to-[#04060b] p-3">
              <div className="aspect-square w-full">
                <GLStage program={c.program} status={status} progress={progress} pulseKey={pulseKey} freezeAt={freezeAt} />
              </div>
              <div className="px-1 pt-2 text-sm font-medium text-slate-300">{c.name}</div>
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}

function Btn({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "rounded-lg border px-3 py-1.5 text-sm transition",
        on ? "border-cyan-400/60 bg-cyan-400/15 text-cyan-100" : "border-white/15 bg-white/5 text-slate-300 hover:bg-white/10",
      )}
    >
      {children}
    </button>
  );
}
