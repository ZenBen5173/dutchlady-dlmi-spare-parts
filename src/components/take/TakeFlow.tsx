"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, CheckCircle2, Loader2, PackageOpen, TriangleAlert, Undo2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { AmountStep } from "./AmountStep";
import { FindStep } from "./FindStep";
import { PracticeShelf } from "./PracticeShelf";
import { Scanner } from "./Scanner";
import { ShelfMap, loadShelfMap } from "@/components/store/ShelfMap";
import { useTakeEnv } from "./TakeEnv";
import { PartImage } from "@/components/ui";
import { boxRef, isOnShelf, oldestFirst, readScan, shelvesOf, splitTake, type Box, type Take, type TakePart } from "@/lib/boxes";
import { tween } from "@/lib/motion";
import { cn, errMsg, fmtDate } from "@/lib/utils";

type Step = "find" | "shelf" | "box" | "amount" | "done";
const LABEL: Record<Exclude<Step, "done">, string> = { find: "Find", shelf: "Shelf", box: "Box", amount: "How many" };

/** "Oldest · arrived 13 Nov 2026 · 5 pcs". Stock from before boxes started has no date. */
const boxFacts = (b: Box, unit: string, several: boolean) =>
  [several && "Oldest", b.received_on ? `arrived ${fmtDate(b.received_on)}` : "old stock", `${b.qty_left} ${unit}`].filter(Boolean).join(" · ");

/**
 * Taking stock, start to finish: find it (photo or search), go to its shelf and scan it, scan the oldest box, say how
 * many and why. Nothing is saved before the last button. `start` comes from a label read with the phone's own camera.
 */
export function TakeFlow({ start }: { start?: { box?: string; shelf?: string; part?: number } }) {
  const { store, practice } = useTakeEnv();
  const [step, setStep] = useState<Step>("find");
  const [part, setPart] = useState<TakePart | null>(null);
  /** null: this database has no boxes yet, so the box step is left out */
  const [boxes, setBoxes] = useState<Box[] | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  /** a scanned box that is not the oldest, waiting for a decision */
  const [newer, setNewer] = useState<Box | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [shelf, setShelf] = useState<string | null>(null);
  const [taken, setTaken] = useState<{ take: Take; from: string; left: number } | null>(null);
  /** what was just put back, said once above the amount */
  const [putBack, setPutBack] = useState<string | null>(null);

  const list = oldestFirst(boxes ?? []);
  const oldest = list[0] ?? null;
  // no box step when this part has no boxes to choose from
  const shown = (["find", "shelf", "box", "amount"] as const).filter((s) => s !== "box" || !part || oldest);

  const go = (s: Step) => {
    setProblem(null);
    setPutBack(null);
    setNewer(null);
    setStep(s);
  };
  const reset = () => {
    setPart(null);
    setBoxes(null);
    setBox(null);
    setShelf(null);
    setTaken(null);
    go("find");
  };

  /** The part with fresh stock and boxes, or a reason it can't be taken now. */
  const open = useCallback(
    async (id: number) => {
      const [p, b, lock] = await Promise.all([store.part(id), store.boxes(id), store.lockedBy(id)]);
      if (!p) throw new Error("This part is no longer in the list.");
      if (lock !== null) throw new Error(`This part is being counted (count #${lock}). Try again after the count is signed off.`);
      if (p.qty_unknown) throw new Error("Nobody has counted this part yet. Ask the storekeeper.");
      if (p.qty_on_hand <= 0) throw new Error("There are none left.");
      setPart(p);
      setBoxes(b);
      return b;
    },
    [store],
  );

  async function pick(p: TakePart) {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const b = await open(p.id);
      // already standing at the shelf when its label opened this page
      go(!shelf ? "shelf" : b?.length ? "box" : "amount");
    } catch (e) {
      setProblem(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  // a label read with the phone's own camera opens this page at the right place
  useEffect(loadShelfMap, []);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (start?.shelf) setShelf(start.shelf);
    if (start?.part) {
      // chosen on another page (the 3D store room): straight to its shelf
      setBusy(true);
      open(start.part)
        .then(() => setStep("shelf"))
        .catch((e) => setProblem(errMsg(e)))
        .finally(() => setBusy(false));
      return;
    }
    const s = start?.box ? readScan(start.box) : null;
    if (s?.kind !== "box") return;
    setBusy(true);
    (async () => {
      const b = await store.box(s.id);
      if (!b) throw new Error(`Box ${boxRef(s.id)} is not known. Search for the part instead.`);
      if (b.qty_left <= 0) throw new Error(`Box ${boxRef(s.id)} is empty.`);
      const all = oldestFirst((await open(b.part_id)) ?? []);
      if (all[0]?.id === b.id) {
        setBox(b);
        setStep("amount");
      } else {
        setNewer(b);
        setStep("box");
      }
    })()
      .catch((e) => setProblem(errMsg(e)))
      .finally(() => setBusy(false));
  }, [start, store, open]);

  function scan(text: string) {
    if (!part) return;
    const s = readScan(text);
    setProblem(null);
    setNewer(null);
    if (s.kind === "box") {
      const b = list.find((x) => x.id === s.id);
      if (!b) return setProblem(`${boxRef(s.id)} is empty or holds another part.`);
      if (oldest && b.id !== oldest.id) {
        setStep("box");
        return setNewer(b);
      }
      setBox(b);
      return go("amount");
    }
    const said = s.kind === "shelf" ? s.bin : s.text;
    if (isOnShelf(part.bin, said)) {
      if (step === "shelf") return go(oldest ? "box" : "amount");
      return setProblem("That is the shelf label. Scan the label on the box.");
    }
    if (s.kind === "shelf") return setProblem(`That is shelf ${said}. Go to ${shelvesOf(part.bin).join(" or ") || "the storekeeper"}.`);
    setProblem(`That is not a ${step === "shelf" ? "shelf" : "box"} label.`);
  }

  async function take(t: Omit<Take, "part" | "boxId">) {
    if (!part) return;
    setBusy(true);
    setProblem(null);
    setPutBack(null);
    try {
      const done: Take = { ...t, part, boxId: box?.id ?? null };
      await store.take(done);
      const from = splitTake(list, box?.id ?? null, t.qty).map((s) => boxRef(s.box.id)).join(" and ");
      setTaken({ take: done, from, left: part.qty_on_hand - t.qty });
      setStep("done");
    } catch (e) {
      setProblem(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  /** Back from the last screen: puts the stock back, then returns to the amount to take it again or leave. */
  async function undo() {
    if (!taken || busy) return;
    const { part: p, qty, boxId } = taken.take;
    setBusy(true);
    setProblem(null);
    try {
      await store.undo(taken.take);
    } catch (e) {
      setProblem(errMsg(e));
      return setBusy(false);
    }
    // it is put back from here on, so nothing below may offer to do it again
    setTaken(null);
    try {
      const now = await open(p.id); // the boxes may have changed
      const same = now?.find((b) => b.id === boxId) ?? null;
      setBox(same);
      go(now?.length && !same ? "box" : "amount");
      setPutBack(`Put back ${qty} ${p.unit}. Nothing is taken.`);
    } catch {
      reset();
    } finally {
      setBusy(false);
    }
  }

  const at = step === "done" ? shown.length : (shown as readonly Step[]).indexOf(step);
  const back = () => (at <= 1 ? reset() : go(shown[at - 1]));

  return (
    <div className="mx-auto max-w-xl pb-6">
      <div className="mb-4 flex min-h-11 items-center gap-1">
        {step !== "find" && (
          <button
            type="button"
            onClick={step === "done" ? undo : back}
            disabled={busy}
            aria-label={step === "done" ? "Undo, put it back" : "Back"}
            title={step === "done" ? "Undo, put it back" : undefined}
            className="-ml-2 grid size-11 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
          >
            {step !== "done" ? <ArrowLeft className="size-5" /> : busy ? <Loader2 className="size-5 animate-spin" /> : <Undo2 className="size-5" />}
          </button>
        )}
        <h1 className="page-title">Take stock</h1>
        {busy && step === "find" && <Loader2 className="ml-2 size-5 animate-spin text-muted-foreground" />}
      </div>

      <ol className="mb-5 grid auto-cols-fr grid-flow-col gap-1.5" aria-label="Steps">
        {shown.map((s, i) => (
          <li key={s} aria-current={i === at ? "step" : undefined} className={cn("text-xs", i === at ? "font-semibold" : "text-muted-foreground")}>
            <span className="mb-1.5 block h-1.5 overflow-hidden rounded-full bg-muted">
              <motion.span className={cn("block h-full rounded-full", i < at ? "bg-emerald-600" : "bg-primary")} initial={false} animate={{ width: i <= at ? "100%" : "0%" }} transition={tween("base")} />
            </span>
            <span className="flex items-center gap-1">
              {i < at && <Check className="size-3.5 text-emerald-600" />}
              {LABEL[s]}
            </span>
          </li>
        ))}
      </ol>

      {part && step !== "find" && step !== "done" && (
        <div className="mb-5 flex items-center gap-3">
          <PartImage path={part.image_path} className="size-14" />
          <div className="min-w-0">
            <p className="line-clamp-2 font-semibold">{part.description ?? part.code}</p>
            <p className="truncate text-sm text-muted-foreground">
              {part.code} · {part.qty_on_hand} {part.unit}
            </p>
          </div>
        </div>
      )}

      {putBack && (
        <p role="status" className="mb-4 flex items-start gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          <Check className="mt-0.5 size-4 shrink-0" /> {putBack}
        </p>
      )}

      {problem && (
        <motion.p key={problem} role="alert" initial={{ x: -6 }} animate={{ x: 0 }} transition={{ type: "spring", stiffness: 600, damping: 12 }} className="mb-4 flex items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" /> {problem}
        </motion.p>
      )}

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={step} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16, transition: { duration: 0.12 } }} transition={tween("base")}>
          {step === "find" && <FindStep shelf={shelf} onPick={pick} />}

          {step === "shelf" && part && (
            <>
              <ShelfMap bin={part.bin} />
              {practice && <PracticeShelf shelf={part.bin!} boxes={[]} onScan={scan} />}
              <Scanner label="Scan the shelf label" placeholder="or type it, e.g. A1-3" onScan={scan} />
              <Skip onClick={() => go(oldest ? "box" : "amount")}>{part.bin ? "The label is missing" : "I have found it"}</Skip>
            </>
          )}

          {step === "box" && part && oldest && (
            <>
              <Where icon={PackageOpen} title="Take from box" big={boxRef(oldest.id)} small={boxFacts(oldest, part.unit, list.length > 1)} />
              {newer && (
                <div role="alert" className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
                  <p className="font-semibold">
                    {boxRef(newer.id)} is newer. Use up {boxRef(oldest.id)} first.
                  </p>
                  <button
                    type="button"
                    className="mt-1 min-h-11 font-medium underline underline-offset-2"
                    onClick={() => {
                      setBox(newer);
                      go("amount");
                    }}
                  >
                    Take from {boxRef(newer.id)} anyway
                  </button>
                </div>
              )}
              {practice && <PracticeShelf shelf={part.bin!} boxes={list} onScan={scan} />}
              <Scanner label="Scan the box label" placeholder="or type it, e.g. BX-0012" onScan={scan} />
              <Skip
                onClick={() => {
                  setBox(null);
                  go("amount");
                }}
              >
                The label is missing
              </Skip>
            </>
          )}

          {step === "amount" && part && <AmountStep part={part} boxes={list} box={box} busy={busy} onTake={take} />}

          {step === "done" && part && taken && (
            <div className="card flex flex-col items-center px-6 py-10 text-center" role="status">
              <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 300, damping: 18, delay: 0.1 }}>
                <CheckCircle2 className="size-16 text-emerald-600" />
              </motion.span>
              <p className="mt-4 section-title">
                {taken.take.qty} × {part.description ?? part.code}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {taken.from && `From ${taken.from}. `}
                {taken.left ? `${taken.left} ${part.unit} left.` : "That was the last one."}
              </p>
              <button type="button" className="btn-primary mt-6 h-12 px-6 text-base" onClick={reset} autoFocus>
                Take more stock
              </button>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/** The one thing to walk to, readable at arm's length. */
function Where({ icon: Icon, title, big, small }: { icon: React.ElementType; title: string; big: string; small?: string }) {
  return (
    <div className="mb-5 rounded-2xl bg-primary/8 px-5 py-6 text-center">
      <p className="flex items-center justify-center gap-1.5 text-sm font-medium text-muted-foreground">
        <Icon className="size-4" /> {title}
      </p>
      <p className={cn("mt-1 figure-lg", big.length > 10 && "text-2xl")}>{big}</p>
      {small && <p className="mt-2 text-sm text-muted-foreground">{small}</p>}
    </div>
  );
}

function Skip({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="mx-auto mt-3 block min-h-11 px-3 text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
      {children}
    </button>
  );
}
