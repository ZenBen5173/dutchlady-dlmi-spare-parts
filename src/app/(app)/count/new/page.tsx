"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Check, Factory, HelpCircle, Loader2, Lock, Search, Warehouse, X } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { CountGate } from "../gate";
import { Modal, PageHeader, PartImage } from "@/components/ui";
import { byShelf, shelfOf } from "@/lib/counts";
import { tween } from "@/lib/motion";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Part } from "@/lib/types";
import { cn, errMsg } from "@/lib/utils";

type Lite = Pick<Part, "id" | "code" | "description" | "bin" | "machine_id" | "qty_unknown" | "image_path" | "unit">;
type Mode = "shelves" | "machines" | "search";

export default function NewCountPage() {
  return (
    <CountGate>
      <NewCount />
    </CountGate>
  );
}

/** How much of a group is picked: none, some or all of the parts that are free to count. */
function state(ids: number[], picked: Set<number>, locked: Set<number>) {
  const free = ids.filter((id) => !locked.has(id));
  if (!free.length) return "locked" as const;
  const n = free.filter((id) => picked.has(id)).length;
  return n === 0 ? ("none" as const) : n === free.length ? ("all" as const) : ("some" as const);
}

function NewCount() {
  const router = useRouter();
  const { machines, machineName } = useApp();
  const [parts, setParts] = useState<Lite[] | null>(null);
  const [locked, setLocked] = useState<Set<number>>(new Set());
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [mode, setMode] = useState<Mode>("shelves");
  const [q, setQ] = useState("");
  const [review, setReview] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const sb = supabaseBrowser();
      const cols = "id, code, description, bin, machine_id, qty_unknown, image_path, unit";
      const page = (from: number) => sb.from("parts").select(cols).eq("active", true).order("id").range(from, from + 999);
      const [a, b, l] = await Promise.all([
        page(0),
        page(1000),
        sb.from("stock_count_lines").select("part_id, count:stock_counts!inner(status)").eq("count.status", "open"),
      ]);
      const list = [...(a.data ?? []), ...(b.data ?? [])] as Lite[];
      // past 2,000 parts, keep paging
      for (let from = 2000; list.length === from; from += 1000) {
        const { data } = await page(from);
        list.push(...((data ?? []) as Lite[]));
      }
      setParts(list.sort(byShelf));
      setLocked(new Set((l.data ?? []).map((r) => r.part_id as number)));
    })();
  }, []);

  const toggle = (ids: number[]) =>
    setPicked((prev) => {
      const free = ids.filter((id) => !locked.has(id));
      const next = new Set(prev);
      const all = free.every((id) => next.has(id));
      free.forEach((id) => (all ? next.delete(id) : next.add(id)));
      return next;
    });

  // racks → shelves → bins, in walking order
  const racks = useMemo(() => {
    const out = new Map<string, Map<string, Map<string, Lite[]>>>();
    for (const p of parts ?? []) {
      const { rack, shelf } = shelfOf(p.bin);
      const bin = p.bin?.trim() || "No bin";
      if (!out.has(rack)) out.set(rack, new Map());
      const shelves = out.get(rack)!;
      if (!shelves.has(shelf)) shelves.set(shelf, new Map());
      const bins = shelves.get(shelf)!;
      if (!bins.has(bin)) bins.set(bin, []);
      bins.get(bin)!.push(p);
    }
    return [...out];
  }, [parts]);

  const byMachine = useMemo(() => {
    const m = new Map<number | null, Lite[]>();
    for (const p of parts ?? []) {
      if (!m.has(p.machine_id)) m.set(p.machine_id, []);
      m.get(p.machine_id)!.push(p);
    }
    return [...m].sort((a, b) => (a[0] === null ? 1 : b[0] === null ? -1 : machineName(a[0]).localeCompare(machineName(b[0]))));
  }, [parts, machineName]);

  const unknown = useMemo(() => (parts ?? []).filter((p) => p.qty_unknown).map((p) => p.id), [parts]);

  const hits = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return (parts ?? [])
      .filter((p) => {
        const t = `${p.code} ${p.description ?? ""} ${p.bin ?? ""}`.toLowerCase();
        return words.every((w) => t.includes(w));
      })
      .slice(0, 60);
  }, [parts, q]);

  const chosen = useMemo(() => (parts ?? []).filter((p) => picked.has(p.id)), [parts, picked]);
  const chosenBins = useMemo(() => [...new Set(chosen.map((p) => p.bin?.trim() || "No bin"))], [chosen]);
  const suggested = useMemo(() => {
    if (!chosen.length) return "";
    const day = new Date().toLocaleDateString("en-MY", { day: "numeric", month: "short" });
    const shelves = [...new Set(chosen.map((p) => shelfOf(p.bin).shelf))];
    const where = shelves.length <= 3 ? `Shelf ${shelves.join(", ")}` : `${chosenBins.length} bins`;
    return `${where} · ${day}`;
  }, [chosen, chosenBins]);

  async function start() {
    setBusy(true);
    setError(null);
    const { data, error } = await supabaseBrowser().rpc("start_stock_count", { p_name: name.trim() || suggested, p_part_ids: [...picked] });
    if (error) {
      setError(errMsg(error));
      setBusy(false);
      return;
    }
    router.replace(`/count/${data}`);
  }

  const tone = (s: ReturnType<typeof state>) =>
    s === "all"
      ? "bg-primary text-primary-foreground border-primary"
      : s === "some"
        ? "bg-primary/15 text-foreground border-primary/50"
        : s === "locked"
          ? "cursor-not-allowed border-dashed border-amber-400 bg-amber-50 text-amber-700 dark:bg-amber-500/10"
          : "bg-card border-border hover:border-primary/60";

  return (
    <div className="mx-auto max-w-5xl pb-28">
      <Link href="/count" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Stock count
      </Link>
      <PageHeader title="New count" />
      <p className="-mt-2 mb-5 max-w-2xl text-sm text-muted-foreground">
        Pick what you will count. Tap a bin, a whole shelf or a rack. Once the count starts, nobody can take, return or receive these parts until you sign
        it off or cancel it.
      </p>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-border bg-card p-0.5 shadow-xs">
          {(
            [
              ["shelves", "Shelves", Warehouse],
              ["machines", "Machines", Factory],
              ["search", "Search", Search],
            ] as const
          ).map(([m, label, Icon]) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="size-4" /> {label}
            </button>
          ))}
        </div>
        {unknown.length > 0 && (
          <button
            onClick={() => toggle(unknown)}
            className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors", tone(state(unknown, picked, locked)))}
          >
            <HelpCircle className="size-4" /> Qty unknown · {unknown.length}
          </button>
        )}
        <span className="ml-auto flex items-center gap-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <span className="size-3 rounded bg-primary" /> picked
          </span>
          <span className="inline-flex items-center gap-1">
            <Lock className="size-3 text-amber-600" /> in another count
          </span>
        </span>
      </div>

      {parts === null ? (
        <div className="grid gap-3 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-40 animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      ) : mode === "shelves" ? (
        <div className="grid gap-3 md:grid-cols-2">
          {racks.map(([rack, shelves]) => {
            const rackIds = [...shelves.values()].flatMap((b) => [...b.values()].flat().map((p) => p.id));
            const rs = state(rackIds, picked, locked);
            return (
              <div key={rack} className="card overflow-hidden">
                <div className="flex items-center justify-between border-b border-border bg-muted/50 px-4 py-2.5">
                  <span className="flex items-center gap-2 font-semibold">
                    <Warehouse className="size-4 text-muted-foreground" /> {rack.length <= 2 ? `Rack ${rack}` : rack}
                  </span>
                  <button onClick={() => toggle(rackIds)} disabled={rs === "locked"} className={cn("rounded-md border px-2.5 py-1 text-xs font-medium transition-colors", tone(rs))}>
                    {rs === "all" ? "All picked" : `Whole rack · ${rackIds.length}`}
                  </button>
                </div>
                <div className="divide-y divide-border">
                  {[...shelves].map(([shelf, bins]) => {
                    const ids = [...bins.values()].flat().map((p) => p.id);
                    const ss = state(ids, picked, locked);
                    return (
                      <div key={shelf} className="flex items-start gap-3 px-4 py-2.5">
                        <button
                          onClick={() => toggle(ids)}
                          disabled={ss === "locked"}
                          className={cn("w-16 shrink-0 rounded-md border px-2 py-1 text-left text-xs font-semibold tabular-nums transition-colors", tone(ss))}
                          title={`Pick all ${ids.length} parts on ${shelf}`}
                        >
                          {shelf}
                          <span className="block text-[10px] font-normal opacity-75">{ids.length} parts</span>
                        </button>
                        <div className="flex flex-wrap gap-1">
                          {[...bins].map(([bin, ps]) => {
                            const bs = state(
                              ps.map((p) => p.id),
                              picked,
                              locked,
                            );
                            const slot = bin.startsWith(shelf) ? bin.slice(shelf.length).replace(/^-/, "") || bin : bin;
                            return (
                              <button
                                key={bin}
                                onClick={() => toggle(ps.map((p) => p.id))}
                                disabled={bs === "locked"}
                                title={`${bin} · ${ps.length} part${ps.length === 1 ? "" : "s"}`}
                                className={cn("relative h-9 min-w-9 rounded-md border px-1.5 text-xs font-medium tabular-nums transition-colors", tone(bs))}
                              >
                                {bs === "locked" ? <Lock className="mx-auto size-3.5" /> : slot}
                                <span className="absolute -right-1 -top-1 rounded-full bg-foreground/80 px-1 text-[9px] leading-3.5 text-background">{ps.length}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : mode === "machines" ? (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {byMachine.map(([mid, ps]) => {
            const ids = ps.map((p) => p.id);
            const s = state(ids, picked, locked);
            const name = mid === null ? "Machine unknown" : (machines.find((m) => m.id === mid)?.name ?? machineName(mid));
            return (
              <button
                key={mid ?? "none"}
                onClick={() => toggle(ids)}
                disabled={s === "locked"}
                className={cn("flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors", tone(s))}
              >
                <Factory className="size-5 shrink-0 opacity-70" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{name}</span>
                  <span className="text-xs opacity-75">{ids.length} parts</span>
                </span>
                {s === "all" && <Check className="size-5" />}
              </button>
            );
          })}
        </div>
      ) : (
        <div>
          <div className="relative mb-3 max-w-xl">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input autoFocus className="input pl-9" placeholder="Code, name or bin" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {q && !hits.length && <p className="text-sm text-muted-foreground">No parts match.</p>}
          <ul className="grid gap-2 sm:grid-cols-2">
            {hits.map((p) => {
              const isLocked = locked.has(p.id);
              const on = picked.has(p.id);
              return (
                <li key={p.id}>
                  <button
                    onClick={() => toggle([p.id])}
                    disabled={isLocked}
                    className={cn("flex w-full items-center gap-3 rounded-xl border p-2 text-left transition-colors", tone(isLocked ? "locked" : on ? "all" : "none"))}
                  >
                    <PartImage path={p.image_path} className="size-10 rounded-lg" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{p.description ?? p.code}</span>
                      <span className="text-xs opacity-75">
                        {p.code} · {p.bin ?? "no bin"}
                      </span>
                    </span>
                    {isLocked ? <Lock className="size-4" /> : on && <Check className="size-5" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <AnimatePresence>
        {picked.size > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={tween("base")}
            className="fixed inset-x-3 bottom-20 z-30 mx-auto flex max-w-3xl items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-card-lg md:bottom-5"
          >
            <span className="text-sm tabular-nums">
              <b>{picked.size}</b> part{picked.size === 1 ? "" : "s"} from <b>{chosenBins.length}</b> bin{chosenBins.length === 1 ? "" : "s"}
            </span>
            <span className="flex gap-2">
              <button className="btn-secondary" onClick={() => setPicked(new Set())}>
                Clear
              </button>
              <button
                className="btn-primary whitespace-nowrap"
                onClick={() => {
                  setName("");
                  setError(null);
                  setReview(true);
                }}
              >
                Next
              </button>
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      <Modal open={review} onClose={() => !busy && setReview(false)} title="Start this count?" wide>
        <label className="label" htmlFor="count-name">
          Name
        </label>
        <input id="count-name" className="input mb-4" placeholder={suggested} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        <ul className="max-h-[45dvh] divide-y divide-border overflow-y-auto rounded-lg border border-border text-sm">
          {chosen.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-3 py-1.5">
              <span className="w-14 shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">{p.bin ?? "—"}</span>
              <span className="min-w-0 flex-1 truncate">{p.description ?? p.code}</span>
              <button className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => toggle([p.id])} aria-label={`Remove ${p.code}`}>
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-3 flex items-start gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
          <Lock className="mt-0.5 size-4 shrink-0" />
          These {picked.size} parts are locked from now until you sign the count off. Takes, returns and receipts on them will be refused.
        </p>
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-secondary" onClick={() => setReview(false)} disabled={busy}>
            Back
          </button>
          <button className="btn-primary" onClick={start} disabled={busy || picked.size === 0}>
            {busy && <Loader2 className="size-4 animate-spin" />} Start count
          </button>
        </div>
      </Modal>
    </div>
  );
}
