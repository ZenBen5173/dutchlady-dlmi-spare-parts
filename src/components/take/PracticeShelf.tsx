"use client";
import { QrCode } from "./QrCode";
import { boxRef, boxUrl, shelfUrl, type Box } from "@/lib/boxes";

/** Practice only: the shelf with its labels, so there is something to scan. Tapping a label scans it. */
export function PracticeShelf({ shelf, boxes, onScan }: { shelf: string; boxes: Box[]; onScan: (text: string) => void }) {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  // the oldest is not simply the first one on a real shelf
  const items = boxes.length ? [...boxes].reverse().map((b) => ({ name: boxRef(b.id), url: boxUrl(origin, b.id) })) : [{ name: shelf, url: shelfUrl(origin, shelf) }];
  return (
    <div className="mb-5">
      <p className="mb-2 text-center text-xs font-medium text-amber-800">Practice: tap a label to scan it</p>
      <div className="flex justify-center gap-3">
        {items.map((x) => (
          <button key={x.name} type="button" onClick={() => onScan(x.url)} className="rounded-lg border border-amber-700/40 bg-amber-100 p-2 text-xs font-bold text-amber-900 transition-transform hover:-translate-y-0.5 active:scale-95">
            <QrCode text={x.url} className="mb-1 size-20 rounded" />
            {x.name}
          </button>
        ))}
      </div>
      <div className="mt-1 h-2 rounded-sm bg-foreground/25" />
    </div>
  );
}
