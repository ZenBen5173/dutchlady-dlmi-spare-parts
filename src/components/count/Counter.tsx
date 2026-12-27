"use client";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Loader2, Warehouse } from "lucide-react";
import { useCountEnv } from "./CountEnv";
import { NumberPad } from "./NumberPad";
import { Empty, PartImage } from "@/components/ui";
import { shelvesOf } from "@/lib/boxes";
import type { StockCountLine } from "@/lib/counts";
import { tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** Past this many parts, the walk list only opens the bin being counted. */
const OPEN_BINS_MAX = 60;

/** One part at a time, in shelf order, with the walk list beside it. The system number stays hidden (a blind count). */
export function Counter({
  lines,
  cur,
  setCur,
  save,
  onAllCounted,
}: {
  lines: StockCountLine[];
  cur: number;
  setCur: (i: number) => void;
  save: (line: StockCountLine, qty: number) => Promise<boolean>;
  onAllCounted: () => void;
}) {
  const { machineName } = useCountEnv();
  const line = lines[cur];
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(line?.counted_qty == null ? "" : String(line.counted_qty));
    // only when the part changes, not when its saved number comes back
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [line?.id]);

  if (!line) return <Empty title="This count has no parts" />;
  const p = line.part;
  const places = shelvesOf(p.bin).length;
  const binParts = lines.filter((l) => (l.part.bin ?? "") === (p.bin ?? ""));

  async function confirm() {
    if (draft === "" || saving) return;
    // unchanged: saving it again would drop a second count and its reason
    if (Number(draft) !== line.counted_qty) {
      setSaving(true);
      const ok = await save(line, Number(draft));
      setSaving(false);
      if (!ok) return;
    }
    // next part not counted yet, going on down the shelf and then from the top
    const order = [...lines.keys()].map((k) => (cur + 1 + k) % lines.length);
    const next = order.find((i) => i !== cur && lines[i].counted_qty === null);
    if (next === undefined) onAllCounted();
    else setCur(next);
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <AnimatePresence mode="wait">
        <motion.div
          key={line.id}
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -24 }}
          transition={tween("fast")}
          className="card self-start overflow-hidden"
        >
          <div className="flex items-center justify-between gap-3 bg-primary px-5 py-3 text-primary-foreground">
            <span className="flex items-center gap-2">
              <Warehouse className="size-5 opacity-80" />
              <span className="text-xs uppercase tracking-wide opacity-80">{places > 1 ? "Go to bins" : "Go to bin"}</span>
              <span className={places > 1 ? "figure-sm" : "figure"}>
                {places > 1
                  ? shelvesOf(p.bin).map((b, i) => (
                      <span key={b} className="whitespace-nowrap">
                        {i > 0 && " + "}
                        {b}
                      </span>
                    ))
                  : (p.bin ?? "—")}
              </span>
            </span>
            <span className="text-xs tabular-nums opacity-80">
              {binParts.indexOf(line) + 1} of {binParts.length} {places > 1 ? "in these bins" : "in this bin"}
            </span>
          </div>

          <div className="flex gap-4 p-4 sm:gap-5 sm:p-5">
            <PartImage path={p.image_path} className="size-28 rounded-2xl sm:size-44" />
            <div className="min-w-0 flex-1">
              <p className="section-title leading-snug">{p.description ?? "(no description)"}</p>
              <p className="mt-1 break-all text-sm tabular-nums text-muted-foreground">{p.code}</p>
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                <dt className="text-muted-foreground">Machine</dt>
                <dd className="truncate">{machineName(p.machine_id)}</dd>
                {p.size && (
                  <>
                    <dt className="text-muted-foreground">Size</dt>
                    <dd className="truncate">{p.size}</dd>
                  </>
                )}
                {p.brand && (
                  <>
                    <dt className="text-muted-foreground">Brand</dt>
                    <dd className="truncate">{p.brand}</dd>
                  </>
                )}
              </dl>
            </div>
          </div>

          <div className="border-t border-border bg-muted/40 px-5 py-5">
            {places > 1 && <p className="mb-3 text-center text-sm font-medium">Count all {places} bins and enter the total.</p>}
            <NumberPad part={p} value={draft} onChange={setDraft} onEnter={confirm} />
            <div className="mx-auto mt-4 flex max-w-sm gap-2">
              <button className="btn-secondary flex-1" onClick={() => setCur((cur + 1) % lines.length)}>
                Skip for now
              </button>
              <button className="btn-primary flex-[2] py-3 text-base" onClick={confirm} disabled={draft === "" || saving}>
                {saving ? <Loader2 className="size-5 animate-spin" /> : <Check className="size-5" />} {line.counted_qty === null ? "Save and next" : "Update and next"}
              </button>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>

      <WalkList lines={lines} cur={cur} setCur={setCur} />
    </div>
  );
}

const WalkList = memo(function WalkList({ lines, cur, setCur }: { lines: StockCountLine[]; cur: number; setCur: (i: number) => void }) {
  const nav = useRef<HTMLElement>(null);
  const here = useRef<HTMLButtonElement>(null);
  // scroll the list only, never the page: on a phone the list sits below the part being counted
  useEffect(() => {
    const list = nav.current;
    const item = here.current;
    if (!list || !item) return;
    const a = list.getBoundingClientRect();
    const b = item.getBoundingClientRect();
    if (b.top < a.top + 32 || b.bottom > a.bottom) list.scrollTop += b.top - a.top - a.height / 3;
  }, [cur]);

  const groups = useMemo(() => {
    const out: { bin: string; items: { l: StockCountLine; i: number }[] }[] = [];
    lines.forEach((l, i) => {
      const bin = l.part.bin?.trim() || "No bin";
      if (out.at(-1)?.bin !== bin) out.push({ bin, items: [] });
      out.at(-1)!.items.push({ l, i });
    });
    return out;
  }, [lines]);

  return (
    <nav ref={nav} aria-label="Parts in this count" className="card max-h-[70dvh] self-start overflow-y-auto p-2 lg:sticky lg:top-4">
      {groups.map((g) => {
        const done = g.items.filter(({ l }) => l.counted_qty !== null).length;
        const all = done === g.items.length;
        const open = lines.length <= OPEN_BINS_MAX || g.items.some(({ i }) => i === cur);
        return (
          <div key={g.items[0].l.id} className={open ? "mb-1" : undefined}>
            <button
              onClick={() => setCur((g.items.find(({ l }) => l.counted_qty === null) ?? g.items[0]).i)}
              className={cn(
                "sticky top-0 z-10 flex w-full items-center justify-between rounded-md bg-card px-2 py-1.5 text-xs font-semibold hover:bg-muted",
                all ? "text-emerald-700" : "text-muted-foreground",
              )}
            >
              <span className="flex items-center gap-1">
                <Warehouse className="size-3.5" /> {g.bin}
              </span>
              {all ? (
                <Check className="size-3.5" />
              ) : (
                <span className="font-normal tabular-nums">
                  {done}/{g.items.length}
                </span>
              )}
            </button>
            {open &&
              g.items.map(({ l, i }) => (
                <button
                  key={l.id}
                  ref={i === cur ? here : undefined}
                  onClick={() => setCur(i)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition-colors",
                    i === cur ? "bg-primary/10 ring-1 ring-primary/40" : "hover:bg-muted",
                  )}
                >
                  {l.counted_qty === null ? (
                    <span className="size-5 shrink-0 rounded-full border-2 border-dashed border-muted-foreground/40" />
                  ) : (
                    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-emerald-600 text-white">
                      <Check className="size-3" />
                    </span>
                  )}
                  <span className="min-w-0 flex-1 truncate">{l.part.description ?? l.part.code}</span>
                  {l.counted_qty !== null && <span className="text-xs font-medium tabular-nums text-muted-foreground">{l.counted_qty}</span>}
                </button>
              ))}
          </div>
        );
      })}
    </nav>
  );
});
