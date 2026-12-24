import { useEffect, useState } from "react";
import { useLastSeen } from "@/lib/lastSeen";
import type { Pace } from "@/lib/storeRoom";
import { supabaseBrowser } from "@/lib/supabase/client";

/** How fast each part is used, by part id. Only parts taken often enough to have a run-out date are in it. */
export function usePace() {
  const [pace, setPace] = useLastSeen<Map<number, Pace>>("store-pace", new Map());
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    (async () => {
      const next = new Map<number, Pace>();
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabaseBrowser()
          .from("part_risk")
          .select("part_id, daily_rate, days_of_cover")
          .not("days_of_cover", "is", null)
          .order("part_id")
          .range(from, from + 999);
        if (error) return alive && setFailed(true);
        for (const r of data ?? []) next.set(r.part_id, { daily_rate: Number(r.daily_rate), days_of_cover: r.days_of_cover });
        if (!data || data.length < 1000) break;
      }
      if (alive) setPace(next);
    })();
    return () => {
      alive = false;
    };
  }, [setPace]);
  return { pace, failed };
}
