"use client";
import { useState, type ReactNode } from "react";
import { CircleHelp } from "lucide-react";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";

/**
 * A small question-mark button that reveals a short explanation on hover and on click/tap.
 * Keeps the help out of the way until someone wants it.
 */
export function HelpPopover({
  label,
  children,
  iconClassName = "size-4",
}: {
  label: string;
  children: ReactNode;
  /** Size/colour of the question-mark icon; defaults to size-4. */
  iconClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        aria-label={label}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onClick={() => setOpen((v) => !v)}
        className="text-slate-400 transition-colors hover:text-slate-600"
      >
        <CircleHelp className={iconClassName} />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        className="w-72 space-y-1.5 text-sm"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
