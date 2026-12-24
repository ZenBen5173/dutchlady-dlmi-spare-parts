"use client";
import { isDemo } from "@/lib/demo/flag";

/** Says that the figures beside it are invented. Only shown in the demo. */
export function SampleChip() {
  return isDemo() ? <span className="chip bg-violet-100 text-violet-800 ring-violet-200">Sample figures</span> : null;
}
