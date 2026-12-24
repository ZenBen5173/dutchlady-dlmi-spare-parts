import { useEffect } from "react";
import { useLastSeen } from "@/lib/lastSeen";
import { supabaseBrowser } from "@/lib/supabase/client";

/** In how many days each part runs out, by part id. Only parts used often enough to tell are in it. */
export function useDaysLeft() {
  const [days, setDays] = useLastSeen<Map<number, number>>("store-days", new Map());
  useEffect(() => {
    let alive = true;
    (async () => {
      const next = new Map<number, number>();
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabaseBrowser()
          .from("part_risk")
          .select("part_id, days_of_cover")
          .not("days_of_cover", "is", null)
          .order("part_id")
          .range(from, from + 999);
        if (error) return; // the page works without it
        for (const r of data ?? []) next.set(r.part_id, r.days_of_cover);
        if (!data || data.length < 1000) break;
      }
      if (alive) setDays(next);
    })();
    return () => {
      alive = false;
    };
  }, [setDays]);
  return days;
}
