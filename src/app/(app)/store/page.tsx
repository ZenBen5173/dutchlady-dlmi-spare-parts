"use client";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useApp } from "@/components/AppProvider";
import type { Looks } from "@/components/store/scene";
import { BinCard, PartCard, PartList } from "@/components/store/StorePanel";
import { StoreView } from "@/components/store/StoreView";
import { useDaysLeft } from "@/components/store/useDaysLeft";
import { BackLink } from "@/components/ui/back-link";
import { PageHeader } from "@/components/ui";
import { HelpPopover } from "@/components/ui/help-popover";
import { SearchBox } from "@/components/ui/search-bar";
import { Skeleton } from "@/components/ui/skeleton";
import { prefersReducedMotion } from "@/lib/reduced-motion";
import { buildRoom, lookOf, readSpot, spotsOf } from "@/lib/storeRoom";
import type { Part, StockStatus } from "@/lib/types";
import { usePartSearch } from "@/lib/usePartSearch";
import { STATUS_STYLE, cn } from "@/lib/utils";

/** What is open beside the room. `from`: the bin a part was opened from, so Back returns there. */
type Open = { bin: string } | { part: number; from: string | null } | null;
type Only = StockStatus | "nowhere" | null;

const SWATCH: Record<StockStatus, string> = { out: "bg-[#ee1c25]", risk: "bg-[#ffb000]", ok: "bg-[#a9d0ef]", unknown: "bg-[#c9ced6]" };
const ORDER: StockStatus[] = ["out", "risk", "ok", "unknown"];
const rank = (p: Part) => ORDER.indexOf(p.stock_status);
const low = (p: Part) => p.stock_status === "out" || p.stock_status === "risk";
const natural = new Intl.Collator("en", { numeric: true });

function Store() {
  const { machineName } = useApp();
  // `parts` is what the search and its filters let through, `all` is every active part
  const { parts, all, loading, search } = usePartSearch("store");
  const days = useDaysLeft();
  const params = useSearchParams();
  const [open, setOpen] = useState<Open>(() => {
    const part = Number(params.get("part"));
    const bin = readSpot(params.get("shelf") ?? "");
    return part ? { part, from: null } : bin ? { bin: bin.code } : null;
  });
  const [only, setOnly] = useState<Only>(null);
  /** the rack being walked along; it stays while its bins and parts are opened */
  const [rack, setRack] = useState<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLElement>(null);

  // the address follows what is open, so coming back from a part's page or sharing the link shows the same bin
  useEffect(() => {
    const q = !open ? "" : "bin" in open ? `?shelf=${open.bin}` : `?part=${open.part}`;
    if (window.location.search !== q) window.history.replaceState(null, "", window.location.pathname + q);
  }, [open]);
  const go = useCallback((next: Open) => {
    setOpen(next);
    panel.current?.scrollTo({ top: 0 });
    // stacked on a phone: back up to the picture, or the flight to the bin happens out of sight
    if (window.innerWidth < 1024) stage.current?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, []);

  const walk = useCallback(
    (name: string | null) => {
      setRack(name);
      go(null);
    },
    [go],
  );

  const codes = useMemo(() => [...new Set(all.flatMap((p) => spotsOf(p.bin)))].sort().join(), [all]);
  // rebuilt only when the bins themselves change, not at every stock movement
  const room = useMemo(() => buildRoom(codes ? codes.split(",") : []), [codes]);
  const inBin = useMemo(() => {
    const m = new Map<string, Part[]>();
    for (const p of all) for (const s of spotsOf(p.bin)) m.set(s, [...(m.get(s) ?? []), p]);
    return m;
  }, [all]);
  const nowhere = useMemo(() => all.filter((p) => !spotsOf(p.bin).length).length, [all]);
  const count = useMemo(() => {
    const c: Record<StockStatus, number> = { out: 0, risk: 0, ok: 0, unknown: 0 };
    for (const p of parts) c[p.stock_status]++;
    return c;
  }, [parts]);

  const searched = parts.length !== all.length;
  const wanted = useMemo(
    () => parts.filter((p) => (only === "nowhere" ? !spotsOf(p.bin).length : only ? p.stock_status === only : searched || low(p))),
    [parts, only, searched],
  );
  // how many parts to look at on each rack
  const perRack = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of wanted) for (const r of new Set(spotsOf(p.bin).map((s) => s[0]))) m.set(r, (m.get(r) ?? 0) + 1);
    return m;
  }, [wanted]);
  const listed = useMemo(() => {
    // along a rack: in the order the bins are passed. Otherwise the worst first.
    if (rack) {
      const here = (p: Part) => spotsOf(p.bin).filter((s) => s[0] === rack).sort(natural.compare)[0];
      return wanted.filter(here).sort((a, b) => natural.compare(here(a), here(b)) || a.qty_on_hand - b.qty_on_hand);
    }
    const lasts = (p: Part) => days.get(p.id) ?? Infinity;
    return [...wanted].sort((a, b) => rank(a) - rank(b) || (lasts(a) === lasts(b) ? 0 : lasts(a) - lasts(b)) || a.qty_on_hand - b.qty_on_hand);
  }, [wanted, days, rack]);

  const looks = useMemo<Looks>(() => {
    // bins with nothing that was asked for step back
    const lit = searched || only ? new Set(wanted.flatMap((p) => spotsOf(p.bin))) : null;
    const m: Looks = new Map();
    inBin.forEach((ps, code) => m.set(code, { ...lookOf(ps.map((p) => p.stock_status))!, dim: !!lit && !lit.has(code) }));
    return m;
  }, [inBin, searched, only, wanted]);

  const part = open && "part" in open ? all.find((p) => p.id === open.part) : undefined;
  const partBin = part?.bin ?? null;
  const from = open && "part" in open ? open.from : null;
  const openBin = open && "bin" in open ? open.bin : null;
  const chosen = useMemo(() => {
    if (openBin) return [openBin];
    const spots = spotsOf(partBin);
    // the bin it was opened from stays in view
    return from && spots.includes(from) ? [from, ...spots.filter((s) => s !== from)] : spots;
  }, [openBin, partBin, from]);

  const tagOf = (code: string) => {
    const n = inBin.get(code)?.length ?? 0;
    return openBin === code || !n ? code : `${code} · ${n} ${n === 1 ? "part" : "parts"}`;
  };

  return (
    <div>
      <BackLink fallback="/parts" />
      <PageHeader title="Store room" />
      <SearchBox {...search} onOpen={(hit) => {
          setRack(null);
          go({ part: Number(hit.id), from: null });
        }} />

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section ref={stage} className="card flex scroll-mt-20 flex-col overflow-hidden p-0">
          <StoreView room={room} looks={looks} chosen={chosen} rack={rack} onPick={(bin) => go({ bin })} onPickRack={walk} onOverview={() => walk(null)} tagOf={tagOf} className="h-[36svh] min-h-64 lg:h-[62svh]" />
          {/* on a phone the open bin follows right under the picture */}
          <div className={cn("grid gap-3 p-4", open && "max-lg:hidden")}>
            <div className="flex flex-wrap items-center gap-2">
              {ORDER.filter((s) => s !== "unknown" || count.unknown > 0).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={only === s}
                  onClick={() => {
                    setOnly(only === s ? null : s);
                    go(null);
                  }}
                  className={cn(
                    "inline-flex h-11 items-center gap-2 rounded-lg border px-3 text-sm transition-colors",
                    only === s ? "border-primary bg-primary/10" : "border-border hover:bg-muted",
                  )}
                >
                  <span className={cn("size-3 rounded-sm", SWATCH[s])} />
                  <b className="tabular-nums">{count[s].toLocaleString("en")}</b> {STATUS_STYLE[s].label}
                </button>
              ))}
              <HelpPopover label="How to read the room">
                <p>
                  <strong>Red</strong>: a part in the bin is out of stock. These bins also stick out.
                </p>
                <p>
                  <strong>Yellow</strong>: some parts are high risk. Darker means more of them.
                </p>
                <p>
                  <strong>Rack buttons</strong>: how many of the listed parts are on that rack.
                </p>
                <p>
                  <strong>Racks</strong>: where each rack stands is a guess until we have a floor plan.
                </p>
              </HelpPopover>
            </div>
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Racks">
              <span className="text-sm text-muted-foreground">Rack</span>
              {room.racks.map(({ name }) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={rack === name}
                  onClick={() => walk(rack === name ? null : name)}
                  className={cn("inline-flex h-11 min-w-14 items-center justify-center gap-1.5 rounded-lg border px-3 text-sm transition-colors", rack === name ? "border-primary bg-primary/10" : "border-border hover:bg-muted")}
                >
                  <b>{name}</b> <span className="text-muted-foreground tabular-nums">{perRack.get(name) ?? 0}</span>
                </button>
              ))}
            </div>
          </div>
        </section>

        <aside ref={panel} className="card relative p-4 lg:h-0 lg:min-h-full lg:overflow-y-auto" aria-live="polite">
          {loading ? (
            <div className="grid gap-3" aria-label="Loading">
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </div>
          ) : openBin ? (
            <BinCard code={openBin} parts={[...(inBin.get(openBin) ?? [])].sort((a, b) => rank(a) - rank(b))} days={days} onOpen={(p) => go({ part: p.id, from: openBin })} onBack={() => go(null)} />
          ) : part ? (
            <PartCard part={part} backTo={from} onBin={(bin) => go({ bin })} onBack={() => go(from ? { bin: from } : null)} machine={part.machine_id ? machineName(part.machine_id) : null} days={days} />
          ) : (
            <>
              <h2 className="mb-2 flex items-baseline justify-between gap-3">
                <span className="section-title">{rack && `Rack ${rack} · `}{only === "nowhere" ? "Not on the map" : only ? STATUS_STYLE[only].label : searched ? "Found" : "Check first"}</span>
                <span className="text-sm font-normal text-muted-foreground tabular-nums">
                  {listed.length.toLocaleString("en")} {listed.length === 1 ? "part" : "parts"}
                </span>
              </h2>
              {listed.length ? <PartList parts={listed} days={days} onOpen={(p) => go({ part: p.id, from: null })} /> : <p className="text-sm text-muted-foreground">{searched ? "No part found." : "Nothing here."}</p>}
              {nowhere > 0 && !rack && (
                <button type="button" className="mt-3 min-h-11 text-sm font-medium text-brand-600 hover:underline" onClick={() => setOnly(only === "nowhere" ? null : "nowhere")}>
                  {only === "nowhere" ? "Back to the list" : `${nowhere} ${nowhere === 1 ? "part has" : "parts have"} no bin on the map`}
                </button>
              )}
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

export default function StorePage() {
  return (
    <Suspense>
      <Store />
    </Suspense>
  );
}
