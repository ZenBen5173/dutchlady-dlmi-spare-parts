"use client";
import { useEffect, useSyncExternalStore } from "react";
import { isDemo } from "@/lib/demo/flag";
import { supabaseBrowser } from "@/lib/supabase/client";
import { emptyModel, learn, learnAll, MODEL_VERSION, type ModelMovement, type ModelState } from "@/lib/stockModel";

/**
 * One copy of the self-learning model for the whole app, shared by the Parts table, the part page and the
 * Model page. It is kept in this browser and only ever moves forward:
 *   - on first use it learns every movement once (a full replay),
 *   - after that it fetches only movements newer than the last one it learned,
 *   - and while the app is open it learns each new movement the moment it is logged (live).
 * If history was changed underneath it (demo data cleared or reloaded), it replays from the start.
 */

export type ModelStatus = "starting" | "idle" | "learning" | "replaying";

export interface ModelSnapshot {
  model: ModelState;
  status: ModelStatus;
  /** Replay progress, 0 to 1. */
  progress: number;
  /** The movement being learned right now, for the Model page. */
  current: ModelMovement | null;
  /** Bumps every time the model changes, so pages can recompute predictions. */
  tick: number;
  /** Total movements in the database at the last check. */
  dbCount: number;
  /** How the last start-up went: "cache" (nothing new), "incremental" or "replay". */
  lastSync: "cache" | "incremental" | "replay" | null;
  /** Number of parts in the catalogue, used for the store-wide prior. */
  nParts: number;
  error: string | null;
}

const COLS = "id, part_id, type, qty, balance_after, reason, created_at";
const KEY = "dlmi-stock-model";

let snap: ModelSnapshot = {
  model: emptyModel(),
  status: "starting",
  progress: 0,
  current: null,
  tick: 0,
  dbCount: 0,
  lastSync: null,
  nParts: 1500,
  error: null,
};
const listeners = new Set<() => void>();
let started = false;
let learnTimer: ReturnType<typeof setTimeout> | null = null;

function set(patch: Partial<ModelSnapshot>) {
  snap = { ...snap, ...patch, tick: snap.tick + 1 };
  listeners.forEach((l) => l());
}

function save(m: ModelState) {
  // what it learns from sample data must never reach the real model
  if (isDemo()) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(m));
  } catch {
    /* storage full or blocked: the model still works, it just replays next time */
  }
}

function loadSaved(): ModelState | null {
  if (isDemo()) return null;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const m = JSON.parse(raw) as ModelState;
    return m.version === MODEL_VERSION ? m : null;
  } catch {
    return null;
  }
}

async function fetchMovements(afterId = 0): Promise<ModelMovement[]> {
  const sb = supabaseBrowser();
  const out: ModelMovement[] = [];
  for (let from = 0; from < 200000; from += 1000) {
    const { data, error } = await sb.from("stock_movements").select(COLS).gt("id", afterId).order("id").range(from, from + 999);
    if (error) throw error;
    out.push(...((data ?? []) as ModelMovement[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Learn everything again from the first movement, showing progress (used on first run and by the Replay button). */
export async function replayTraining(opts: { animate?: boolean } = {}) {
  set({ status: "replaying", progress: 0, current: null, error: null });
  try {
    const rows = await fetchMovements();
    rows.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id);
    const m = emptyModel();
    const batch = opts.animate ? Math.max(1, Math.ceil(rows.length / 120)) : rows.length || 1;
    for (let i = 0; i < rows.length; i += batch) {
      for (const r of rows.slice(i, i + batch)) learn(m, r, { nParts: snap.nParts });
      if (opts.animate) {
        set({ model: m, progress: Math.min(1, (i + batch) / rows.length), current: rows[Math.min(rows.length - 1, i + batch - 1)] });
        await pause(16);
      }
    }
    m.trainedAt = new Date().toISOString();
    save(m);
    set({ model: m, status: "idle", progress: 1, current: null, dbCount: rows.length, lastSync: "replay" });
  } catch (e) {
    set({ status: "idle", error: e instanceof Error ? e.message : "Could not load movements" });
  }
}

async function start() {
  const sb = supabaseBrowser();
  try {
    const [{ count: nParts }, { count }] = await Promise.all([
      sb.from("parts").select("id", { count: "exact", head: true }).eq("active", true),
      sb.from("stock_movements").select("id", { count: "exact", head: true }),
    ]);
    snap.nParts = nParts || 1500;
    const saved = loadSaved();
    if (saved) {
      const fresh = await fetchMovements(saved.lastId);
      // if the saved model plus the new rows does not add up to what the database holds, history was edited
      if (saved.learned + fresh.length === (count ?? 0)) {
        if (fresh.length) {
          learnAll(saved, fresh, { nParts: snap.nParts });
          save(saved);
        }
        set({ model: saved, status: "idle", dbCount: count ?? 0, lastSync: fresh.length ? "incremental" : "cache" });
      } else {
        await replayTraining();
      }
    } else {
      await replayTraining();
    }
  } catch (e) {
    set({ status: "idle", error: e instanceof Error ? e.message : "Could not load movements" });
  }

  // live: learn each new movement as it is logged
  sb.channel("stock-model")
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "stock_movements" }, (payload) => {
      const r = payload.new as ModelMovement;
      if (snap.status === "replaying" || r.id <= snap.model.lastId) return;
      const m = learn(snap.model, r, { nParts: snap.nParts });
      m.trainedAt = new Date().toISOString();
      save(m);
      set({ model: m, status: "learning", current: r, dbCount: snap.dbCount + 1, lastSync: "incremental" });
      if (learnTimer) clearTimeout(learnTimer);
      learnTimer = setTimeout(() => set({ status: "idle", current: null }), 2400);
    })
    .subscribe();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** The shared model. The first component that asks for it starts it. */
export function useStockModel(): ModelSnapshot {
  useEffect(() => {
    if (!started) {
      started = true;
      start();
    }
  }, []);
  return useSyncExternalStore(
    subscribe,
    () => snap,
    () => snap,
  );
}
