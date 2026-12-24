"use client";
import { useMemo, useState } from "react";
import { MapPin } from "lucide-react";
import type { Looks } from "./scene";
import { StoreView } from "./StoreView";
import { shelvesOf } from "@/lib/boxes";
import { buildRoom, readSpot, spotsOf } from "@/lib/storeRoom";
import { cn } from "@/lib/utils";

/** Fetches the 3D code while the person is still looking for the part, so the flight starts at once. */
export const loadShelfMap = () => void import("./scene").catch(() => {});

/** Where to walk: the shelf code in large letters, and the room flying to that bin. The code stays without 3D. */
export function ShelfMap({ bin }: { bin: string | null }) {
  const shelves = shelvesOf(bin);
  const spots = useMemo(() => spotsOf(bin), [bin]);
  const [first, setFirst] = useState(spots[0]);
  const room = useMemo(() => buildRoom(spots), [spots]);
  const looks = useMemo<Looks>(() => new Map(room.spots.map((s) => [s.code, { status: "ok", share: 0 }])), [room]);
  const chosen = useMemo(() => [first, ...spots.filter((s) => s !== first)].filter(Boolean), [first, spots]);
  return (
    <div className="mb-5 overflow-hidden rounded-2xl bg-[#0a5cab] text-center text-white dark:bg-[#0a2745]">
      <div className="px-5 pt-4 pb-3">
        <p className="flex items-center justify-center gap-1.5 text-sm font-medium text-white/85">
          <MapPin className="size-4" /> Go to shelf
        </p>
        <p className={cn("mt-0.5 flex flex-wrap items-center justify-center gap-x-3 font-bold tracking-tight tabular-nums", shelves.length > 1 || !bin ? "text-3xl" : "text-5xl")}>
          {!shelves.length && "No shelf recorded"}
          {shelves.map((s, i) => {
            const code = readSpot(s)?.code;
            return (
              <span key={s} className="contents">
                {i > 0 && <span className="text-base font-medium text-white/85">or</span>}
                {/* a part on two shelves: tap one to see where it is */}
                {code && spots.length > 1 ? (
                  <button type="button" aria-pressed={code === first} onClick={() => setFirst(code)} className={cn("min-h-11 rounded-lg px-2 underline-offset-4 transition-colors hover:bg-white/15", code === first && "underline")}>
                    {s}
                  </button>
                ) : (
                  s
                )}
              </span>
            );
          })}
        </p>
      </div>
      {spots.length > 0 && <StoreView bare room={room} looks={looks} chosen={chosen} className="h-[34svh] min-h-60" />}
    </div>
  );
}
