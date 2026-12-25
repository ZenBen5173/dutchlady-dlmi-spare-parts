"use client";
import { MotionConfig } from "motion/react";

/** The training without signing in. It holds invented parts only and never talks to the database. */
export default function TryTrainingLayout({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <main className="px-4 py-6">{children}</main>
    </MotionConfig>
  );
}
