"use client";
import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Check, CheckCircle2, ChevronRight, ClipboardCheck, Loader2, Lock, Minus, PenLine, Plus, Warehouse, XCircle } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { CountGate } from "../gate";
import { Empty, Modal, PartImage, Toast } from "@/components/ui";
import { COUNT_SELECT, byShelf, countTitle, type StockCount, type StockCountLine } from "@/lib/counts";
import { tween } from "@/lib/motion";
import { supabaseBrowser } from "@/lib/supabase/client";
import { cn, errMsg, fmtDate } from "@/lib/utils";

type View = "count" | "review" | "done";

export default function CountSessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <CountGate>
      <Session id={Number(id)} />
    </CountGate>
  );
}

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
const isDiff = (l: StockCountLine) => l.counted_qty !== null && l.counted_qty !== l.system_qty;

function Session({ id }: { id: number }) {
  const { profile, machineName } = useApp();
  const [count, setCount] = useState<StockCount | null | undefined>(undefined);
  const [lines, setLines] = useState<StockCountLine[]>([]);
  const [cur, setCur] = useState(0);
  const [view, setView] = useState<View>("count");
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [adjusted, setAdjusted] = useState(0);

  const load = useCallback(async () => {
    const sb = supabaseBrowser();
    const [c, l] = await Promise.all([
      sb.from("stock_counts").select(COUNT_SELECT).eq("id", id).maybeSingle(),
      sb.from("stock_count_lines").select("*, part:parts(*)").eq("count_id", id),
    ]);
    setCount((c.data as StockCount | null) ?? null);
    const list = ((l.data ?? []) as StockCountLine[]).sort((a, b) => byShelf(a.part, b.part));
    setLines(list);
    return list;
  }, [id]);

  useEffect(() => {
    load().then((list) => {
      // pick up where the count was left
      const first = list.findIndex((l) => l.counted_qty === null);
      setCur(first === -1 ? 0 : first);
      if (list.length && first === -1) setView("review");
    });
  }, [load]);

  // two people can count one batch: show each other's numbers as they are saved
  useEffect(() => {
    const sb = supabaseBrowser();
    const ch = sb
      .channel(`count-${id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "stock_count_lines", filter: `count_id=eq.${id}` }, (e) => {
        const n = e.new as StockCountLine;
        setLines((prev) => prev.map((l) => (l.id === n.id ? { ...l, counted_qty: n.counted_qty, variance: n.variance, counted_at: n.counted_at } : l)));
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "stock_counts", filter: `id=eq.${id}` }, () => load())
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [id, load]);

  const save = useCallback(async (line: StockCountLine, qty: number | null) => {
    const before = line.counted_qty;
    setLines((prev) => prev.map((l) => (l.id === line.id ? { ...l, counted_qty: qty, variance: qty === null ? null : qty - l.system_qty } : l)));
    const { error } = await supabaseBrowser().rpc("set_count_line", { p_line_id: line.id, p_qty: qty });
    if (error) {
      setLines((prev) => prev.map((l) => (l.id === line.id ? { ...l, counted_qty: before } : l)));
      setToast({ msg: errMsg(error), ok: false });
      return false;
    }
    return true;
  }, []);

  if (count === undefined) return <div className="mx-auto h-64 max-w-5xl animate-pulse rounded-xl bg-muted" />;
  if (count === null) return <Empty title="Count not found" />;

  const done = lines.filter((l) => l.counted_qty !== null).length;
  const open = count.status === "open";

  return (
    <div className="mx-auto max-w-5xl pb-10">
      <Link href="/count" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Stock count
      </Link>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="page-title truncate">{countTitle(count)}</h1>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
            {open ? (
              <span className="inline-flex items-center gap-1 text-amber-700">
                <Lock className="size-3.5" /> {lines.length} parts locked
              </span>
            ) : count.status === "posted" ? (
              <span className="inline-flex items-center gap-1 text-emerald-700">
                <CheckCircle2 className="size-3.5" /> Signed off by {count.signer?.full_name ?? count.starter?.full_name ?? "—"} · {fmtDate(count.posted_at, true)}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <XCircle className="size-3.5" /> Cancelled · {fmtDate(count.cancelled_at, true)}
              </span>
            )}
            <span>
              · started by {count.starter?.full_name ?? "—"}, {fmtDate(count.created_at, true)}
            </span>
          </p>
        </div>
        {open && view !== "done" && (
          <div className="inline-flex rounded-lg border border-border bg-card p-0.5 shadow-xs">
            {(
              [
                ["count", "Count"],
                ["review", "Review & sign off"],
              ] as const
            ).map(([v, label]) => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={cn("rounded-md px-3 py-1.5 text-sm font-medium transition-colors", view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {open && view !== "done" && (
        <div className="mb-5">
          <div className="mb-1 flex justify-between text-xs tabular-nums text-muted-foreground">
            <span>
              {done} of {lines.length} counted
            </span>
            <span>{lines.length - done} to go</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <motion.div className="h-full rounded-full bg-primary" animate={{ width: `${lines.length ? (done / lines.length) * 100 : 0}%` }} transition={tween("base")} />
          </div>
        </div>
      )}

      {!open ? (
        <Report lines={lines} posted={count.status === "posted"} />
      ) : view === "count" ? (
        <Counter
          lines={lines}
          cur={cur}
          setCur={setCur}
          machineName={machineName}
          save={save}
          onAllCounted={() => setView("review")}
        />
      ) : view === "review" ? (
        <Review
          count={count}
          lines={lines}
          signer={profile.full_name}
          onRecount={(i) => {
            setCur(i);
            setView("count");
          }}
          onPosted={(n) => {
            setAdjusted(n);
            setView("done");
            load();
          }}
          onError={(msg) => setToast({ msg, ok: false })}
        />
      ) : null}

      {view === "done" && (
        <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={tween("slow")} className="card mb-6 flex flex-col items-center px-6 py-10 text-center">
          <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 300, damping: 18, delay: 0.1 }}>
            <CheckCircle2 className="size-14 text-emerald-600" />
          </motion.span>
          <p className="mt-3 text-lg font-semibold">Count signed off</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {adjusted ? `Stock was updated for ${adjusted} part${adjusted === 1 ? "" : "s"}.` : "Everything matched, so no stock changed."} The {lines.length} parts are unlocked.
          </p>
          <div className="mt-5 flex gap-2">
            <Link href="/count" className="btn-secondary">
              Back to counts
            </Link>
            <Link href="/count/new" className="btn-primary">
              Start another count
            </Link>
          </div>
        </motion.div>
      )}

      <Toast msg={toast?.msg ?? null} kind={toast?.ok === false ? "err" : "ok"} onDone={() => setToast(null)} />
    </div>
  );
}

/** One part at a time, in shelf order, with the walk list beside it. The system number stays hidden (a blind count). */
function Counter({
  lines,
  cur,
  setCur,
  machineName,
  save,
  onAllCounted,
}: {
  lines: StockCountLine[];
  cur: number;
  setCur: (i: number) => void;
  machineName: (id: number | null) => string;
  save: (line: StockCountLine, qty: number | null) => Promise<boolean>;
  onAllCounted: () => void;
}) {
  const line = lines[cur];
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const railItem = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setDraft(line?.counted_qty == null ? "" : String(line.counted_qty));
    input.current?.focus({ preventScroll: true });
    railItem.current?.scrollIntoView({ block: "nearest" });
    // only when the part changes, not when its saved number comes back
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [line?.id]);

  const groups = useMemo(() => {
    const out: { bin: string; items: { l: StockCountLine; i: number }[] }[] = [];
    lines.forEach((l, i) => {
      const bin = l.part.bin?.trim() || "No bin";
      if (out.at(-1)?.bin !== bin) out.push({ bin, items: [] });
      out.at(-1)!.items.push({ l, i });
    });
    return out;
  }, [lines]);

  if (!line) return <Empty title="This count has no parts" />;
  const p = line.part;
  const binParts = lines.filter((l) => (l.part.bin ?? "") === (p.bin ?? ""));
  const step = (d: number) => setDraft((v) => String(Math.max(0, (Number(v) || 0) + d)));

  async function confirm() {
    if (draft === "" || saving) return;
    setSaving(true);
    const ok = await save(line, Number(draft));
    setSaving(false);
    if (!ok) return;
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
          className="card overflow-hidden"
        >
          <div className="flex items-center justify-between gap-3 bg-primary px-5 py-3 text-primary-foreground">
            <span className="flex items-center gap-2">
              <Warehouse className="size-5 opacity-80" />
              <span className="text-xs uppercase tracking-wide opacity-80">Go to bin</span>
              <span className="text-2xl font-bold tabular-nums">{p.bin ?? "—"}</span>
            </span>
            <span className="text-xs tabular-nums opacity-80">
              {binParts.indexOf(line) + 1} of {binParts.length} in this bin
            </span>
          </div>

          <div className="flex flex-col gap-5 p-5 sm:flex-row">
            <PartImage path={p.image_path} className="aspect-square w-full max-w-56 self-center rounded-2xl sm:w-44" />
            <div className="min-w-0 flex-1">
              <p className="text-lg font-semibold leading-snug">{p.description ?? "(no description)"}</p>
              <p className="mt-1 font-mono text-sm text-muted-foreground">{p.code}</p>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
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
            <label htmlFor="counted" className="mb-2 block text-center text-sm font-medium text-muted-foreground">
              How many {p.unit} are on the shelf?
            </label>
            <div className="mx-auto flex max-w-sm items-center gap-3">
              <button className="grid size-14 shrink-0 place-items-center rounded-xl border border-border bg-card shadow-xs active:scale-95" onClick={() => step(-1)} aria-label="One less">
                <Minus className="size-6" />
              </button>
              <input
                id="counted"
                ref={input}
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                placeholder="0"
                value={draft}
                onChange={(e) => setDraft(e.target.value.replace(/\D/g, ""))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") confirm();
                  else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    step(1);
                  } else if (e.key === "ArrowDown") {
                    e.preventDefault();
                    step(-1);
                  }
                }}
                className="h-16 min-w-0 flex-1 rounded-xl border-2 border-input bg-card text-center text-4xl font-bold tabular-nums outline-none transition-colors placeholder:text-muted-foreground/40 focus:border-primary"
              />
              <button className="grid size-14 shrink-0 place-items-center rounded-xl border border-border bg-card shadow-xs active:scale-95" onClick={() => step(1)} aria-label="One more">
                <Plus className="size-6" />
              </button>
            </div>
            <div className="mx-auto mt-4 flex max-w-sm gap-2">
              <button
                className="btn-secondary flex-1"
                onClick={() => {
                  const next = (cur + 1) % lines.length;
                  setCur(next);
                }}
              >
                Skip for now
              </button>
              <button className="btn-primary flex-[2] py-3 text-base" onClick={confirm} disabled={draft === "" || saving}>
                {saving ? <Loader2 className="size-5 animate-spin" /> : <Check className="size-5" />} {line.counted_qty === null ? "Save and next" : "Update and next"}
              </button>
            </div>
            <p className="mt-3 text-center text-xs text-muted-foreground">Count what you see. The system number stays hidden until review, so it can&apos;t sway the count.</p>
          </div>
        </motion.div>
      </AnimatePresence>

      <nav aria-label="Parts in this count" className="card max-h-[70dvh] overflow-y-auto p-2 lg:sticky lg:top-4">
        {groups.map((g) => {
          const all = g.items.every(({ l }) => l.counted_qty !== null);
          return (
            <div key={g.bin} className="mb-1">
              <p className={cn("sticky top-0 z-10 flex items-center justify-between bg-card px-2 py-1.5 text-xs font-semibold", all ? "text-emerald-700" : "text-muted-foreground")}>
                <span className="flex items-center gap-1">
                  <Warehouse className="size-3.5" /> {g.bin}
                </span>
                {all && <Check className="size-3.5" />}
              </p>
              {g.items.map(({ l, i }) => (
                <button
                  key={l.id}
                  ref={i === cur ? railItem : undefined}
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
    </div>
  );
}

function Review({
  count,
  lines,
  signer,
  onRecount,
  onPosted,
  onError,
}: {
  count: StockCount;
  lines: StockCountLine[];
  signer: string;
  onRecount: (i: number) => void;
  onPosted: (adjusted: number) => void;
  onError: (msg: string) => void;
}) {
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cancel, setCancel] = useState(false);

  const indexed = lines.map((l, i) => ({ l, i }));
  const missing = indexed.filter(({ l }) => l.counted_qty === null);
  const diffs = indexed.filter(({ l }) => isDiff(l));
  const matches = indexed.filter(({ l }) => l.counted_qty !== null && !isDiff(l));
  const up = diffs.reduce((s, { l }) => s + Math.max(0, l.variance ?? 0), 0);
  const down = diffs.reduce((s, { l }) => s + Math.min(0, l.variance ?? 0), 0);

  async function signOff() {
    setBusy(true);
    const { data, error } = await supabaseBrowser().rpc("post_stock_count", { p_count_id: count.id });
    setBusy(false);
    if (error) return onError(errMsg(error));
    onPosted(data as number);
  }
  async function cancelCount() {
    setBusy(true);
    const { error } = await supabaseBrowser().rpc("cancel_stock_count", { p_count_id: count.id });
    setBusy(false);
    setCancel(false);
    if (error) return onError(errMsg(error));
    window.location.assign("/count");
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
      <div className="space-y-5">
        <div className="grid grid-cols-3 gap-3">
          {[
            ["Match", matches.length, "text-emerald-600"],
            ["Different", diffs.length, diffs.length ? "text-red-600" : "text-muted-foreground"],
            ["Not counted", missing.length, missing.length ? "text-amber-600" : "text-muted-foreground"],
          ].map(([label, n, tone]) => (
            <div key={label as string} className="card px-4 py-3">
              <p className={cn("text-3xl font-bold tabular-nums", tone as string)}>{n as number}</p>
              <p className="text-xs text-muted-foreground">{label as string}</p>
            </div>
          ))}
        </div>

        {missing.length > 0 && (
          <section>
            <h2 className="section-title mb-2">Still to count</h2>
            <ul className="card divide-y divide-border">
              {missing.map(({ l, i }) => (
                <li key={l.id}>
                  <button onClick={() => onRecount(i)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-muted">
                    <span className="w-14 shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">{l.part.bin ?? "—"}</span>
                    <span className="min-w-0 flex-1 truncate">{l.part.description ?? l.part.code}</span>
                    <span className="flex items-center text-xs font-medium text-primary">
                      Count <ChevronRight className="size-4" />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section>
          <h2 className="section-title mb-2">Differences</h2>
          {diffs.length === 0 ? (
            <p className="card px-4 py-6 text-center text-sm text-muted-foreground">No differences so far.</p>
          ) : (
            <ul className="card divide-y divide-border">
              {diffs.map(({ l, i }) => {
                const v = l.variance ?? 0;
                return (
                  <li key={l.id} className="flex items-center gap-3 px-4 py-3">
                    <PartImage path={l.part.image_path} className="size-11 rounded-lg" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{l.part.description ?? l.part.code}</span>
                      <span className="text-xs text-muted-foreground">
                        {l.part.bin ?? "no bin"} · {l.part.code}
                      </span>
                    </span>
                    <span className="text-right text-sm tabular-nums">
                      <span className="text-muted-foreground">{l.part.qty_unknown ? "Unknown" : l.system_qty}</span>
                      <span className="mx-1.5 text-muted-foreground">→</span>
                      <b>{l.counted_qty}</b>
                      <span className={cn("ml-2 inline-block min-w-10 rounded-md px-1.5 py-0.5 text-center text-xs font-semibold", v > 0 ? "bg-emerald-500/15 text-emerald-700" : "bg-red-500/15 text-red-700")}>
                        {signed(v)}
                      </span>
                    </span>
                    <button onClick={() => onRecount(i)} className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground" title="Count again">
                      <PenLine className="size-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {matches.length > 0 && (
          <details className="card group">
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium">
              {matches.length} part{matches.length === 1 ? "" : "s"} match the system
              <ChevronRight className="size-4 transition-transform group-open:rotate-90" />
            </summary>
            <ul className="divide-y divide-border border-t border-border">
              {matches.map(({ l, i }) => (
                <li key={l.id}>
                  <button onClick={() => onRecount(i)} className="flex w-full items-center gap-3 px-4 py-2 text-left text-sm hover:bg-muted">
                    <span className="w-14 shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">{l.part.bin ?? "—"}</span>
                    <span className="min-w-0 flex-1 truncate">{l.part.description ?? l.part.code}</span>
                    <span className="tabular-nums text-muted-foreground">{l.counted_qty}</span>
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      <aside className="lg:sticky lg:top-4 lg:self-start">
        <div className="card overflow-hidden">
          <div className="border-b border-border px-5 py-4">
            <p className="flex items-center gap-2 font-semibold">
              <ClipboardCheck className="size-5 text-primary" /> Sign off
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Stock only changes when you sign off.{" "}
              {diffs.length > 0 ? (
                <>
                  {diffs.length} part{diffs.length === 1 ? "" : "s"} will be adjusted ({signed(up)} / {signed(down)} units).
                </>
              ) : (
                "Nothing will change."
              )}
            </p>
          </div>
          <div className="space-y-4 px-5 py-4">
            {/* a paper count sheet's signature line */}
            <div className="rounded-lg border border-dashed border-border px-4 pb-2 pt-5">
              <p className="font-[cursive] text-2xl leading-none text-foreground/90">{signer}</p>
              <div className="mt-1 flex justify-between border-t border-foreground/30 pt-1 text-[11px] text-muted-foreground">
                <span>Counted by</span>
                <span>{fmtDate(new Date().toISOString())}</span>
              </div>
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              I counted these parts and the numbers are right.
            </label>
            <button className="btn-primary w-full py-3" disabled={!agree || missing.length > 0 || busy} onClick={signOff}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Sign off and update stock
            </button>
            {missing.length > 0 && <p className="text-center text-xs text-amber-700">Count the last {missing.length} part{missing.length === 1 ? "" : "s"} first.</p>}
          </div>
          <div className="border-t border-border px-5 py-3 text-center">
            <button className="text-sm text-muted-foreground underline-offset-2 hover:text-red-600 hover:underline" onClick={() => setCancel(true)}>
              Cancel this count
            </button>
          </div>
        </div>
      </aside>

      <Modal open={cancel} onClose={() => !busy && setCancel(false)} title="Cancel this count?">
        <p className="text-sm">The {lines.length} parts unlock and no stock changes. The numbers typed so far are dropped.</p>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-secondary" onClick={() => setCancel(false)} disabled={busy}>
            Keep counting
          </button>
          <button className="btn-danger" onClick={cancelCount} disabled={busy}>
            {busy && <Loader2 className="size-4 animate-spin" />} Cancel count
          </button>
        </div>
      </Modal>
    </div>
  );
}

/** A finished count, read only. */
function Report({ lines, posted }: { lines: StockCountLine[]; posted: boolean }) {
  const sorted = [...lines].sort((a, b) => Number(isDiff(b)) - Number(isDiff(a)) || byShelf(a.part, b.part));
  return (
    <div className="card overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
          <tr>
            <th className="px-4 py-2 font-medium">Bin</th>
            <th className="px-4 py-2 font-medium">Part</th>
            <th className="px-4 py-2 text-right font-medium">System</th>
            <th className="px-4 py-2 text-right font-medium">Counted</th>
            <th className="px-4 py-2 text-right font-medium">Difference</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {sorted.map((l) => (
            <tr key={l.id}>
              <td className="px-4 py-2 tabular-nums text-muted-foreground">{l.part.bin ?? "—"}</td>
              <td className="max-w-0 truncate px-4 py-2">{l.part.description ?? l.part.code}</td>
              <td className="px-4 py-2 text-right tabular-nums">{l.system_qty}</td>
              <td className="px-4 py-2 text-right tabular-nums">{l.counted_qty ?? "—"}</td>
              <td className={cn("px-4 py-2 text-right font-medium tabular-nums", !posted ? "text-muted-foreground" : isDiff(l) ? ((l.variance ?? 0) > 0 ? "text-emerald-700" : "text-red-600") : "text-muted-foreground")}>
                {l.variance == null ? "—" : l.variance === 0 ? "0" : signed(l.variance)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
