"use client";
import { useEffect, useRef } from "react";
import { Minus, Plus } from "lucide-react";
import { useCountEnv } from "./CountEnv";
import { PartImage } from "@/components/ui";
import type { Part } from "@/lib/types";

/** The counted number: big enough for a thumb, and quick with a keyboard (arrows change it, Enter saves). */
export function NumberPad({ part, value, onChange, onEnter }: { part: Part; value: string; onChange: (v: string) => void; onEnter: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus({ preventScroll: true }), [part.id]);
  const step = (d: number) => onChange(String(Math.max(0, (Number(value) || 0) + d)));
  const btn = "grid size-14 shrink-0 place-items-center rounded-xl border border-border bg-card shadow-xs active:scale-95";

  return (
    <div>
      <PracticeShelf part={part} />
      <label htmlFor="counted" className="mb-2 block text-center text-sm font-medium text-muted-foreground">
        How many {part.unit} are on the shelf?
      </label>
      <div className="mx-auto flex max-w-sm items-center gap-3">
        <button type="button" className={btn} onClick={() => step(-1)} aria-label="One less">
          <Minus className="size-6" />
        </button>
        <input
          id="counted"
          ref={input}
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          placeholder="0"
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              onEnter();
            } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
              e.preventDefault();
              step(e.key === "ArrowUp" ? 1 : -1);
            }
          }}
          className="h-16 min-w-0 flex-1 rounded-xl border-2 border-input bg-card text-center text-4xl font-bold tabular-nums outline-none transition-colors placeholder:text-muted-foreground/40 focus:border-primary"
        />
        <button type="button" className={btn} onClick={() => step(1)} aria-label="One more">
          <Plus className="size-6" />
        </button>
      </div>
    </div>
  );
}

/** Practice only: the pieces lying on the shelf, so there is something to count. Large amounts lie in boxes of 10. */
function PracticeShelf({ part }: { part: Part }) {
  const { practice } = useCountEnv();
  if (!practice) return null;
  const n = practice.onShelf(part.id);
  const boxes = n > 12 ? Math.floor(n / 10) : 0;
  return (
    <div className="mx-auto mb-5 max-w-md">
      <div role="img" aria-label={`Practice shelf with ${n} ${part.unit}`} className="flex min-h-16 flex-wrap items-end justify-center gap-1.5 px-3 pb-1.5">
        {n === 0 && <span className="self-center text-sm text-muted-foreground">The bin is empty</span>}
        {Array.from({ length: boxes }, (_, i) => (
          <span key={`b${i}`} className="grid h-11 w-12 place-items-center rounded-md border border-amber-700/40 border-t-4 bg-amber-100 text-xs font-bold text-amber-900">
            10
          </span>
        ))}
        {Array.from({ length: n - boxes * 10 }, (_, i) => (
          <PartImage key={i} path={part.image_path} className="size-10 rounded-md" />
        ))}
      </div>
      <div className="h-2 rounded-sm bg-foreground/25" />
    </div>
  );
}
