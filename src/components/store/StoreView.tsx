"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2, Minus, Plus, Scan } from "lucide-react";
import type { Looks, StoreScene } from "./scene";
import { prefersReducedMotion } from "@/lib/reduced-motion";
import type { Room } from "@/lib/storeRoom";
import { cn } from "@/lib/utils";

type Tag = { code: string; x: number; y: number };

/** The room itself: turn it, zoom, tap a bin. The 3D code (three.js) only loads when this is on screen. */
export function StoreView({
  room,
  looks,
  chosen,
  rack = null,
  onPick,
  onPickRack,
  onOverview,
  tagOf = (c) => c,
  bare,
  className,
}: {
  room: Room;
  looks: Looks;
  /** Bins in focus. The camera flies to the first. */
  chosen: string[];
  /** A rack to face when no bin is chosen. */
  rack?: string | null;
  onPick?: (code: string) => void;
  onPickRack?: (name: string) => void;
  /** "Whole room" was pressed. */
  onOverview?: () => void;
  /** The words above a bin. */
  tagOf?: (code: string) => string;
  /** Only the picture: no zoom buttons, and nothing at all on a device without 3D. */
  bare?: boolean;
  className?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const tags = useRef<HTMLDivElement>(null);
  const scene = useRef<StoreScene | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const latest = useRef({ looks, chosen, rack, onPick, onPickRack, tagOf });
  useEffect(() => {
    latest.current = { looks, chosen, rack, onPick, onPickRack, tagOf };
  });

  useEffect(() => {
    let gone = false;
    let s: StoreScene | null = null;
    const html = document.documentElement;
    const theme = new MutationObserver(() => s?.setDark(html.classList.contains("dark")));
    // the names move with the bins every frame, so they are written straight to the page
    const tag = (at: Tag[]) => {
      const el = tags.current;
      if (!el) return;
      while (el.children.length > at.length) el.lastChild!.remove();
      at.forEach((t, i) => {
        let node = el.children[i] as HTMLElement | undefined;
        if (!node) {
          node = document.createElement("div");
          node.className = "absolute top-0 left-0 rounded-md bg-[#0b2340] px-2 py-1 text-xs font-semibold whitespace-nowrap text-white shadow-md";
          el.append(node);
        }
        const text = latest.current.tagOf(t.code);
        if (node.textContent !== text) node.textContent = text;
        node.style.transform = `translate(${t.x}px, ${t.y}px) translate(-50%, -100%)`;
      });
    };
    import("./scene")
      .then(({ createStoreScene }) => {
        if (gone || !host.current) return;
        s = createStoreScene(host.current, room, { pick: (c) => latest.current.onPick?.(c), pickRack: (r) => latest.current.onPickRack?.(r), tag }, { dark: html.classList.contains("dark"), calm: prefersReducedMotion() });
        s.show(latest.current.looks, latest.current.chosen, latest.current.rack);
        theme.observe(html, { attributes: true, attributeFilter: ["class"] });
        scene.current = s;
        setState("ready");
      })
      .catch(() => !gone && setState("failed"));
    return () => {
      gone = true;
      theme.disconnect();
      s?.dispose();
      scene.current = null;
    };
  }, [room]);

  useEffect(() => {
    scene.current?.show(looks, chosen, rack);
  }, [looks, chosen, rack]);

  if (bare && state === "failed") return null;
  const button = "grid size-11 place-items-center rounded-lg bg-white text-[#0b2340] shadow-md transition-transform hover:scale-105 active:scale-95 outline-none focus-visible:ring-2 focus-visible:ring-[#ffc42e]";
  return (
    <div ref={host} role="group" aria-label="3D store room" className={cn("relative overflow-hidden bg-[#0a5cab] dark:bg-[#0a2745]", className)}>
      <div ref={tags} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden" />
      {state === "loading" && <Loader2 className="absolute inset-0 m-auto size-8 animate-spin text-white/80" aria-label="Loading the store room" />}
      {state === "failed" && <p className="absolute inset-0 m-auto h-fit px-6 text-center font-medium text-white">This device can&apos;t show 3D. The list still works.</p>}
      {state === "ready" && !bare && (
        <div className="absolute top-3 right-3 flex gap-1.5 sm:flex-col">
          <button type="button" className={button} aria-label="Zoom in" title="Zoom in" onClick={() => scene.current?.zoom(0.75)}>
            <Plus className="size-5" />
          </button>
          <button type="button" className={button} aria-label="Zoom out" title="Zoom out" onClick={() => scene.current?.zoom(1.33)}>
            <Minus className="size-5" />
          </button>
          <button
            type="button"
            className={button}
            aria-label="Whole room"
            title="Whole room"
            onClick={() => {
              onOverview?.();
              scene.current?.overview();
            }}
          >
            <Scan className="size-5" />
          </button>
        </div>
      )}
    </div>
  );
}
