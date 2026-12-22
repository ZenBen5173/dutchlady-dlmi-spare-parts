"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUp, Loader2, Mic, ShoppingCart, Sparkle, Square, X } from "lucide-react";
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

const EXAMPLES = ["What is out of stock?", "How many bearing left?", "Took 2 o-ring for A3S", "Order 5 bearing", "Show late deliveries"];
/** The pages only some roles can open (the same rules as the menu). */
const ROLES: Record<string, Parameters<ReturnType<typeof useApp>["can"]>> = {
  "/count": ["storekeeper", "admin"],
  "/planning": ["storekeeper", "buyer", "admin"],
  "/admin/suppliers": ["buyer", "admin"],
  "/admin/users": ["admin"],
  "/admin/settings": ["admin"],
};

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
  const input = useRef<HTMLInputElement>(null);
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
      if (c.href.startsWith("#")) return document.querySelector(c.href)?.scrollIntoView({ behavior: "smooth", block: "start" });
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

  const speech = useSpeech({
    onWords: setText,
    onDone: (t) => {
      setText(t);
      run(t);
    },
  });

  return (
    <section aria-label="Command bar">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run();
        }}
        className={cn(
          "flex items-center gap-2 rounded-2xl border border-input bg-card py-2 pr-2 pl-4 shadow-[var(--shadow-card-lg)] transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-4 focus-within:ring-ring/20",
          speech.listening && "border-red-300 ring-4 ring-red-200/50",
        )}
      >
        <Sparkle className="size-5 shrink-0 text-brand-600" aria-hidden />
        <input
          ref={input}
          value={text}
          readOnly={speech.listening}
          onChange={(e) => {
            setText(e.target.value);
            setAnswer(null);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            setText("");
            setAnswer(null);
          }}
          aria-label="Tell the system what you need"
          placeholder={speech.listening ? "Listening…" : "Type what you need"}
          autoComplete="off"
          enterKeyHint="go"
          className="h-10 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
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
          <p className="text-muted-foreground">It follows fixed rules and is not a chat AI, so short and direct works best.</p>
        </HelpPopover>
        {speech.supported && (
          <button
            type="button"
            onClick={speech.listening ? speech.stop : speech.start}
            disabled={busy}
            aria-label={speech.listening ? "Stop listening" : "Speak"}
            className={cn("grid size-10 shrink-0 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground", speech.listening && "text-red-600")}
          >
            {speech.listening ? <Square className="size-4 fill-current" /> : <Mic className="size-5" />}
          </button>
        )}
        <button className="btn-primary size-10 shrink-0 rounded-xl p-0" disabled={!next || busy || speech.listening} aria-label={next ?? "Go"}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-5" />}
        </button>
      </form>

      {speech.error && <p className="mt-2 px-1 text-sm text-red-600">{speech.error}</p>}

      {answer ? (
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
      ) : next ? (
        <p className="mt-2.5 flex h-8 items-center gap-2 px-1 text-sm text-muted-foreground">
          <kbd className="rounded-md border border-border bg-card px-1.5 py-0.5 font-sans text-xs">Enter</kbd> <span className="truncate">{next}</span>
        </p>
      ) : (
        <div className="-mx-4 mt-2.5 flex gap-1.5 overflow-x-auto px-4 no-native-scrollbar md:mx-0 md:flex-wrap md:px-0">
          {EXAMPLES.map((x) => (
            <button
              key={x}
              type="button"
              onClick={() => {
                setText(x);
                input.current?.focus();
              }}
              className="h-8 shrink-0 rounded-full px-3 text-sm whitespace-nowrap text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {x}
            </button>
          ))}
        </div>
      )}

      <NewOrderModal open={!!draft} onClose={() => setDraft(null)} lines={draft ?? undefined} />
    </section>
  );
}
