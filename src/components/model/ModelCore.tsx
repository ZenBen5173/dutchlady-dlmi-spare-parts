"use client";
import { useReducedMotion } from "motion/react";
import type { ModelStatus } from "@/lib/useStockModel";
import { cn } from "@/lib/utils";

/**
 * The model's animated core: a glowing colour ring around a glass orb with a slow plasma inside,
 * two tilted orbits with travelling sparks, and tick marks. It idles slowly, and while learning it
 * spins up, turns violet and sends out pulses. While retraining, the ring fills up with progress.
 *
 * Plain CSS transforms and opacity only (no canvas, no WebGL, no extra library), so it stays light.
 */
export function ModelCore({ status, progress, className }: { status: ModelStatus; progress: number; className?: string }) {
  const reduce = useReducedMotion();
  const busy = status === "learning" || status === "replaying";
  const replaying = status === "replaying";
  const pct = Math.round(progress * 100);

  return (
    <div className={cn("mc relative mx-auto aspect-square w-full max-w-[200px]", busy && "mc-busy", reduce && "mc-still", className)} aria-hidden>
      <style>{CSS}</style>

      {/* soft halo behind everything */}
      <div className="mc-halo" />

      {/* colour ring: a turning conic gradient cut to a ring, with a blurred copy as glow */}
      <div className={cn("mc-ring mc-ring-glow", replaying && "mc-dim")} />
      <div className={cn("mc-ring", replaying && "mc-dim")} />
      {replaying && (
        <svg viewBox="0 0 200 200" className="mc-progress">
          <circle cx="100" cy="100" r="78.5" pathLength={100} strokeDasharray={`${pct} 100`} />
        </svg>
      )}

      {/* tick marks */}
      <svg viewBox="0 0 200 200" className="mc-ticks">
        {Array.from({ length: 72 }, (_, i) => (
          <line key={i} x1="100" y1="3" x2="100" y2={i % 6 === 0 ? 10 : 7} strokeWidth={i % 6 === 0 ? 1.4 : 0.7} transform={`rotate(${i * 5} 100 100)`} />
        ))}
      </svg>

      {/* tilted orbits with sparks */}
      <div className="mc-orbit mc-orbit-a">
        <div className="mc-path">
          <span className="mc-spark" />
        </div>
      </div>
      <div className="mc-orbit mc-orbit-b">
        <div className="mc-path">
          <span className="mc-spark" />
        </div>
      </div>

      {/* pulses while learning */}
      {busy && (
        <>
          <span className="mc-pulse" />
          <span className="mc-pulse mc-pulse-2" />
        </>
      )}

      {/* glass orb with moving plasma */}
      <div className="mc-orb">
        <span className="mc-blob mc-blob-a" />
        <span className="mc-blob mc-blob-b" />
        <span className="mc-blob mc-blob-c" />
        <span className="mc-shine" />
      </div>

      {replaying && <div className="absolute inset-0 grid place-items-center text-base font-semibold text-white drop-shadow">{pct}%</div>}
    </div>
  );
}

const RING_MASK = "radial-gradient(farthest-side, transparent calc(100% - 7px), #000 calc(100% - 6px))";

const CSS = `
.mc { position: relative; width: 100%; aspect-ratio: 1; margin: 0 auto; --c1: #2563eb; --c2: #22d3ee; --c3: #818cf8; --speed: 1; }
.mc-busy { --c1: #7c3aed; --c2: #f0abfc; --c3: #38bdf8; --speed: .3; }
.mc > * { position: absolute; }

.mc-halo { inset: 8%; border-radius: 50%; background: radial-gradient(circle, color-mix(in oklab, var(--c1) 35%, transparent), transparent 70%); filter: blur(14px); animation: mc-breathe calc(4s * var(--speed)) ease-in-out infinite; }

.mc-ring { inset: 9%; border-radius: 50%;
  background: conic-gradient(from 0deg, var(--c1), var(--c2), var(--c3), transparent 62%, var(--c1));
  -webkit-mask: ${RING_MASK}; mask: ${RING_MASK};
  animation: mc-spin calc(6s * var(--speed)) linear infinite; transition: background .6s; }
.mc-ring-glow { filter: blur(7px); opacity: .85; }
.mc-dim { opacity: .2; }
.mc-progress { inset: 0; width: 100%; height: 100%; transform: rotate(-90deg); fill: none; stroke: var(--c1); stroke-width: 6; stroke-linecap: round; filter: drop-shadow(0 0 6px var(--c2)); transition: stroke-dasharray .2s; }

.mc-ticks { inset: 0; width: 100%; height: 100%; stroke: var(--c1); opacity: .35; animation: mc-spin calc(90s * var(--speed)) linear infinite reverse; }

.mc-orbit { inset: 20%; perspective: 400px; }
.mc-path { position: absolute; inset: 0; border-radius: 50%; border: 1px solid color-mix(in oklab, var(--c3) 45%, transparent); animation: mc-spin calc(var(--t) * var(--speed)) linear infinite; }
.mc-orbit-a { transform: rotateX(68deg) rotateZ(20deg); --t: 5s; }
.mc-orbit-b { transform: rotateX(68deg) rotateZ(-50deg); --t: 8s; }
.mc-orbit-b .mc-path { animation-direction: reverse; }
.mc-spark { position: absolute; top: -4px; left: calc(50% - 4px); width: 8px; height: 8px; border-radius: 50%; background: #fff; box-shadow: 0 0 6px 2px var(--c2), 0 0 14px 4px var(--c1); }

.mc-orb { inset: 31%; border-radius: 50%; overflow: hidden; isolation: isolate;
  background: radial-gradient(circle at 50% 60%, color-mix(in oklab, var(--c1) 70%, #0b1022), #0b1022);
  box-shadow: 0 0 24px color-mix(in oklab, var(--c1) 60%, transparent), inset 0 0 12px rgba(255,255,255,.25); }
.mc-blob { position: absolute; width: 70%; height: 70%; border-radius: 50%; filter: blur(10px); mix-blend-mode: screen; opacity: .9; }
.mc-blob-a { background: var(--c2); top: -10%; left: -10%; animation: mc-drift-a calc(7s * var(--speed)) ease-in-out infinite; }
.mc-blob-b { background: var(--c3); bottom: -15%; right: -10%; animation: mc-drift-b calc(9s * var(--speed)) ease-in-out infinite; }
.mc-blob-c { background: var(--c1); top: 25%; left: 20%; width: 55%; height: 55%; animation: mc-drift-c calc(5s * var(--speed)) ease-in-out infinite; }
.mc-shine { position: absolute; inset: 0; border-radius: 50%; background: radial-gradient(circle at 32% 26%, rgba(255,255,255,.85), rgba(255,255,255,0) 32%), radial-gradient(circle at 70% 80%, rgba(255,255,255,.15), transparent 40%); }

.mc-pulse { inset: 31%; border-radius: 50%; border: 2px solid var(--c2); animation: mc-pulse 1.4s ease-out infinite; }
.mc-pulse-2 { animation-delay: .7s; }

@keyframes mc-spin { to { transform: rotate(360deg) } }
.mc-orbit-a .mc-path, .mc-orbit-b .mc-path { transform-origin: 50% 50%; }
@keyframes mc-breathe { 0%,100% { opacity: .55; transform: scale(.96) } 50% { opacity: 1; transform: scale(1.04) } }
@keyframes mc-drift-a { 0%,100% { transform: translate(0,0) scale(1) } 50% { transform: translate(35%,25%) scale(1.2) } }
@keyframes mc-drift-b { 0%,100% { transform: translate(0,0) scale(1.1) } 50% { transform: translate(-30%,-35%) scale(.9) } }
@keyframes mc-drift-c { 0%,100% { transform: translate(0,0) } 33% { transform: translate(-25%,15%) } 66% { transform: translate(20%,-20%) } }
@keyframes mc-pulse { from { transform: scale(1); opacity: .8 } to { transform: scale(2.3); opacity: 0 } }

.mc-still *, .mc-still { animation: none !important; }
`;
