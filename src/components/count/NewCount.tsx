"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Check, Factory, HelpCircle, Loader2, Lock, Search, Store, Warehouse, X } from "lucide-react";
import { useCountEnv } from "./CountEnv";
import { Modal, PartImage } from "@/components/ui";
import { HelpPopover } from "@/components/ui/help-popover";
import { shelvesOf } from "@/lib/boxes";
import { shelfOf, type PickPart } from "@/lib/counts";
import { tween } from "@/lib/motion";
import { cn, errMsg } from "@/lib/utils";

type Mode = "shelves" | "machines";
/** Past this many parts, the start dialog sums the count up by rack instead of listing every part. */
const LIST_MAX = 100;

/** How much of a group is picked: none, some or all of the parts that are free to count. */
function state(ids: number[], picked: Set<number>, locked: Set<number>) {
  const free = ids.filter((id) => !locked.has(id));
  if (!free.length) return "locked" as const;
  const n = free.filter((id) => picked.has(id)).length;
  return n === 0 ? ("none" as const) : n === free.length ? ("all" as const) : ("some" as const);
}

const shelfOrder = new Intl.Collator("en", { numeric: true });
const binsOf = (p: PickPart): (string | null)[] => {
  const list = shelvesOf(p.bin);
  return list.length ? list : [null];
};

export function NewCount() {
  const router = useRouter();
  const { base, machines, machineName, store } = useCountEnv();
  const [parts, setParts] = useState<PickPart[] | null>(null);
  const [locked, setLocked] = useState<Set<number>>(new Set());
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [mode, setMode] = useState<Mode>("shelves");
  const [q, setQ] = useState("");
  const [review, setReview] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    store
      .pickable()
      .then((r) => {
        setParts(r.parts);
        setLocked(r.locked);
      })
      .catch((e) => {
        setError(errMsg(e));
        setParts([]);
      });
  }, [store]);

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
    const out = new Map<string, Map<string, Map<string, PickPart[]>>>();
    // a part kept in two bins shows under both, so neither place is forgotten
    const places = (parts ?? []).flatMap((p) => binsOf(p).map((bin) => ({ p, bin })));
    for (const { p, bin: place } of places.sort((x, y) => Number(!x.bin) - Number(!y.bin) || shelfOrder.compare(x.bin ?? "", y.bin ?? ""))) {
      const { rack, shelf } = shelfOf(place);
      const bin = place ?? "No bin";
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
    const m = new Map<number | null, PickPart[]>();
    for (const p of parts ?? []) {
      if (!m.has(p.machine_id)) m.set(p.machine_id, []);
      m.get(p.machine_id)!.push(p);
    }
    return [...m].sort((a, b) => (a[0] === null ? 1 : b[0] === null ? -1 : machineName(a[0]).localeCompare(machineName(b[0]))));
  }, [parts, machineName]);

  const free = useMemo(() => (parts ?? []).filter((p) => !locked.has(p.id)), [parts, locked]);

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
  const chosenBins = useMemo(() => [...new Set(chosen.flatMap((p) => binsOf(p).map((b) => b ?? "No bin")))], [chosen]);
  const suggested = useMemo(() => {
    if (!chosen.length) return "";
    const day = new Date().toLocaleDateString("en-MY", { day: "numeric", month: "short" });
    if (chosen.length === free.length) return `Whole store · ${day}`;
    const shelves = [...new Set(chosen.map((p) => shelfOf(p.bin).shelf))];
    const where = shelves.length <= 3 ? `Shelf ${shelves.join(", ")}` : `${chosenBins.length} bins`;
    return `${where} · ${day}`;
  }, [chosen, chosenBins, free]);

  const chosenRacks = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of chosen) m.set(shelfOf(p.bin).rack, (m.get(shelfOf(p.bin).rack) ?? 0) + 1);
    return [...m];
  }, [chosen]);

  function openReview() {
    setName("");
    setError(null);
    setReview(true);
  }

  async function start() {
    setBusy(true);
    setError(null);
    try {
      router.replace(`${base}/${await store.start(name.trim() || suggested, [...picked])}`);
    } catch (e) {
      setError(errMsg(e));
      setBusy(false);
    }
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
      <Link href={base} className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Stock count
      </Link>
      <h1 className="page-title flex items-center gap-2">
        New count
        <HelpPopover label="How much should I count at once?">
          <p>
            <strong>A few shelves</strong>: quick, and can be done every week. The rest of the store stays open.
          </p>
          <p>
            <strong>Whole store</strong>: every part is locked until the sign-off, so pick a day when no work needs parts.
          </p>
        </HelpPopover>
      </h1>
      <p className="mb-5 mt-0.5 text-sm text-muted-foreground">Pick what you will count. Those parts are locked until the count is signed off.</p>

      <button
        onClick={() => {
          setPicked(new Set(free.map((p) => p.id)));
          openReview();
        }}
        disabled={!free.length}
        className="card group mb-6 flex w-full items-center gap-4 p-4 text-left transition-[border-color,box-shadow] hover:border-primary/60 hover:shadow-card-lg disabled:opacity-60"
      >
        <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground">
          <Store className="size-6" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Count the whole store</span>
          <span className="block text-sm text-muted-foreground">
            {parts === null ? "Loading parts" : `${free.length.toLocaleString()} parts${locked.size ? `. ${locked.size} in another count are left out` : ""}`}
          </span>
        </span>
        <ArrowRight className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
      </button>

      <h2 className="section-title mb-3">Or pick what to count</h2>
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input className="input pl-9" placeholder="Search a part by name, code or bin" aria-label="Search parts" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-border bg-card p-0.5 shadow-xs">
          {(
            [
              ["shelves", "Shelves", Warehouse],
              ["machines", "Machines", Factory],
            ] as const
          ).map(([m, label, Icon]) => (
            <button
              key={m}
              onClick={() => {
                setMode(m);
                setQ("");
              }}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                mode === m && !q ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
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

      {error && !review && <p className="mb-3 text-sm text-red-600">{error}</p>}
      {parts === null ? (
        <div className="grid gap-3 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-40 animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      ) : q.trim() ? (
        <div>
          {!hits.length && <p className="text-sm text-muted-foreground">No parts match.</p>}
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
      ) : mode === "shelves" ? (
        <div className="grid gap-3 md:grid-cols-2">
          {racks.map(([rack, shelves]) => {
            const rackIds = [...new Set([...shelves.values()].flatMap((b) => [...b.values()].flat().map((p) => p.id)))];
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
                    const ids = [...new Set([...bins.values()].flat().map((p) => p.id))];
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
                          <span className="block text-xs font-normal opacity-75">{ids.length} parts</span>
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
                                <span className="absolute -right-1 -top-1 rounded-full bg-foreground/80 px-1 text-xs leading-4 text-background">{ps.length}</span>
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
      ) : (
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
                onClick={openReview}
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
        {chosen.length > LIST_MAX ? (
          <ul className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
            {chosenRacks.map(([rack, n]) => (
              <li key={rack} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2">
                <Warehouse className="size-4 shrink-0 text-muted-foreground" />
                <span className="flex-1 truncate font-medium">{rack.length <= 2 ? `Rack ${rack}` : rack}</span>
                <span className="tabular-nums text-muted-foreground">{n}</span>
              </li>
            ))}
          </ul>
        ) : (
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
        )}
        <p className="mt-3 flex items-start gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
          <Lock className="mt-0.5 size-4 shrink-0" />
          {picked.size === 1 ? "This part is" : `These ${picked.size.toLocaleString()} parts are`} locked from now until the count is signed off. Nobody can take, return or receive {picked.size === 1 ? "it" : "them"}.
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
