"use client";
import { useState } from "react";
import { Switch } from "@/components/ui/switch";
import { switchDemo } from "@/lib/demo/flag";
import { cn } from "@/lib/utils";

/** Fills the empty parts of the app with sample data. Nothing done while it is on is saved. */
export function DemoToggle({ on }: { on: boolean }) {
  // moves at once; the page then loads again with the other data
  const [checked, setChecked] = useState(on);
  return (
    <label
      title={on ? "Sample data fills the gaps. Nothing you do is saved." : "Fill the gaps with sample data"}
      className={cn(
        "flex h-9 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-sm font-medium transition-colors",
        checked ? "bg-[var(--amber-4)] text-[var(--amber-11)]" : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      Demo
      <Switch
        checked={checked}
        aria-label="Demo mode"
        className={cn(checked && "bg-[var(--amber-9)]")}
        onCheckedChange={(next) => {
          setChecked(next);
          // let the knob arrive first
          setTimeout(() => switchDemo(next), 220);
        }}
      />
    </label>
  );
}
