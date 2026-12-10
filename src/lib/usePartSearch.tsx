"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useApp } from "@/components/AppProvider";
import { FilterPane, type Chip, type Facet, type Hit, type Rule } from "@/components/ui/search-bar";
import { signImageUrls } from "@/lib/images";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Part, StockStatus } from "@/lib/types";
import { STATUS_STYLE } from "@/lib/utils";

// The whole active list is ~1,600 parts, so it is loaded at once and the table pages, sorts and filters it in the browser.
const MAX = 5000;
const CHUNK = 1000;

const wordsOf = (text: string) => text.trim().toLowerCase().split(/\s+/).filter(Boolean);
/** The same match as the database's search_text column, for instant suggestions. */
const hasWords = (p: Part, words: string[]) => {
  const text = `${p.code} ${p.alt_codes} ${p.description ?? ""} ${p.bin ?? ""}`.toLowerCase();
  return words.every((w) => text.includes(w));
};

/**
 * The active parts, searched and filtered by words, machine, station, stock and bin, kept live as stock changes.
 * `search` goes straight into <SearchBox>. `id` separates each page's last searches and live channel.
 */
export function usePartSearch(id: string) {
  const { machines, stations, machineName, stationName } = useApp();
  const recentKey = `dlmi-${id}-recent`;
  const [q, setQ] = useState("");
  const [machineId, setMachineId] = useState<number | "">("");
  const [stationId, setStationId] = useState<number | "">("");
  const [status, setStatus] = useState<StockStatus | "">("");
  // read ?bin= (shelf QR labels) the same way on the server and in the browser, so hydration matches
  const [bin, setBin] = useState(useSearchParams().get("bin") ?? "");
  const [parts, setParts] = useState<Part[]>([]);
  // the full, unfiltered list once it has loaded: what the search box suggests from
  const [all, setAll] = useState<Part[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [photos, setPhotos] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const reqId = useRef(0);

  const load = useCallback(async () => {
    const req = ++reqId.current;
    setLoading(true);
    const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const page = (from: number) => {
      let query = supabaseBrowser()
        .from("parts")
        .select("*")
        .eq("active", true)
        .order("qty_on_hand", { ascending: true })
        .order("id")
        .range(from, from + CHUNK - 1);
      for (const t of terms) query = query.ilike("search_text", `%${t.replace(/[%_]/g, "")}%`);
      if (machineId !== "") query = query.eq("machine_id", machineId);
      if (stationId !== "") query = query.eq("station_id", stationId);
      if (status) query = query.eq("stock_status", status);
      if (bin.trim()) query = query.ilike("bin", `${bin.trim().replace(/[%_]/g, "")}%`);
      return query;
    };
    // the API returns at most 1,000 rows per request: ask for the first two chunks together (the full list is
    // ~1,600), then keep going only if both came back full
    const list: Part[] = [];
    for (let from = 0; from < MAX; from += CHUNK * 2) {
      const res = await Promise.all([page(from), page(from + CHUNK)]);
      if (req !== reqId.current) return;
      res.forEach(({ data }) => list.push(...((data ?? []) as Part[])));
      if (res.some(({ data }) => !data || data.length < CHUNK)) break;
    }
    setParts(list);
    if (!terms.length && machineId === "" && stationId === "" && !status && !bin.trim()) setAll(list);
    setLoading(false);
    // photos are in a private bucket: sign them in one batch so the cards get plain URLs
    const urls = await signImageUrls(list.map((p) => p.image_path ?? ""));
    setPhotos((prev) => new Map([...prev, ...urls]));
  }, [q, machineId, stationId, status, bin]);

  // first load straight away; later filter changes wait for typing to pause
  const first = useRef(true);
  useEffect(() => {
    const t = setTimeout(load, first.current ? 0 : 250);
    first.current = false;
    return () => clearTimeout(t);
  }, [load]);

  // live stock: patch rows when any part changes
  useEffect(() => {
    const sb = supabaseBrowser();
    const ch = sb
      .channel(`${id}-live`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "parts" }, (payload) => {
        const np = payload.new as Part;
        const patch = (prev: Part[]) => prev.map((p) => (p.id === np.id ? { ...p, ...np } : p));
        setParts(patch);
        setAll(patch);
      })
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [id]);

  const stationOptions = useMemo(() => stations.filter((s) => machineId === "" || s.machine_id === machineId), [stations, machineId]);

  // last searches, kept on this device; read after mount because the server has no storage
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(recentKey) ?? "[]");
      if (Array.isArray(saved)) setRecent(saved.filter((x) => typeof x === "string"));
    } catch {
      // storage unavailable or corrupt: start empty
    }
  }, [recentKey]);
  const remember = (text: string) => {
    if (!text) return;
    const next = [text, ...recent.filter((x) => x.toLowerCase() !== text.toLowerCase())].slice(0, 8);
    setRecent(next);
    try {
      localStorage.setItem(recentKey, JSON.stringify(next));
    } catch {
      // private mode or full: they last until the page closes
    }
  };

  const pool = all.length ? all : parts;
  const pickMachine = (id: number | "") => {
    setMachineId(id);
    setStationId("");
  };
  const suggest = (text: string): Hit[] => {
    const words = wordsOf(text);
    if (!words.length) return [];
    const out: Hit[] = [];
    for (const p of pool) {
      if (machineId !== "" && p.machine_id !== machineId) continue;
      if (stationId !== "" && p.station_id !== stationId) continue;
      if (status && p.stock_status !== status) continue;
      if (bin && !p.bin?.toLowerCase().startsWith(bin.toLowerCase())) continue;
      if (!hasWords(p, words)) continue;
      out.push({
        id: String(p.id),
        code: p.code,
        desc: p.description ?? "(no description)",
        stock: p.qty_unknown ? "Qty unknown" : p.qty_on_hand === 0 ? "Out of stock" : `${p.qty_on_hand} ${p.unit}`,
        photo: p.image_path ? photos.get(p.image_path) : undefined,
      });
      if (out.length === 6) break;
    }
    return out;
  };
  // a word that names a machine, station, stock level or bin is offered as a filter; the other words stay typed
  const facets = (text: string): Facet[] => {
    const words = text.trim().split(/\s+/).filter(Boolean);
    const out: Facet[] = [];
    for (const w of words) {
      if (w.length < 2) continue;
      const lw = w.toLowerCase();
      const rest = words.filter((x) => x !== w).join(" ");
      const starts = (name: string) => name.toLowerCase().split(/\s+/).some((x) => x.startsWith(lw));
      for (const m of machines.filter((m) => m.id !== machineId && starts(m.name)).slice(0, 2))
        out.push({ id: `m${m.id}`, label: "Machine", value: m.name, rest, pick: () => pickMachine(m.id) });
      for (const x of stationOptions.filter((x) => x.id !== stationId && starts(x.name)).slice(0, 2))
        out.push({ id: `s${x.id}`, label: "Station", value: x.name, rest, pick: () => setStationId(x.id) });
      if (lw.length > 2)
        for (const k of Object.keys(STATUS_STYLE) as StockStatus[])
          if (k !== status && starts(STATUS_STYLE[k].label)) out.push({ id: `k${k}`, label: "Stock", value: STATUS_STYLE[k].label, rest, pick: () => setStatus(k) });
      if (/^[a-z]+\d/.test(lw) && lw !== bin.toLowerCase() && pool.some((p) => p.bin?.toLowerCase().startsWith(lw)))
        out.push({ id: `b${lw}`, label: "Bin", value: w.toUpperCase(), rest, pick: () => setBin(w.toUpperCase()) });
    }
    return out.filter((f, i) => out.findIndex((x) => x.id === f.id) === i).slice(0, 4);
  };

  const chips: Chip[] = [
    ...(machineId !== "" ? [{ key: "machine", label: machineName(machineId), off: () => pickMachine("") }] : []),
    ...(stationId !== "" ? [{ key: "station", label: stationName(stationId), off: () => setStationId("") }] : []),
    ...(status ? [{ key: "status", label: STATUS_STYLE[status].label, off: () => setStatus("") }] : []),
    ...(bin ? [{ key: "bin", label: `Bin ${bin}`, off: () => setBin("") }] : []),
  ];
  // shelves (A1) and their bins (A1-3), in shelf order
  const binOptions = useMemo(() => {
    const bins = new Set<string>();
    for (const p of pool) {
      const b = p.bin?.trim();
      if (!b) continue;
      bins.add(b);
      if (b.includes("-")) bins.add(b.split("-")[0]);
    }
    const order = new Intl.Collator("en", { numeric: true });
    return [...bins].sort(order.compare).map((b): [string, string] => [b, b]);
  }, [pool]);
  const rules: Rule[] = [
    { key: "machine", label: "Machine", options: machines.map((m) => [String(m.id), m.name]), value: String(machineId), neutral: "", set: (v) => pickMachine(v ? Number(v) : "") },
    { key: "station", label: "Station", options: stationOptions.map((x) => [String(x.id), x.name]), value: String(stationId), neutral: "", set: (v) => setStationId(v ? Number(v) : "") },
    { key: "status", label: "Stock", options: (Object.keys(STATUS_STYLE) as StockStatus[]).map((k) => [k, STATUS_STYLE[k].label]), value: status, neutral: "", set: (v) => setStatus(v as StockStatus | "") },
    { key: "bin", label: "Bin", options: binOptions, value: bin, neutral: "", set: setBin },
  ];
  const clearRules = () => {
    pickMachine("");
    setStatus("");
    setBin("");
  };
  const known = useMemo(() => new Map([...all, ...parts].map((p) => [String(p.id), p])), [all, parts]);
  const partOf = useCallback((key: string) => known.get(key), [known]);

  return {
    parts,
    loading,
    photos,
    /** Any part loaded so far, also one the filters now hide. */
    partOf,
    bin,
    reload: load,
    search: {
      q,
      recent,
      loading: loading && parts.length > 0,
      suggest,
      facets,
      chips,
      onQ: setQ,
      onSearch: remember,
      label: "Search parts",
      placeholder: "Search a part, code, machine or bin",
      advanced: { open: false, on: chips.length > 0, toggle: () => {}, panel: () => <FilterPane rules={rules} onClear={clearRules} err="" /> },
    },
  };
}
