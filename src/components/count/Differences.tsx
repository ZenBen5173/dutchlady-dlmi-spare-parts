"use client";
import { useState } from "react";
import { CheckCircle2, ChevronRight, Loader2, PenLine, RotateCcw, Send } from "lucide-react";
import { LineRow } from "./LineRow";
import { SecondCount } from "./SecondCount";
import { HelpPopover } from "@/components/ui/help-popover";
import { SheenRing } from "@/components/ui/sheen-ring";
import { TONE_TINT } from "@/components/ui/status-badge";
import { BIG_DIFF, isDiff, todo, type StockCountLine } from "@/lib/counts";

/** Longest list shown at once: early in a whole store count nearly every part is still to count. */
const SHOW = 30;

export function CountRing({ lines }: { lines: StockCountLine[] }) {
  const counted = lines.filter((l) => l.counted_qty !== null);
  const fresh = counted.filter((l) => l.system_unknown).length;
  const diffs = counted.filter(isDiff).length;
  return (
    <SheenRing
      caption={lines.length === 1 ? "part" : "parts"}
      size={148}
      segments={[
        { label: "Match the system", value: counted.length - fresh - diffs, tint: TONE_TINT.green },
        { label: "Different", value: diffs, tint: TONE_TINT.red },
        ...(fresh ? [{ label: "Had no number before", value: fresh, tint: "var(--primary)" }] : []),
        ...(counted.length < lines.length ? [{ label: "Not counted", value: lines.length - counted.length, tint: TONE_TINT.grey }] : []),
      ]}
    />
  );
}

/** The counter's last step: only what differs, big differences counted again, then on to a second person. */
export function Differences({
  lines,
  onCount,
  onRecount,
  onReason,
  onSubmit,
  onCancel,
}: {
  lines: StockCountLine[];
  onCount: (i: number) => void;
  onRecount: (line: StockCountLine, qty: number) => Promise<boolean>;
  onReason: (line: StockCountLine, reason: string) => Promise<boolean>;
  onSubmit: () => Promise<void>;
  onCancel: () => void;
}) {
  const [againId, setAgainId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const missing = lines.map((l, i) => ({ l, i })).filter(({ l }) => l.counted_qty === null);
  const recount = lines.filter((l) => todo(l) === "recount");
  const diffs = lines.filter((l) => isDiff(l) && todo(l) !== "recount");
  const noReason = diffs.filter((l) => todo(l) === "reason");
  const fresh = lines.filter((l) => l.system_unknown && l.counted_qty !== null);
  const ready = !missing.length && !recount.length && !noReason.length;

  const next = missing.length
    ? `Count the last ${missing.length} part${missing.length === 1 ? "" : "s"} first.`
    : recount.length
      ? `Count ${recount.length} part${recount.length === 1 ? "" : "s"} again first.`
      : noReason.length
        ? `Give a reason for ${noReason.length} part${noReason.length === 1 ? "" : "s"} first.`
        : null;

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
      <div className="space-y-6">
        {recount.length > 0 && (
          <section>
            <h2 className="section-title mb-2 flex items-center gap-2">
              Count again
              <HelpPopover label="Why count these again?">
                <p>
                  These numbers are far from the system: {BIG_DIFF.pieces} or more pieces and at least {BIG_DIFF.percent}% off, or worth RM {BIG_DIFF.value} or more.
                </p>
                <p>The system number is still hidden, so the second count is as honest as the first.</p>
              </HelpPopover>
            </h2>
            <ul className="card divide-y divide-border border-amber-300">
              {recount.map((l) => (
                <LineRow
                  key={l.id}
                  line={l}
                  hideNumbers
                  action={
                    <button className="btn-primary" onClick={() => setAgainId(l.id)}>
                      <RotateCcw className="size-4" /> Count again
                    </button>
                  }
                />
              ))}
            </ul>
          </section>
        )}

        {missing.length > 0 && (
          <section>
            <h2 className="section-title mb-2">Still to count</h2>
            <ul className="card divide-y divide-border">
              {missing.slice(0, SHOW).map(({ l, i }) => (
                <li key={l.id}>
                  <button onClick={() => onCount(i)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-muted">
                    <span className="w-14 shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">{l.part.bin ?? "—"}</span>
                    <span className="min-w-0 flex-1 truncate">{l.part.description ?? l.part.code}</span>
                    <span className="flex items-center text-xs font-medium text-primary">
                      Count <ChevronRight className="size-4" />
                    </span>
                  </button>
                </li>
              ))}
              {missing.length > SHOW && <li className="px-4 py-2.5 text-sm text-muted-foreground">and {(missing.length - SHOW).toLocaleString()} more</li>}
            </ul>
          </section>
        )}

        <section>
          <h2 className="section-title mb-2">Differences</h2>
          {diffs.length === 0 ? (
            <p className="card px-4 py-6 text-center text-sm text-muted-foreground">{recount.length ? "None besides the parts to count again." : "No differences so far."}</p>
          ) : (
            <ul className="card divide-y divide-border">
              {diffs.map((l) => (
                <LineRow
                  key={l.id}
                  line={l}
                  note={[l.first_qty !== null && `First count ${l.first_qty}`, l.reason].filter(Boolean).join(" · ") || undefined}
                  action={
                    todo(l) === "reason" ? (
                      <button className="btn-primary" onClick={() => setAgainId(l.id)}>
                        Give a reason
                      </button>
                    ) : (
                      <button onClick={() => setAgainId(l.id)} className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground" title="Count again" aria-label="Count again">
                        <PenLine className="size-4" />
                      </button>
                    )
                  }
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
          <button
            className="btn-primary mt-5 w-full py-3"
            disabled={!ready || busy}
            onClick={async () => {
              setBusy(true);
              await onSubmit();
              setBusy(false);
            }}
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Send for sign-off
          </button>
          <p className={`mt-2 text-center text-xs ${next ? "text-amber-700" : "text-muted-foreground"}`}>{next ?? "A second person checks it. Stock changes after they sign."}</p>
          <button className="mx-auto mt-4 block text-sm text-muted-foreground underline-offset-2 hover:text-red-600 hover:underline" onClick={onCancel}>
            Cancel this count
          </button>
        </div>
      </aside>

      <SecondCount line={lines.find((l) => l.id === againId) ?? null} onClose={() => setAgainId(null)} onRecount={onRecount} onReason={onReason} />
    </div>
  );
}

/** Parts whose quantity was unknown: this count gives them their first real number. */
export function FirstNumbers({ lines }: { lines: StockCountLine[] }) {
  if (!lines.length) return null;
  return (
    <details className="card group">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium">
        <CheckCircle2 className="size-4 text-primary" />
        <span className="flex-1">
          {lines.length} part{lines.length === 1 ? "" : "s"} had no number before
        </span>
        <ChevronRight className="size-4 transition-transform group-open:rotate-90" />
      </summary>
      <ul className="divide-y divide-border border-t border-border">
        {lines.map((l) => (
          <LineRow key={l.id} line={l} />
        ))}
      </ul>
    </details>
  );
}
