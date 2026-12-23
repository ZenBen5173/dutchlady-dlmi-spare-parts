"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { notSetUp } from "@/lib/orders";
import { priceEntries, type PartOrderLine, type PartPrice } from "@/lib/prices";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Movement, Part, PartRisk, RestockTask } from "@/lib/types";

export interface Code {
  id: number;
  code: string;
  code_type: string;
}

export interface PartDocument {
  id: number;
  title: string;
  kind: "manual" | "drawing" | "photo" | "certificate" | "other";
  file_path: string | null;
  url: string | null;
  page: string | null;
  created_at: string;
}

/** True when a table from migration 0017 is not in the database yet. */
const noTable = (e: { code?: string; message?: string } | null) => !!e && ["PGRST205", "42P01"].includes(e.code ?? "");

/** Everything the part page shows. Each piece appears as soon as its own query is back. */
export function usePartData(partId: number) {
  const [part, setPart] = useState<Part | null | undefined>(undefined);
  const [codes, setCodes] = useState<Code[]>([]);
  const [moves, setMoves] = useState<Movement[] | null>(null);
  const [risk, setRisk] = useState<PartRisk | null>(null);
  const [task, setTask] = useState<RestockTask | null>(null);
  const [orders, setOrders] = useState<PartOrderLine[] | null>(null);
  const [prices, setPrices] = useState<PartPrice[] | null>(null);
  const [documents, setDocuments] = useState<PartDocument[] | null>(null);
  const [missing, setMissing] = useState({ orders: false, prices: false, documents: false });
  const [failed, setFailed] = useState<string | null>(null);

  const load = useCallback(() => {
    const sb = supabaseBrowser();
    setFailed(null);
    const check = (key: keyof typeof missing | null, gone: boolean, error: { message: string } | null) => {
      if (key) setMissing((m) => (m[key] === gone ? m : { ...m, [key]: gone }));
      if (error && !gone) setFailed(error.message);
    };
    sb.from("parts").select("*").eq("id", partId).maybeSingle().then(({ data, error }) => {
      check(null, false, error);
      if (!error) setPart(data);
    });
    sb.from("part_codes").select("id, code, code_type").eq("part_id", partId).order("code_type").then(({ data }) => setCodes(data ?? []));
    sb.from("stock_movements").select("*").eq("part_id", partId).order("created_at", { ascending: false }).limit(1000).then(({ data, error }) => {
      check(null, false, error);
      setMoves(data ?? []);
    });
    sb.from("part_risk").select("*").eq("part_id", partId).maybeSingle().then(({ data }) => setRisk(data));
    sb.from("restock_tasks").select("*").eq("part_id", partId).in("status", ["alerted", "registered_in_sap", "ordered"]).maybeSingle().then(({ data }) => setTask(data));
    sb
      .from("purchase_order_lines")
      .select("id, order_id, qty, received_qty, purchase_orders(*, purchase_order_lines(id))")
      .eq("part_id", partId)
      .order("order_id", { ascending: false })
      .then(({ data, error }) => {
        check("orders", notSetUp(error), error);
        setOrders((data as unknown as PartOrderLine[]) ?? []);
      });
    sb.from("part_prices").select("*").eq("part_id", partId).order("priced_on", { ascending: false }).then(({ data, error }) => {
      check("prices", noTable(error), error);
      setPrices((data as PartPrice[]) ?? []);
    });
    sb.from("part_documents").select("*").eq("part_id", partId).order("created_at", { ascending: false }).then(({ data, error }) => {
      check("documents", noTable(error), error);
      setDocuments((data as PartDocument[]) ?? []);
    });
  }, [partId]);

  useEffect(() => {
    load();
    const sb = supabaseBrowser();
    const ch = sb
      .channel(`part-${partId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "parts", filter: `id=eq.${partId}` }, load)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "stock_movements", filter: `part_id=eq.${partId}` }, load)
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [load, partId]);

  const entries = useMemo(() => (prices && orders ? priceEntries(prices, orders) : null), [prices, orders]);
  return { part, codes, moves, risk, task, orders, entries, documents, missing, failed, load };
}

export type PartData = ReturnType<typeof usePartData>;
