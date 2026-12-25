"use client";
import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errMsg } from "@/lib/utils";
import type { Procedure } from "./sop";

// kept while the app is open, so coming back shows them at once while they are read again
let last: Procedure[] | null = null;

export function useSops() {
  const [rows, setRows] = useState<Procedure[] | null>(last);
  const load = useCallback(async () => {
    const { data } = await supabaseBrowser().from("procedures").select("*").order("doc_no");
    if (data) last = data as Procedure[];
    setRows(last ?? []);
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const change = async (id: number, c: Partial<Procedure>) => {
    const { error } = await supabaseBrowser().from("procedures").update(c).eq("id", id);
    if (error) throw new Error(errMsg(error));
    await load();
  };
  return { rows, change };
}
