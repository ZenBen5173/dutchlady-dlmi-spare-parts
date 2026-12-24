"use client";
import { useEffect, useState } from "react";
import { Pause, Play } from "lucide-react";
import { fmtDate } from "@/lib/utils";

const LAST = 60;

/** Plays the next 60 days, so people see which bins run out if nobody orders. */
export function DaysAhead({ day, onDay }: { day: number; onDay: (day: number) => void }) {
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    if (day >= LAST) return setPlaying(false);
    const t = setTimeout(() => onDay(day + 1), 120);
    return () => clearTimeout(t);
  }, [playing, day, onDay]);

  const on = new Date();
  on.setDate(on.getDate() + day);
  return (
    <div className="flex flex-wrap items-center gap-x-3">
      <button
        type="button"
        className="btn-primary h-11 shrink-0"
        onClick={() => {
          if (!playing && day >= LAST) onDay(0);
          setPlaying(!playing);
        }}
      >
        {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
        {playing ? "Pause" : <>Next {LAST} days</>}
      </button>
      <input
        type="range"
        min={0}
        max={LAST}
        value={day}
        aria-label="Days from today"
        aria-valuetext={day ? `In ${day} days` : "Today"}
        className="h-11 min-w-0 flex-1 accent-primary max-sm:order-last max-sm:basis-full"
        onChange={(e) => {
          setPlaying(false);
          onDay(Number(e.target.value));
        }}
      />
      <p className="shrink-0 text-sm sm:w-24 sm:text-right font-semibold tabular-nums">
        {day ? `In ${day} ${day === 1 ? "day" : "days"}` : "Today"}
        <span className="block text-xs font-normal text-muted-foreground">{fmtDate(on.toISOString())}</span>
      </p>
    </div>
  );
}
