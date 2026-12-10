"use client";
import { motion } from "motion/react";
import { Switch as SwitchPrimitive } from "radix-ui";
import { SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** An on / off switch: the knob slides on a spring. */
export function Switch({ checked, className, ...props }: Omit<React.ComponentProps<typeof SwitchPrimitive.Root>, "checked"> & { checked: boolean }) {
  return (
    <SwitchPrimitive.Root
      checked={checked}
      className={cn(
        "inline-flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 outline-none focus-visible:ring-3 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50",
        checked ? "justify-end bg-primary" : "justify-start bg-[var(--slate-7)]",
        className,
      )}
      {...props}
    >
      <motion.span layout transition={SPRING.snappy} className="block size-5 rounded-full bg-white shadow-sm" />
    </SwitchPrimitive.Root>
  );
}
