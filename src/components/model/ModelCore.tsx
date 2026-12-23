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
 * away from it. It glows on the dark theme and is drawn in deep colours on the light theme, with no box around it.
 */
export function ModelCore({ status, progress, className }: { status: ModelStatus; progress: number; className?: string }) {
  return (
    <div className={cn("relative aspect-square w-full", className)}>
      {/* the canvas reaches past the box on every side, so the cursor can push particles out without a cut edge */}
      <div className="pointer-events-none absolute -inset-[20%]">
        <GLStage program={SWARM} status={status} progress={progress} />
      </div>
    </div>
  );
}
