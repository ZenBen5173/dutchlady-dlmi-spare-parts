"use client";
import { useEffect, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { NumberPad } from "./NumberPad";
import { LineRow } from "./LineRow";
import { Modal, PartImage } from "@/components/ui";
import { shelvesOf } from "@/lib/boxes";
import { REASONS, todo, type StockCountLine } from "@/lib/counts";
import { cn } from "@/lib/utils";

/**
 * Counting a part again. The number is typed without seeing the system's, and if it is still far off, the numbers
 * are shown and a reason is asked.
 */
export function SecondCount({
  line,
  onClose,
  onRecount,
  onReason,
}: {
  line: StockCountLine | null;
  onClose: () => void;
  onRecount: (line: StockCountLine, qty: number) => Promise<boolean>;
  onReason: (line: StockCountLine, reason: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState("");
  const [other, setOther] = useState("");
  const [busy, setBusy] = useState(false);
  // counted in this dialog, or before it opened: then only the reason is missing
  const [counted, setCounted] = useState(false);

  useEffect(() => {
    setDraft("");
    setOther(line?.reason && !REASONS.includes(line.reason) ? line.reason : "");
    setCounted(!!line && todo(line) === "reason");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [line?.id]);

  if (!line) return null;
  const p = line.part;
  const places = shelvesOf(p.bin).length;

  async function saveCount() {
    if (!line || draft === "" || busy) return;
    setBusy(true);
    const ok = await onRecount(line, Number(draft));
    setBusy(false);
    if (ok) setCounted(true);
  }
  async function saveReason(reason: string) {
    if (!line || !reason.trim() || busy) return;
    setBusy(true);
    const ok = await onReason(line, reason.trim());
    setBusy(false);
    if (ok) onClose();
  }

  if (!counted)
    return (
      <Modal open onClose={onClose} title="Count it again">
        <div className="mb-5 flex items-center gap-3">
          <PartImage path={p.image_path} className="size-16 rounded-xl" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium leading-snug">{p.description ?? p.code}</span>
            <span className="text-sm text-muted-foreground">
              {places > 1 ? "Bins" : "Bin"} <b className="text-foreground">{p.bin ?? "—"}</b> · {p.code}
            </span>
          </span>
        </div>
        {places > 1 && <p className="mb-3 text-center text-sm font-medium">Count all {places} bins and enter the total.</p>}
        <NumberPad part={p} value={draft} onChange={setDraft} onEnter={saveCount} />
        <button className="btn-primary mt-5 w-full py-3" disabled={draft === "" || busy} onClick={saveCount}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Save second count
        </button>
      </Modal>
    );

  const needsReason = todo(line) !== null;
  return (
    <Modal open onClose={onClose} title={needsReason ? "Why is it different?" : "Second count saved"}>
      <ul className="-mx-4 mb-3">
        <LineRow line={line} note={line.first_qty === null ? undefined : `First count ${line.first_qty}, second count ${line.counted_qty}`} />
      </ul>
      {needsReason ? (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            {REASONS.map((r) => (
              <button
                key={r}
                disabled={busy}
                onClick={() => saveReason(r)}
                className="rounded-lg border border-border px-3 py-2.5 text-left text-sm font-medium transition-colors hover:border-primary/60 hover:bg-primary/5 disabled:opacity-50"
              >
                {r}
              </button>
            ))}
          </div>
          <form
            className={cn("mt-3 flex gap-2")}
            onSubmit={(e) => {
              e.preventDefault();
              saveReason(other);
            }}
          >
            <input className="input" placeholder="Another reason" aria-label="Another reason" value={other} onChange={(e) => setOther(e.target.value)} maxLength={200} />
            <button className="btn-secondary" disabled={!other.trim() || busy}>
              Save
            </button>
          </form>
        </>
      ) : (
        <button className="btn-primary w-full" onClick={onClose}>
          Done
        </button>
      )}
    </Modal>
  );
}
