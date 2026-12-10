"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { Bell } from "lucide-react";
import { AnimatePresence, motion, useAnimation, useReducedMotion } from "motion/react";

const RING = { rotate: [0, -14, 14, -10, 10, 0], transition: { duration: 0.6, ease: "easeInOut" as const } };

/**
 * Bell with a red unread count. Follows the component library's Notification Badge (SmoothUI, MIT) and animated Bell:
 * the badge pops in, the number rolls, and the bell rings with a ping when the count goes up.
 */
export function NotificationBell({ count }: { count: number }) {
  const reduce = useReducedMotion();
  const bell = useAnimation();
  const ping = useAnimation();
  const prev = useRef(count);

  useEffect(() => {
    const arrived = count > prev.current;
    prev.current = count;
    if (!arrived || reduce) return;
    bell.start(RING);
    ping.start({ scale: [1, 2], opacity: [0.7, 0], transition: { duration: 1, repeat: 2, ease: "easeOut" } });
  }, [count, reduce, bell, ping]);

  return (
    <Link
      href="/notifications"
      className="relative rounded-lg p-2 transition-colors hover:bg-[var(--slate-4)]"
      aria-label={count > 0 ? `Notifications, ${count} unread` : "Notifications"}
      onPointerEnter={() => {
        if (!reduce) bell.start(RING);
      }}
    >
      <motion.span className="block origin-top" animate={bell}>
        <Bell className="size-5" />
      </motion.span>
      <AnimatePresence>
        {count > 0 && (
          <motion.span
            initial={reduce ? false : { opacity: 0, scale: 0 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0, transition: { duration: 0.15 } }}
            transition={{ type: "spring", bounce: 0.4, duration: 0.35 }}
            className="pointer-events-none absolute -top-0.5 -right-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-[var(--red-10)] px-1 text-xs leading-none font-semibold text-white tabular-nums ring-2 ring-background"
          >
            <motion.span aria-hidden className="absolute inset-0 -z-10 rounded-full bg-[var(--red-9)]" initial={{ opacity: 0 }} animate={ping} />
            <motion.span key={count} initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
              {count > 99 ? "99+" : count}
            </motion.span>
          </motion.span>
        )}
      </AnimatePresence>
    </Link>
  );
}
