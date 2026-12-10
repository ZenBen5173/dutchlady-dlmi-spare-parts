"use client";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Moon, Sun } from "lucide-react";
import { DURATION, EASE } from "@/lib/motion";
import { THEME_COOKIE } from "@/lib/theme";
import { wipeTheme } from "@/lib/theme-wipe";

/** The component library's light / dark button: the new colours grow out of it as a circle. */
export function ThemeToggle() {
  const [dark, setDark] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  // the server put the class on <html>; read it after mount
  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);

  function flip() {
    const next = !dark;
    document.cookie = `${THEME_COOKIE}=${next ? "dark" : "light"}; path=/; max-age=31536000; samesite=lax`;
    // the page is photographed as soon as this returns, so React has to be done by then
    wipeTheme(ref.current, () => {
      document.documentElement.classList.toggle("dark", next);
      flushSync(() => setDark(next));
    });
  }

  return (
    <button
      ref={ref}
      type="button"
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Light mode" : "Dark mode"}
      onClick={flip}
      className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-card text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={dark ? "sun" : "moon"}
          initial={{ y: 10, opacity: 0, rotate: -35 }}
          animate={{ y: 0, opacity: 1, rotate: 0 }}
          exit={{ y: -10, opacity: 0, rotate: 35 }}
          transition={{ duration: DURATION.fast, ease: EASE.expressive }}
          className="grid place-items-center"
        >
          {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}
