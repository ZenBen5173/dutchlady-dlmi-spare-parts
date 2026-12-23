"use client";
import dynamic from "next/dynamic";
import type { ModelStatus } from "@/lib/useStockModel";
import { SWARM } from "@/components/model/cores/swarm";
import { cn } from "@/lib/utils";

// WebGL runs only in the browser and loads after the rest of the page, so it never holds the page up
const GLStage = dynamic(() => import("@/components/model/cores/GLStage").then((m) => m.GLStage), { ssr: false });

/**
 * The model's live core: tens of thousands of glowing particles flowing along a turning torus knot, drawn on
 * the GPU. Calm while idle; while the model learns a movement the stream swells, speeds up and bursts outward,
 * and retraining lights the stream up as it progresses. The particles lean towards the cursor and scatter
 * away from it. It sits on its own dark tile so the glow shows in light and dark mode.
 */
export function ModelCore({ status, progress, className }: { status: ModelStatus; progress: number; className?: string }) {
  return (
    <div className={cn("aspect-square w-full overflow-hidden rounded-xl bg-gradient-to-b from-[#0a0f1c] to-[#04060b]", className)}>
      <GLStage program={SWARM} status={status} progress={progress} />
    </div>
  );
}
