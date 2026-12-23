"use client";
import { useEffect, useRef } from "react";
import type { ModelStatus } from "@/lib/useStockModel";
import { cn } from "@/lib/utils";

/**
 * A small WebGL stage that runs one shader program every frame. It needs no library.
 * Uniforms every program gets:
 *   uT        time in seconds (runs faster while busy)
 *   uRes      canvas size in pixels
 *   uEnergy   0 idle … 1 learning / retraining, eased so changes glide
 *   uPulse    1 at the moment a movement is learned, fading to 0
 *   uProgress retraining progress 0…1 (0 when not retraining)
 *   uMouse    the cursor in the same centred units as the shaders (−1…1 across the short side, y up), eased
 *   uHover    0…1, how close the cursor is to the stage
 *   uLight    1 on the light theme, 0 on the dark theme (additive glow only works on dark)
 * The canvas pauses when off screen or in a hidden tab, renders one still frame for reduced motion,
 * and keeps the pixel ratio at 1.5 or less so it stays smooth on a laptop.
 */
export interface GLProgram {
  fragment: string;
  /** Draw points instead of one full-canvas quad. The vertex shader gets attribute `aSeed` (vec4 of randoms). */
  points?: { vertex: string; count: number };
  /** Additive blending, for glowing particles. On the light theme it falls back to normal blending. */
  additive?: boolean;
}

const QUAD_VERT = `attribute vec2 aPos; varying vec2 vUv; void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

export function GLStage({
  program,
  status,
  progress,
  className,
  freezeAt,
  pulseKey = 0,
}: {
  program: GLProgram;
  status: ModelStatus;
  progress: number;
  className?: string;
  /** For testing: draw one frame at this time and stop. */
  freezeAt?: number;
  /** Change this number to fire a "learned a movement" pulse, even if the status is already learning. */
  pulseKey?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const live = useRef({ status, progress, pulseKey });
  useEffect(() => {
    live.current = { status, progress, pulseKey };
  }, [status, progress, pulseKey]);

  useEffect(() => {
    // a fresh canvas each time: a canvas whose context was lost on clean-up can never draw again
    // (React runs effects twice in development, and the program can change)
    const host = ref.current;
    if (!host) return;
    const canvas = document.createElement("canvas");
    canvas.className = "block size-full";
    host.appendChild(canvas);
    const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
    if (!gl) {
      canvas.remove();
      return;
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s), src);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, program.points ? program.points.vertex : QUAD_VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, program.fragment));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) console.error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    let count = 3;
    if (program.points) {
      count = program.points.count;
      const seeds = new Float32Array(count * 4);
      let s = 1234567;
      for (let i = 0; i < seeds.length; i++) {
        s = (s * 16807) % 2147483647;
        seeds[i] = s / 2147483647;
      }
      gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, "aSeed");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 0, 0);
    } else {
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, "aPos");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    }
    gl.enable(gl.BLEND);
    let light = -1;
    const setTheme = () => {
      const l = document.documentElement.classList.contains("dark") ? 0 : 1;
      if (l === light) return;
      light = l;
      if (program.additive && !l) gl.blendFunc(gl.ONE, gl.ONE);
      else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    };

    const u = (n: string) => gl.getUniformLocation(prog, n);
    const uT = u("uT"), uRes = u("uRes"), uEnergy = u("uEnergy"), uPulse = u("uPulse"), uProgress = u("uProgress"), uMouse = u("uMouse"), uHover = u("uHover"), uLight = u("uLight");

    const resize = () => {
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const busyOf = (s: ModelStatus) => s === "learning" || s === "replaying";
    let energy = busyOf(live.current.status) ? 1 : 0;
    let pulse = 0;
    let prev = live.current.status;
    let prevKey = live.current.pulseKey;
    let t = 0;
    let last = performance.now();
    let raf = 0;
    let visible = true;
    // cursor, in centred units; eased so the shape follows smoothly
    const target = { x: 0, y: 0, h: 0 };
    const mouse = { x: 0, y: 0, h: 0 };
    const onMove = (ev: PointerEvent) => {
      const b = canvas.getBoundingClientRect();
      const m = Math.min(b.width, b.height) / 2 || 1;
      target.x = (ev.clientX - (b.left + b.width / 2)) / m;
      target.y = -(ev.clientY - (b.top + b.height / 2)) / m;
      target.h = Math.max(0, Math.min(1, 1.8 - Math.hypot(target.x, target.y) * 0.8));
    };
    const onLeave = () => {
      target.h = 0;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);

    const frame = (dt: number) => {
      const { status: st, progress: pr, pulseKey: pk } = live.current;
      // pulse only when the model really learns a new movement: idle -> learning, not the first load or a retrain
      if ((st === "learning" && prev === "idle") || pk !== prevKey) pulse = 1;
      prevKey = pk;
      prev = st;
      energy += ((busyOf(st) ? 1 : 0) - energy) * Math.min(1, dt * 2.5);
      pulse = Math.max(0, pulse - dt * 0.8);
      t += dt * (1 + energy * 1.2);
      const k = Math.min(1, dt * 6);
      mouse.x += (target.x - mouse.x) * k;
      mouse.y += (target.y - mouse.y) * k;
      mouse.h += (target.h - mouse.h) * Math.min(1, dt * 3);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(uT, t);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uEnergy, energy);
      gl.uniform1f(uPulse, pulse);
      gl.uniform2f(uMouse, mouse.x, mouse.y);
      gl.uniform1f(uHover, mouse.h);
      setTheme();
      gl.uniform1f(uLight, light);
      gl.uniform1f(uProgress, st === "replaying" ? Math.max(0.001, pr) : 0);
      gl.drawArrays(program.points ? gl.POINTS : gl.TRIANGLES, 0, count);
    };

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      frame(dt);
      raf = visible && !document.hidden ? requestAnimationFrame(loop) : 0;
    };
    const start = () => {
      if (freezeAt != null || reduce) {
        t = freezeAt ?? 3;
        frame(0);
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
    document.addEventListener("visibilitychange", start);
    start();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", start);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      canvas.remove();
    };
  }, [program, freezeAt]);

  return <div ref={ref} className={cn("size-full", className)} aria-hidden />;
}
