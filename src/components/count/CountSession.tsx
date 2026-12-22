"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { ArrowLeft, Check, CheckCircle2, Loader2, Lock, Undo2, XCircle } from "lucide-react";
import { useCountEnv } from "./CountEnv";
import { Counter } from "./Counter";
import { CountReport } from "./CountReport";
import { Differences } from "./Differences";
import { SignOff } from "./SignOff";
import { Empty, Modal, Toast } from "@/components/ui";
import { countTitle, type StockCount, type StockCountLine } from "@/lib/counts";
import { tween } from "@/lib/motion";
import { cn, errMsg, fmtDate } from "@/lib/utils";

const STEPS = ["Count", "Check differences", "Sign off", "Stock updated"];

/** Where the count is, start to finish. The first two steps are open to the counter at any time. */
function Steps({ at, onPick }: { at: number; onPick?: (step: number) => void }) {
  return (
    <ol className="mb-5 grid grid-cols-4 gap-1.5">
      {STEPS.map((label, i) => {
        const pick = onPick && i < 2 ? () => onPick(i) : undefined;
        return (
          <li key={label}>
            <button
              type="button"
              disabled={!pick}
              onClick={pick}
              aria-current={i === at ? "step" : undefined}
              className={cn("w-full rounded-md px-1 pb-1 text-left enabled:hover:bg-muted", i === at ? "text-foreground" : "text-muted-foreground")}
            >
              <span className={cn("mb-1.5 block h-1.5 rounded-full", i < at ? "bg-emerald-600" : i === at ? "bg-primary" : "bg-muted")} />
              <span className={cn("flex items-center gap-1 text-xs sm:text-sm", i === at && "font-semibold")}>
                {i < at && <Check className="size-3.5 shrink-0 text-emerald-600" />}
                {label}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export function CountSession({ id }: { id: number }) {
  const router = useRouter();
  const { base, store, practice } = useCountEnv();
  const [count, setCount] = useState<StockCount | null | undefined>(undefined);
  const [lines, setLines] = useState<StockCountLine[]>([]);
  const [iCounted, setICounted] = useState(false);
  const [cur, setCur] = useState(0);
  const [view, setView] = useState<"count" | "check">("count");
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  /** How many parts changed, once this person signed the count off here. */
  const [adjusted, setAdjusted] = useState<number | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [busy, setBusy] = useState(false);

  const fail = useCallback((e: unknown) => setToast({ msg: errMsg(e), ok: false }), []);

  const load = useCallback(async () => {
    const r = await store.get(id);
    setCount(r?.count ?? null);
    setLines(r?.lines ?? []);
    setICounted(r?.iCounted ?? false);
    return r?.lines ?? [];
  }, [id, store]);

  useEffect(() => {
    load()
      .then((list) => {
        // pick up where the count was left
        const first = list.findIndex((l) => l.counted_qty === null);
        setCur(first === -1 ? 0 : first);
        if (list.length && first === -1) setView("check");
      })
      .catch((e) => {
        fail(e);
        setCount(null);
      });
  }, [load, fail]);

  // two people can count one batch: show each other's numbers as they are saved
  useEffect(
    () =>
      store.watch(
        id,
        (n) => setLines((prev) => prev.map((l) => (l.id === n.id ? { ...n, part: l.part } : l))),
        () => load().catch(fail),
      ),
    [id, store, load, fail],
  );

  /** Shows the change at once, and puts the line back if saving fails. */
  const change = useCallback(
    async (line: StockCountLine, next: Partial<StockCountLine>, save: () => Promise<void>) => {
      const put = (l: StockCountLine) => setLines((prev) => prev.map((x) => (x.id === l.id ? l : x)));
      const counted = next.counted_qty === undefined ? line.counted_qty : next.counted_qty;
      try {
        put({ ...line, ...next, variance: counted === null ? null : counted - line.system_qty });
        await save();
        return true;
      } catch (e) {
        put(line);
        fail(e);
        return false;
      }
    },
    [fail],
  );
  const saveFirst = (l: StockCountLine, qty: number) =>
    change(l, { counted_qty: qty, first_qty: null, recounted_at: null, reason: null }, () => store.setQty(l.id, qty));
  const saveSecond = (l: StockCountLine, qty: number) =>
    change(l, { counted_qty: qty, first_qty: l.first_qty ?? l.counted_qty, recounted_at: new Date().toISOString(), reason: null }, () => store.recount(l.id, qty));
  const saveReason = (l: StockCountLine, reason: string) => change(l, { reason }, () => store.setReason(l.id, reason));

  /** Runs a step of the whole count, then shows where it stands. */
  async function step(fn: () => Promise<unknown>) {
    try {
      await fn();
      await load();
    } catch (e) {
      fail(e);
    }
  }

  if (count === undefined) return <div className="mx-auto h-64 max-w-5xl animate-pulse rounded-xl bg-muted" />;
  if (count === null)
    return (
      <>
        <Empty title="Count not found" />
        <Toast msg={toast?.msg ?? null} kind="err" onDone={() => setToast(null)} />
      </>
    );

  const done = lines.filter((l) => l.counted_qty !== null).length;
  const open = count.status === "open";
  const submitted = open && !!count.submitted_at;
  const at = count.status === "posted" ? STEPS.length : submitted ? 2 : view === "check" ? 1 : 0;

  return (
    <div className="mx-auto max-w-5xl pb-10">
      <Link href={base} className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Stock count
      </Link>
      <div className="mb-4 min-w-0">
        <h1 className="page-title truncate">{countTitle(count)}</h1>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
          {open ? (
            <span className="inline-flex items-center gap-1 text-amber-700">
              <Lock className="size-3.5" /> {lines.length.toLocaleString()} parts locked
            </span>
          ) : count.status === "posted" ? (
            <span className="inline-flex items-center gap-1 text-emerald-700">
              <CheckCircle2 className="size-3.5" /> Signed off by {count.signer?.full_name ?? "—"} · {fmtDate(count.posted_at, true)}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1">
              <XCircle className="size-3.5" /> Cancelled · {fmtDate(count.cancelled_at, true)}
            </span>
          )}
          <span>
            · {count.submitter ? `counted by ${count.submitter.full_name}, ${fmtDate(count.submitted_at, true)}` : `started by ${count.starter?.full_name ?? "—"}, ${fmtDate(count.created_at, true)}`}
          </span>
        </p>
      </div>

      {count.status !== "cancelled" && <Steps at={at} onPick={open && !submitted ? (i) => setView(i === 0 ? "count" : "check") : undefined} />}

      {open && !submitted && count.return_note && (
        <p className="mb-5 flex items-start gap-2 rounded-lg bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
          <Undo2 className="mt-0.5 size-4 shrink-0" />
          <span>
            <b>Sent back:</b> {count.return_note}
          </span>
        </p>
      )}

      {adjusted !== null && (
        <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={tween("slow")} className="card mb-6 flex flex-col items-center px-6 py-8 text-center">
          <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 300, damping: 18, delay: 0.1 }}>
            <CheckCircle2 className="size-14 text-emerald-600" />
          </motion.span>
          <p className="mt-3 text-lg font-semibold">Count signed off</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {adjusted ? `Stock was updated for ${adjusted} part${adjusted === 1 ? "" : "s"}.` : "Everything matched, so no stock changed."} The parts are unlocked.
          </p>
          <Link href={base} className="btn-secondary mt-5">
            Back to counts
          </Link>
        </motion.div>
      )}

      {!open ? (
        <CountReport lines={lines} />
      ) : submitted ? (
        <SignOff
          count={count}
          lines={lines}
          iCounted={iCounted}
          onPost={() => step(async () => setAdjusted(await store.post(id)))}
          onSendBack={(note) =>
            step(async () => {
              await store.sendBack(id, note);
              setView("check");
            })
          }
        />
      ) : view === "count" ? (
        <>
          <div className="mb-5">
            <div className="mb-1 flex justify-between text-xs tabular-nums text-muted-foreground">
              <span>
                {done.toLocaleString()} of {lines.length.toLocaleString()} counted
              </span>
              <span>{(lines.length - done).toLocaleString()} to go</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <motion.div className="h-full rounded-full bg-primary" animate={{ width: `${lines.length ? (done / lines.length) * 100 : 0}%` }} transition={tween("base")} />
            </div>
          </div>
          {practice && done < lines.length && (
            <button className="mb-4 text-sm font-medium text-primary underline-offset-2 hover:underline" onClick={() => practice.fillRest(id)}>
              Practice shortcut: count the other {lines.length - done} for me
            </button>
          )}
          <Counter lines={lines} cur={cur} setCur={setCur} save={saveFirst} onAllCounted={() => setView("check")} />
        </>
      ) : (
        <Differences
          lines={lines}
          onCount={(i) => {
            setCur(i);
            setView("count");
          }}
          onRecount={saveSecond}
          onReason={saveReason}
          onSubmit={() => step(() => store.submit(id))}
          onCancel={() => setCancelling(true)}
        />
      )}

      <Modal open={cancelling} onClose={() => !busy && setCancelling(false)} title="Cancel this count?">
        <p className="text-sm">The parts unlock and no stock changes. The numbers typed so far are not used.</p>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-secondary" onClick={() => setCancelling(false)} disabled={busy}>
            Keep counting
          </button>
          <button
            className="btn-danger"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await store.cancel(id);
                router.push(base);
              } catch (e) {
                fail(e);
                setBusy(false);
                setCancelling(false);
              }
            }}
          >
            {busy && <Loader2 className="size-4 animate-spin" />} Cancel count
          </button>
        </div>
      </Modal>

      <Toast msg={toast?.msg ?? null} kind={toast?.ok === false ? "err" : "ok"} onDone={() => setToast(null)} />
    </div>
  );
}
