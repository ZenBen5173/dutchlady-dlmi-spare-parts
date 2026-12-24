"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUp, Loader2, Mic, ShoppingCart, Square, X } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { NewOrderModal, type DraftLine } from "@/components/orders/NewOrderModal";
import { PartImage, StatusChip } from "@/components/ui";
import { HelpPopover } from "@/components/ui/help-popover";
import { partsHref, parseCommand, type Command } from "@/lib/command";
import { partIsClear } from "@/lib/partMatch";
import { sendToQuickLog } from "@/lib/quickLogBus";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Part } from "@/lib/types";
import { useSpeech } from "@/lib/useSpeech";
import { cn, errMsg } from "@/lib/utils";

type Hit = Pick<Part, "id" | "code" | "description" | "qty_on_hand" | "qty_unknown" | "stock_status" | "unit" | "bin" | "image_path" | "machine_id" | "supplier_id" | "restock_qty">;
type Answer = { text: string; hits: Hit[]; query?: string; /** picking a part for an order of this many */ orderQty?: number | null; bad?: boolean };

/** The pages only some roles can open (the same rules as the menu). */
const ROLES: Record<string, Parameters<ReturnType<typeof useApp>["can"]>> = {
  "/count": ["storekeeper", "admin"],
  "/labels": ["storekeeper", "admin"],
  "/planning": ["storekeeper", "buyer", "admin"],
  "/admin/suppliers": ["buyer", "admin"],
  "/admin/users": ["admin"],
  "/admin/settings": ["admin"],
};

// only Home needs the shader, and the box is usable before it arrives
const MetalRim = dynamic(() => import("@/components/ui/metal-rim"), { ssr: false });

/** False with reduced motion or without WebGL 2, where the box keeps its plain rim. */
function useRim() {
  const [rim, setRim] = useState(false);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const gl = document.createElement("canvas").getContext("webgl2");
    setRim(!!gl);
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  }, []);
  return rim;
}

const VoiceBars = () => (
  <span className="flex h-4 items-center gap-0.5" aria-hidden>
    {[0, 1, 2, 3, 4].map((i) => (
      <span key={i} className="h-full w-[3px] animate-[voice-bar_900ms_ease-in-out_infinite] rounded-full bg-current" style={{ animationDelay: `${(i * 170) % 500}ms` }} />
    ))}
  </span>
);

/** What Enter will do with the words typed so far. */
function preview(c: Command | null) {
  if (!c) return null;
  if (c.kind === "log") return "Log this in Quick log";
  if (c.kind === "order") return "Start a restock order";
  if (c.kind === "go") return `Open ${c.label}`;
  if (c.kind === "list") return `Show ${c.label.charAt(0).toLowerCase()}${c.label.slice(1)}`;
  return `Look up “${c.query}”`;
}

async function lookUp(query: string): Promise<{ hits: Hit[]; clear: boolean }> {
  const sb = supabaseBrowser();
  const { data, error } = await sb.rpc("search_parts_fuzzy", { q: query, lim: 5 });
  if (error) throw error;
  const found = (data ?? []) as { id: number; code: string; score: number }[];
  if (!found.length) return { hits: [], clear: false };
  const full = await sb
    .from("parts")
    .select("id, code, description, qty_on_hand, qty_unknown, stock_status, unit, bin, image_path, machine_id, supplier_id, restock_qty")
    .in("id", found.map((f) => f.id));
  if (full.error) throw full.error;
  const byId = new Map((full.data as Hit[]).map((p) => [p.id, p]));
  return { hits: found.map((f) => byId.get(f.id)).filter((p): p is Hit => !!p), clear: partIsClear(query, found) };
}

const nameOf = (p: Hit) => p.description ?? p.code;
const draftLine = (p: Hit, qty: number | null | undefined): DraftLine => ({ part: p, qty: qty ?? Math.max(1, p.restock_qty) });

/**
 * One box for the whole system: log a take or return, start an order, open a page, filter the parts list or look a part
 * up. It says what Enter will do before it is pressed. Nothing is saved from here: logs are confirmed in Quick log and
 * orders in their own form.
 */
export function CommandBar() {
  const { machines, stations, machineName, can } = useApp();
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [draft, setDraft] = useState<DraftLine[] | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const rim = useRim();
  const canOrder = can("storekeeper", "buyer", "admin");
  const next = preview(parseCommand(text, machines, stations));

  // "/" jumps to the bar, unless something is being typed elsewhere
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable=true], [role=dialog]")) return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function run(said = text) {
    const c = parseCommand(said, machines, stations);
    if (!c || busy) return;
    setAnswer(null);
    if (c.kind === "log") {
      setText("");
      return sendToQuickLog(c.text);
    }
    if (c.kind === "go" || c.kind === "list") {
      const roles = ROLES[c.href];
      if (roles && !can(...roles)) return setAnswer({ text: `Your account can't open ${c.label}.`, hits: [], bad: true });
      return router.push(c.href);
    }
    if (c.kind === "order" && !canOrder) return setAnswer({ text: "Only a storekeeper, buyer or admin can start an order.", hits: [], bad: true });

    setBusy(true);
    try {
      if (c.kind === "find") {
        const { hits, clear } = await lookUp(c.query);
        const top = hits[0];
        if (!top) setAnswer({ text: `No part matches “${c.query}”. Try the code on the label or fewer words.`, hits: [], bad: true });
        else if (clear)
          setAnswer({
            text: `${top.qty_unknown ? "The quantity is not known for" : top.qty_on_hand === 0 ? "None left of" : `${top.qty_on_hand} ${top.unit} left of`} ${nameOf(top)}${top.bin ? `, bin ${top.bin}` : ""}.`,
            hits: [top],
            query: c.query,
          });
        else setAnswer({ text: `Closest matches for “${c.query}”`, hits, query: c.query });
        return;
      }
      const found = await Promise.all(c.lines.map(async (l) => ({ ...l, ...(await lookUp(l.query)) })));
      const sure = found.filter((f) => f.clear);
      const unsure = found.filter((f) => !f.clear);
      if (found.length === 1 && unsure.length) {
        const f = found[0];
        setAnswer(
          f.hits.length
            ? { text: `Which “${f.query}” do you want to order?`, hits: f.hits, orderQty: f.qty }
            : { text: `No part matches “${f.query}”. Try the code on the label or fewer words.`, hits: [], bad: true },
        );
        return;
      }
      if (unsure.length)
        setAnswer({ text: `Not sure which part ${unsure.map((f) => `“${f.query}”`).join(" and ")} is, so it is not on the order. Add it in the form.`, hits: [], bad: true });
      // the same part named twice is one line
      const lines = new Map<number, DraftLine>();
      for (const f of sure) if (!lines.has(f.hits[0].id)) lines.set(f.hits[0].id, draftLine(f.hits[0], f.qty));
      setDraft([...lines.values()]);
    } catch (e) {
      setAnswer({ text: `That did not work: ${errMsg(e)}`, hits: [], bad: true });
    } finally {
      setBusy(false);
    }
  }

  // the words said go in after anything already typed, and wait there to be read or corrected before Enter
  const typed = useRef("");
  const speech = useSpeech({
    keepListening: true,
    onWords: (t) => setText([typed.current, t].filter(Boolean).join(" ")),
    onDone: () => input.current?.focus(),
  });
  function listen() {
    typed.current = text.trim();
    setAnswer(null);
    speech.start();
  }

  return (
    <section aria-label="Command bar">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run();
        }}
        onClick={(e) => {
          if (e.target instanceof HTMLElement && !e.target.closest("button, a")) input.current?.focus();
        }}
        className={cn(
          "relative overflow-hidden rounded-3xl bg-brand-200 p-1 shadow-[0_12px_48px_-12px_color-mix(in_oklab,var(--primary)_45%,transparent)] transition-shadow duration-300",
          "focus-within:shadow-[0_16px_64px_-10px_color-mix(in_oklab,var(--primary)_65%,transparent)]",
        )}
      >
        {rim && <MetalRim speed={speech.listening ? 1.2 : 0.4} />}
        <div className="relative rounded-[1.25rem] bg-card p-3">
          <textarea
            ref={input}
            value={text}
            rows={2}
            readOnly={speech.listening}
            onChange={(e) => {
              setText(e.target.value);
              setAnswer(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (speech.listening) speech.stop();
                else run();
              }
              if (e.key !== "Escape") return;
              if (speech.listening) return speech.stop();
              setText("");
              setAnswer(null);
            }}
            aria-label="Tell the system what you need"
            placeholder={speech.listening ? "Say what you need" : "Type or say what you need"}
            autoComplete="off"
            enterKeyHint="go"
            className="block field-sizing-content max-h-60 min-h-20 w-full resize-none bg-transparent px-2.5 pt-2 text-base leading-7 outline-none placeholder:text-muted-foreground md:min-h-24 md:text-lg"
          />
          <div className="flex h-11 items-center gap-1.5">
            <div className="flex min-w-0 flex-1 items-center gap-2 pl-1 text-sm text-muted-foreground">
              {speech.listening ? (
                <p role="status" className="flex items-center gap-2.5 pl-1.5 font-medium text-red-600">
                  <VoiceBars /> Listening
                </p>
              ) : next ? (
                <p className="flex min-w-0 items-center gap-2 pl-1.5">
                  <kbd className="rounded-md border border-border bg-card px-1.5 py-0.5 font-sans text-xs">Enter</kbd> <span className="truncate">{next}</span>
                </p>
              ) : (
                <HelpPopover label="What can I type here?">
                  <p>
                    <strong>Log</strong>: took 2 o-ring for A3S, or returned 1 sensor. You confirm it in Quick log.
                  </p>
                  <p>
                    <strong>Order</strong>: order 5 bearing. It fills in the quotation form for you to check.
                  </p>
                  <p>
                    <strong>Find</strong>: a part name or code, or how many are left.
                  </p>
                  <p>
                    <strong>Open</strong>: any page, or a list such as low stock for A3S.
                  </p>
                  <p>
                    <strong>Speak</strong>: tap the mic and your words appear in the box. Correct them if needed, then press Enter.
                  </p>
                  <p className="text-muted-foreground">It follows fixed rules and is not a chat AI, so short and direct works best.</p>
                </HelpPopover>
              )}
            </div>
            {speech.supported && (
              <button
                type="button"
                onClick={speech.listening ? speech.stop : listen}
                disabled={busy}
                aria-label={speech.listening ? "Stop listening" : "Speak"}
                className={cn(
                  "grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                  speech.listening && "bg-red-50 text-red-600 hover:bg-red-100 hover:text-red-700",
                )}
              >
                {speech.listening ? <Square className="size-4 fill-current" /> : <Mic className="size-5" />}
              </button>
            )}
            <button className="btn-primary size-11 shrink-0 rounded-full p-0" disabled={!next || busy || speech.listening} aria-label={next ?? "Go"}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-5" />}
            </button>
          </div>
        </div>
      </form>

      {speech.error && !answer && (
        <p role="alert" className="mt-3 text-center text-sm text-red-600">
          {speech.error}
        </p>
      )}

      {answer && (
        <div role="status" className="card mt-3 overflow-hidden">
          <div className="flex items-start gap-3 px-4 py-3">
            <p className={cn("flex-1 text-sm font-medium", answer.bad && "text-amber-800")}>{answer.text}</p>
            <button onClick={() => setAnswer(null)} aria-label="Close" className="-m-1 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
              <X className="size-4" />
            </button>
          </div>
          {answer.hits.length > 0 && (
            <ul className="border-t border-border">
              {answer.hits.map((p) => (
                <li key={p.id} className="flex items-center gap-3 border-b border-border/60 px-4 py-2 last:border-0 hover:bg-muted/50">
                  <PartImage path={p.image_path} className="size-11" />
                  <Link href={`/parts/${p.id}`} className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-sm font-medium">{nameOf(p)}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {[p.code, p.bin && `Bin ${p.bin}`, p.machine_id && machineName(p.machine_id)].filter(Boolean).join(" · ")}
                    </span>
                  </Link>
                  <StatusChip status={p.stock_status} qty={p.qty_on_hand} />
                  {answer.orderQty !== undefined && (
                    <button className="btn-secondary px-2.5 py-1.5" onClick={() => setDraft([draftLine(p, answer.orderQty)])}>
                      <ShoppingCart className="size-4" /> <span className="max-sm:sr-only">Order</span>
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {answer.query && answer.hits.length > 1 && (
            <Link href={partsHref({ q: answer.query })} className="flex items-center gap-1 border-t border-border px-4 py-2.5 text-sm font-medium text-brand-700 hover:bg-muted/50">
              Search the parts list <ArrowRight className="size-4" />
            </Link>
          )}
        </div>
      )}

      <NewOrderModal open={!!draft} onClose={() => setDraft(null)} lines={draft ?? undefined} />
    </section>
  );
}
