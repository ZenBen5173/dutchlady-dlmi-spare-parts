"use client";
import { motion, useReducedMotion } from "motion/react";
import Image from "next/image";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { callName, pickGreeting } from "@/lib/greeting";

/**
 * The welcome line, from Gustflow's Home: it changes with the time of day and each visit. It is drawn after load, on the
 * reader's clock and not the server's, and the space is kept so nothing below jumps. The logo never parts from the first word.
 */
export function Greeting() {
  const { profile } = useApp();
  const reduce = useReducedMotion();
  const name = callName(profile);
  const [line, setLine] = useState<string | null>(null);
  useEffect(() => setLine(pickGreeting(new Date().getHours(), name)), [name]);
  return (
    <h1 className="flex min-h-11 items-center justify-center text-center text-2xl font-normal tracking-tight md:text-4xl">
      {line && (
        <span>
          {line.split(" ").map((word, i) => (
            <motion.span
              key={`${i}-${word}`}
              initial={reduce ? false : { opacity: 0, y: 8, filter: "blur(4px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1], delay: 0.1 + i * 0.06 }}
              className="inline-block whitespace-pre"
            >
              {i === 0 && <Image src="/dutch-lady-logo-round.png" alt="" width={48} height={48} priority className="mr-[0.32em] inline-block size-[1.2em] align-[-0.25em]" />}
              {word}{" "}
            </motion.span>
          ))}
        </span>
      )}
    </h1>
  );
}
