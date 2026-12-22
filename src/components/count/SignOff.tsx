"use client";
import { useState } from "react";
import { Check, Hourglass, Loader2, Undo2 } from "lucide-react";
import { useCountEnv } from "./CountEnv";
import { CountRing, FirstNumbers } from "./Differences";
import { LineRow } from "./LineRow";
import { Modal } from "@/components/ui";
import { isDiff, signed, type StockCount, type StockCountLine } from "@/lib/counts";
import { fmtDate } from "@/lib/utils";

/** A finished count waiting for someone who did not count in it. */
export function SignOff({
  count,
  lines,
  iCounted,
  onPost,
  onSendBack,
}: {
  count: StockCount;
  lines: StockCountLine[];
  iCounted: boolean;
  onPost: () => Promise<void>;
  onSendBack: (note: string | null) => Promise<void>;
}) {
  const { me } = useCountEnv();
  const [busy, setBusy] = useState(false);
  const [back, setBack] = useState(false);
  const [note, setNote] = useState("");

  const diffs = lines.filter(isDiff);
  const fresh = lines.filter((l) => l.system_unknown);
  const up = diffs.reduce((s, l) => s + Math.max(0, l.variance ?? 0), 0);
  const down = diffs.reduce((s, l) => s + Math.min(0, l.variance ?? 0), 0);
  const counter = count.submitter?.full_name ?? "the counter";

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    await fn();
    setBusy(false);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
      <div className="space-y-6">
        <section>
          <h2 className="section-title mb-2">What will change</h2>
          {diffs.length === 0 ? (
            <p className="card px-4 py-6 text-center text-sm text-muted-foreground">Every number matches the system.</p>
          ) : (
            <ul className="card divide-y divide-border">
              {diffs.map((l) => (
                <LineRow
                  key={l.id}
                  line={l}
                  note={[l.first_qty !== null && `Counted twice: ${l.first_qty}, then ${l.counted_qty}`, l.reason].filter(Boolean).join(" · ") || undefined}
                />
              ))}
            </ul>
          )}
        </section>
        <FirstNumbers lines={fresh} />
      </div>

      <aside className="lg:sticky lg:top-4 lg:self-start">
        <div className="card p-5">
          <CountRing lines={lines} />
          {diffs.length > 0 && (
            <p className="mt-3 text-center text-sm tabular-nums text-muted-foreground">
              {[up > 0 && signed(up), down < 0 && signed(down)].filter(Boolean).join(" and ")} pieces
            </p>
          )}

          {iCounted ? (
            <div className="mt-5 border-t border-border pt-5 text-center">
              <Hourglass className="mx-auto size-8 text-amber-600" />
              <p className="mt-2 font-semibold">Waiting for a second person</p>
              <p className="mt-1 text-sm text-muted-foreground">You counted these parts, so another storekeeper or an admin has to sign.</p>
              <button className="btn-secondary mt-4 w-full" disabled={busy} onClick={() => run(() => onSendBack(null))}>
                <Undo2 className="size-4" /> Take it back to change a number
              </button>
            </div>
          ) : (
            <div className="mt-5 space-y-3 border-t border-border pt-5">
              {/* a paper count sheet's signature lines */}
              {[
                ["Counted by", counter, count.submitted_at],
                ["You sign as", me, new Date().toISOString()],
              ].map(([role, name, at]) => (
                <div key={role}>
                  <p className="truncate font-[cursive] text-2xl leading-tight text-foreground/90">{name}</p>
                  <div className="mt-1 flex justify-between border-t border-foreground/30 pt-1 text-[11px] text-muted-foreground">
                    <span>{role}</span>
                    <span>{fmtDate(at)}</span>
                  </div>
                </div>
              ))}
              <button className="btn-primary w-full py-3" disabled={busy} onClick={() => run(onPost)}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Sign off and update stock
              </button>
              <button className="btn-secondary w-full" disabled={busy} onClick={() => setBack(true)}>
                <Undo2 className="size-4" /> Send back
              </button>
            </div>
          )}
        </div>
      </aside>

      <Modal open={back} onClose={() => !busy && setBack(false)} title={`Send back to ${counter}?`}>
        <label className="label" htmlFor="back-note">
          What should they check?
        </label>
        <textarea id="back-note" className="input min-h-20" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-secondary" onClick={() => setBack(false)} disabled={busy}>
            Keep it here
          </button>
          <button
            className="btn-primary"
            disabled={busy || !note.trim()}
            onClick={() =>
              run(async () => {
                await onSendBack(note.trim());
                setBack(false);
              })
            }
          >
            Send back
          </button>
        </div>
      </Modal>
    </div>
  );
}
