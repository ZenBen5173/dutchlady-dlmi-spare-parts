"use client";
import { useEffect, useRef } from "react";

/**
 * Remember the window scroll position for a page and put it back when you return.
 *
 * Next's own scroll restoration gives up when a page fills with data on the
 * client after it mounts (our list pages all do), so the browser lands at the
 * top. This saves the position as you scroll and restores it once `ready` says
 * the rows are on the page, so the browser Back button brings you back to the
 * exact spot you left.
 */
export function useScrollRestore(key: string, ready: boolean) {
  const storeKey = `dlmi-scroll-${key}`;
  const restored = useRef(false);

  // Restore once, after the content that gives the page its height is in.
  useEffect(() => {
    if (!ready || restored.current) return;
    restored.current = true;
    let y = 0;
    try {
      y = Number(sessionStorage.getItem(storeKey) || "0");
    } catch {
      /* storage blocked */
    }
    if (y > 0) {
      // Two frames: let the just-rendered rows lay out before we jump.
      requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, y)));
    }
  }, [ready, storeKey]);

  // Keep the saved position current while the page is open.
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        try {
          sessionStorage.setItem(storeKey, String(window.scrollY));
        } catch {
          /* storage blocked */
        }
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [storeKey]);
}
