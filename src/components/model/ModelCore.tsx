"use client";
import { useEffect, useRef } from "react";
import type { ModelStatus } from "@/lib/useStockModel";
import { cn } from "@/lib/utils";

/**
 * The model's live core, drawn from formulas on a canvas every frame:
 *   - a sphere of points on a Fibonacci lattice, rotating in 3D, whose surface ripples with
 *     spherical-harmonic-like waves (r = R · (1 + a·sin(3θ + t)·cos(2φ − 1.3t)))
 *   - three closed waveforms around it, each r(α) = R₂ + A·sin(kα + ωt)·envelope, like a voice assistant
 *   - an instrument ring of ticks and turning arc segments
 * Its energy follows what the model is doing: calm when idle, waves surge and colours turn violet while
 * it learns, and retraining draws a progress arc. It pauses when off screen or in a hidden tab, and
 * draws one still frame for reduced motion.
 */
export function ModelCore({ status, progress, className }: { status: ModelStatus; progress: number; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const live = useRef({ status, progress });
  useEffect(() => {
    live.current = { status, progress };
  }, [status, progress]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Fibonacci lattice: evenly spread points on a unit sphere
    const N = 520;
    const pts: { x: number; y: number; z: number; th: number; ph: number }[] = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const y = 1 - (2 * (i + 0.5)) / N;
      const r = Math.sqrt(1 - y * y);
      const ph = golden * i;
      pts.push({ x: Math.cos(ph) * r, y, z: Math.sin(ph) * r, th: Math.acos(y), ph });
    }

    let size = 0;
    let dpr = 1;
    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      size = canvas.clientWidth;
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const busy0 = live.current.status === "learning" || live.current.status === "replaying";
    let energy = busy0 ? 1 : 0.25; // eased towards the target for the current status
    let hue = busy0 ? 1 : 0; // 0 = blue, 1 = violet
    let t = 0;
    let last = performance.now();
    let raf = 0;
    let visible = true;
    let pulses: number[] = [];
    let prevStatus = live.current.status;

    const mix = (a: number[], b: number[], k: number) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
    const BLUE = [37, 99, 235];
    const CYAN = [34, 211, 238];
    const VIOLET = [139, 92, 246];
    const PINK = [236, 72, 153];
    const rgba = (c: number[], a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

    const draw = (dt: number) => {
      const { status: st, progress: pr } = live.current;
      if (st === "learning" && prevStatus !== "learning") pulses.push(0);
      prevStatus = st;
      const busy = st === "learning" || st === "replaying";
      energy += ((busy ? 1 : 0.25) - energy) * Math.min(1, dt * 3);
      hue += ((busy ? 1 : 0) - hue) * Math.min(1, dt * 2.5);
      t += dt * (0.6 + energy * 1.4);

      const c1 = mix(BLUE, VIOLET, hue);
      const c2 = mix(CYAN, PINK, hue);
      const W = size * dpr;
      const cx = W / 2;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, W, W);
      const R = W * 0.25;

      // soft core glow
      const g = ctx.createRadialGradient(cx, cx, 0, cx, cx, R * 1.5);
      g.addColorStop(0, rgba(c1, 0.22 + energy * 0.18));
      g.addColorStop(1, rgba(c1, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cx, R * 1.5, 0, Math.PI * 2);
      ctx.fill();

      // rippling point sphere, rotated about Y then tilted about X, with perspective
      const ry = t * 0.35;
      const rx = 0.4 + Math.sin(t * 0.2) * 0.15;
      const amp = 0.012 + (energy - 0.25) * 0.16;
      const cosY = Math.cos(ry), sinY = Math.sin(ry), cosX = Math.cos(rx), sinX = Math.sin(rx);
      const proj: { x: number; y: number; z: number; d: number }[] = [];
      for (const p of pts) {
        const d = 1 + amp * Math.sin(3 * p.th + t * 1.7) * Math.cos(2 * p.ph - t * 1.3);
        const x = p.x * d, y = p.y * d, z = p.z * d;
        const x1 = x * cosY + z * sinY;
        const z1 = -x * sinY + z * cosY;
        const y1 = y * cosX - z1 * sinX;
        const z2 = y * sinX + z1 * cosX;
        const persp = 4 / (4 - z2);
        proj.push({ x: cx + x1 * R * persp, y: cx + y1 * R * persp, z: z2, d });
      }
      proj.sort((a, b) => a.z - b.z);
      for (const p of proj) {
        const front = (p.z + 1) / 2; // 0 back, 1 front
        const c = mix(c1, c2, Math.min(1, Math.max(0, (p.d - 1) / amp / 2 + 0.5)));
        ctx.fillStyle = rgba(c, 0.15 + front * 0.8);
        ctx.beginPath();
        ctx.arc(p.x, p.y, (0.5 + front * 1.2) * dpr, 0, Math.PI * 2);
        ctx.fill();
      }

      // three voice-like waveforms around the sphere
      const waves = [
        { k: 3, w: 1.1, ph: 0, col: c1, a: 1 },
        { k: 5, w: -1.6, ph: 2, col: c2, a: 0.8 },
        { k: 7, w: 2.1, ph: 4, col: mix(c1, c2, 0.5), a: 0.6 },
      ];
      ctx.lineWidth = 1.6 * dpr;
      for (const wv of waves) {
        ctx.strokeStyle = rgba(wv.col, 0.55 * wv.a + energy * 0.3);
        ctx.beginPath();
        for (let i = 0; i <= 180; i++) {
          const a = (i / 180) * Math.PI * 2;
          const env = 0.55 + 0.45 * Math.sin(a * 2 + t * 0.7 + wv.ph);
          const r = R * 1.5 + R * (0.04 + energy * 0.12) * env * Math.sin(wv.k * a + t * wv.w + wv.ph);
          const x = cx + Math.cos(a) * r;
          const y = cx + Math.sin(a) * r;
          if (i) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        }
        ctx.stroke();
      }

      // instrument ring: ticks, turning arc segments, progress while retraining
      const Rr = W * 0.47;
      ctx.strokeStyle = rgba(c1, 0.35);
      ctx.lineWidth = 1 * dpr;
      ctx.beginPath();
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * Math.PI * 2 - t * 0.05;
        const len = i % 6 === 0 ? 7 : 3.5;
        ctx.moveTo(cx + Math.cos(a) * Rr, cx + Math.sin(a) * Rr);
        ctx.lineTo(cx + Math.cos(a) * (Rr - len * dpr), cx + Math.sin(a) * (Rr - len * dpr));
      }
      ctx.stroke();
      ctx.lineCap = "round";
      ctx.lineWidth = 2.5 * dpr;
      for (let s = 0; s < 3; s++) {
        const a0 = t * (0.5 + s * 0.15) * (s % 2 ? -1 : 1) + (s * Math.PI * 2) / 3;
        ctx.strokeStyle = rgba(s % 2 ? c2 : c1, 0.75);
        ctx.beginPath();
        ctx.arc(cx, cx, Rr - 12 * dpr, a0, a0 + 0.7 + energy * 0.5);
        ctx.stroke();
      }
      if (st === "replaying") {
        ctx.strokeStyle = rgba(c2, 0.95);
        ctx.lineWidth = 4 * dpr;
        ctx.shadowColor = rgba(c2, 0.8);
        ctx.shadowBlur = 10 * dpr;
        ctx.beginPath();
        ctx.arc(cx, cx, Rr - 22 * dpr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.001, pr));
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      // a pulse rings out for each movement learned
      pulses = pulses.map((p) => p + dt * 0.9).filter((p) => p < 1);
      for (const p of pulses) {
        ctx.strokeStyle = rgba(c2, (1 - p) * 0.8);
        ctx.lineWidth = 2 * dpr;
        ctx.beginPath();
        ctx.arc(cx, cx, R * (1 + p), 0, Math.PI * 2);
        ctx.stroke();
      }
    };

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      draw(dt);
      raf = visible && !document.hidden ? requestAnimationFrame(loop) : 0;
    };
    const start = () => {
      if (reduce) {
        draw(0);
        return;
      }
      if (!raf && visible && !document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(loop);
      }
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      start();
    });
    io.observe(canvas);
    const onVis = () => start();
    document.addEventListener("visibilitychange", onVis);
    start();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  return (
    <div className={cn("relative mx-auto aspect-square w-full max-w-[220px]", className)}>
      <canvas ref={canvasRef} className="size-full" aria-hidden />
      {status === "replaying" && (
        <div className="absolute inset-0 grid place-items-center text-sm font-semibold text-foreground">{Math.round(progress * 100)}%</div>
      )}
    </div>
  );
}
