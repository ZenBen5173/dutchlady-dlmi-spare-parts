"use client";
import { useEffect, useState } from "react";
import { isDemo } from "@/lib/demo/flag";

/** Says that the figures beside it are invented. Only shown in demo mode. */
export function SampleChip() {
  // read after mount because the server doesn't know
  const [on, setOn] = useState(false);
  useEffect(() => setOn(isDemo()), []);
  return on ? <span className="chip bg-violet-100 text-violet-800 ring-violet-200">Sample figures</span> : null;
}
