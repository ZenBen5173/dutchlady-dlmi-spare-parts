"use client";
import { useEffect, useRef, useState } from "react";
import type { Transition } from "motion/react";
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { Bot, Camera, Check, Loader2, Mic, Send, Square, X } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { PartImage } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import { REASONS, parseChatMulti, parseFollowUp, type ChatDraft } from "@/lib/chatParser";
import { useSpeech } from "@/lib/useSpeech";
import { onQuickLog } from "@/lib/quickLogBus";
import { partIsClear } from "@/lib/partMatch";
import { callName } from "@/lib/greeting";
import { identify } from "@/lib/snap";
import Link from "next/link";
import { cn, errMsg } from "@/lib/utils";

interface Candidate {
  id: number;
  code: string;
  description: string | null;
  qty_on_hand: number;
  qty_unknown: boolean;
  machine_id: number | null;
  station_id: number | null;
  image_path: string | null;
  score: number;
}

type Msg =
  | { id: number; from: "me"; text: string; image?: string }
  | { id: number; from: "bot"; text: string; tone?: "ok" | "err" }
  | {
      id: number;
      from: "draft";
      draft: ChatDraft;
      candidates: Candidate[];
      pick: number | null;
      state: "open" | "saving" | "done" | "cancelled";
      /** the question being asked now; "confirm" once everything is known */
      step: Step;
      fromPhoto?: boolean;
    };

const EXAMPLES = ["took 2 bearing 6204 for A3S breakdown", "took 2 o-ring and 1 seal kit for SA30 planned maintenance", "returned 1 unused proximity sensor"];

/**
 * Quick log as a floating assistant: a bot button in the bottom-right corner of every page that opens a chat panel.
 * Type or say what you took or returned in plain words, several parts in one go if you like; it finds each part and you
 * confirm with a tap or by replying "yes" (or "make it 3", "cancel"). The conversation stays while you move between pages.
 */
export function QuickLog() {
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => inputRef.current?.focus(), 250);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const { machines, stations, machineName, stationName } = useApp();
  const [msgs, setMsgs] = useState<Msg[]>([
    {
      id: 0,
      from: "bot",
      text: "Tell me what you took or returned, like a WhatsApp message. You can also tap the mic and say it, or send a photo of the part. If I need anything else I will ask.",
    },
  ]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs, open]);

  type NewMsg = Msg extends infer T ? (T extends Msg ? Omit<T, "id"> : never) : never;
  const push = (m: NewMsg) => {
    const id = nextId.current++;
    setMsgs((prev) => [...prev, { ...m, id } as Msg]);
    return id;
  };
  const update = (id: number, patch: Partial<Msg>) => setMsgs((prev) => prev.map((m) => (m.id === id ? ({ ...m, ...patch } as Msg) : m)));

  // the latest messages, for replies like "yes" that act on the parts still waiting
  const msgsRef = useRef(msgs);
  msgsRef.current = msgs;
  type Draft = Extract<Msg, { from: "draft" }>;

  async function send(input = text) {
    const t = input.trim();
    if (!t || busy) return;
    setText("");
    push({ from: "me", text: t });

    // a short reply to the parts waiting for a yes: "yes", "cancel", "make it 3", "it was a return"
    const waiting = msgsRef.current.filter((m): m is Draft => m.from === "draft" && m.state === "open");
    const follow = waiting.length ? parseFollowUp(t) : null;
    if (follow) {
      if (follow.kind === "confirm") {
        for (const m of waiting) await confirm(m);
        return;
      }
      if (follow.kind === "cancel") {
        waiting.forEach((m) => update(m.id, { state: "cancelled" } as Partial<Msg>));
        push({ from: "bot", text: waiting.length > 1 ? "Cancelled all of them. Nothing was logged." : "Cancelled. Nothing was logged." });
        return;
      }
      const last = waiting[waiting.length - 1];
      const draft: ChatDraft =
        follow.kind === "qty" ? { ...last.draft, qty: follow.qty } : { ...last.draft, type: follow.type, reason: follow.type === "return" ? null : last.draft.reason };
      update(last.id, { draft } as Partial<Msg>);
      push({ from: "bot", text: `Changed to ${draft.type === "take" ? "take" : "return"} ${draft.qty}. Say “yes” to save it.` });
      return;
    }

    const drafts = parseChatMulti(t, machines, stations);
    if (!drafts.length || !drafts[0].query) {
      push({ from: "bot", text: "Which part was it? Give me a code or a few words, e.g. “bearing 6204”.", tone: "err" });
      return;
    }
    setBusy(true);
    const results = await Promise.all(drafts.map((d) => supabaseBrowser().rpc("search_parts_fuzzy", { q: d.query, lim: 5 })));
    setBusy(false);
    if (drafts.length > 1) push({ from: "bot", text: `That is ${drafts.length} parts. Check each one, then say “yes” to log them all.` });
    results.forEach(({ data, error }, i) => {
      const draft = drafts[i];
      if (error) return push({ from: "bot", text: errMsg(error), tone: "err" });
      const candidates = (data as Candidate[]) ?? [];
      if (!candidates.length) return push({ from: "bot", text: `I could not find a part matching “${draft.query}”. Try the code on the label.`, tone: "err" });
      // prefer a candidate on the machine that was mentioned
      const best = draft.machineId ? (candidates.find((c) => c.machine_id === draft.machineId) ?? candidates[0]) : candidates[0];
      const clear = partIsClear(draft.query, candidates);
      const full = {
        ...draft,
        machineId: draft.machineId ?? (clear ? best.machine_id : null),
        stationId: draft.stationId ?? (clear && (draft.machineId == null || draft.machineId === best.machine_id) ? best.station_id : null),
      };
      push({ from: "draft", draft: full, candidates, pick: best.id, state: "open", step: clear ? nextStep(full, "part") : "part" });
    });
  }

  // the command bar on the home page hands over messages such as "took 2 o-ring for A3S"
  const sendRef = useRef(send);
  sendRef.current = send;
  const busyRef = useRef(busy);
  busyRef.current = busy;
  useEffect(
    () =>
      onQuickLog((t) => {
        setOpen(true);
        // still looking up the last message: leave this one in the box to send next
        if (busyRef.current) setText(t);
        else sendRef.current(t);
      }),
    [],
  );

  // a photo of the part: compare it with the catalogue photos and ask which one it is
  const fileRef = useRef<HTMLInputElement>(null);
  async function sendPhoto(file: File) {
    if (busy) return;
    const typed = text.trim();
    setText("");
    push({ from: "me", text: typed, image: URL.createObjectURL(file) });
    setBusy(true);
    let note: number | null = null;
    try {
      const found = await identify(file, (done, total) => {
        const msg = `Learning the catalogue photos on this device, only needed once: ${done} of ${total}.`;
        if (note === null) note = push({ from: "bot", text: msg });
        else update(note, { text: msg } as Partial<Msg>);
      });
      if (note !== null) update(note, { text: "Catalogue photos ready on this device." } as Partial<Msg>);
      if (!found.length) {
        push({ from: "bot", text: "I could not match that photo. Type the code on the label instead.", tone: "err" });
        return;
      }
      const parsed = typed ? parseChatMulti(typed, machines, stations)[0] : null;
      const draft: ChatDraft = { type: "take", qty: 1, machineId: null, stationId: null, reason: null, ...parsed, query: "this part" };
      push({
        from: "bot",
        text: `I think it is ${found[0].description ?? found[0].code} (${found[0].code}). Is that right? If not, pick another one or tell me what it is.`,
      });
      push({ from: "draft", draft, candidates: found, pick: found[0].id, state: "open", step: "part", fromPhoto: true });
    } catch (e) {
      push({ from: "bot", text: `Photo matching did not work here (${errMsg(e)}). Type the code or a few words instead.`, tone: "err" });
    } finally {
      setBusy(false);
    }
  }

  // questions come one at a time: only the first log that still has one shows it
  const activeId = msgs.find((m) => m.from === "draft" && m.state === "open" && m.step !== "confirm" && m.step !== "edit")?.id;

  // tap the mic, speak, and the words are sent when you stop talking
  const speech = useSpeech({ onWords: setText, onDone: (t) => send(t) });

  async function confirm(m: Extract<Msg, { from: "draft" }>) {
    const part = m.candidates.find((c) => c.id === m.pick);
    if (!part) return;
    update(m.id, { state: "saving" });
    const { error } = await supabaseBrowser().rpc("record_movement", {
      p_part_id: part.id,
      p_type: m.draft.type,
      p_qty: m.draft.qty,
      p_machine_id: m.draft.machineId,
      p_station_id: m.draft.stationId,
      p_reason: m.draft.reason,
      p_source: "chat",
    });
    if (error) {
      update(m.id, { state: "open" });
      push({ from: "bot", text: errMsg(error), tone: "err" });
      return;
    }
    update(m.id, { state: "done" });
    const left = m.draft.type === "take" ? part.qty_on_hand - m.draft.qty : part.qty_on_hand + m.draft.qty;
    push({
      from: "bot",
      tone: "ok",
      text: `Logged: ${m.draft.type === "take" ? "took" : "returned"} ${m.draft.qty} × ${part.description ?? part.code}. ${left} left in stock.${
        left <= 1 && m.draft.type === "take" ? " The storekeeper has been alerted to restock." : ""
      }`,
    });
  }

  return (
    <div className="no-print">
      <AnimatePresence>
        {open && (
          <motion.section
            key="panel"
            role="dialog"
            aria-label="Quick log"
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6, y: 40 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6, y: 40 }}
            transition={{ type: "spring", stiffness: 380, damping: 30 }}
            style={{ transformOrigin: "bottom right" }}
            className="fixed inset-x-2 top-16 bottom-[calc(9rem+env(safe-area-inset-bottom))] z-50 flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl sm:inset-x-auto sm:top-auto sm:right-6 sm:bottom-24 sm:h-[min(620px,calc(100dvh-8rem))] sm:w-[400px]"
          >
            {/* header */}
            <header className="flex items-center gap-3 bg-gradient-to-r from-brand-600 to-brand-700 px-4 py-3 text-white">
              <span className="relative grid size-9 place-items-center rounded-full bg-white/15 ring-1 ring-white/25">
                <Bot className="size-5" />
                <span className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full bg-emerald-400 ring-2 ring-brand-600" />
              </span>
              <div className="min-w-0 flex-1 leading-tight">
                <p className="font-semibold">Quick log</p>
                <p className="text-xs text-white/75">Type or say what you took or returned</p>
              </div>
              <button onClick={() => setOpen(false)} className="grid size-8 place-items-center rounded-lg hover:bg-white/15" aria-label="Close">
                <X className="size-4" />
              </button>
            </header>

            {/* messages */}
            <div className="flex-1 space-y-3 overflow-y-auto bg-muted/40 p-3">
              {msgs.map((m) =>
                m.from === "me" ? (
                  <motion.div key={m.id} initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex justify-end">
                    <div className="max-w-[85%] space-y-1.5 rounded-2xl rounded-br-sm bg-brand-600 px-3 py-2 text-sm text-white">
                      {m.image && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={m.image} alt="Your photo" className="max-h-48 rounded-lg object-cover" />
                      )}
                      {m.text && <p>{m.text}</p>}
                    </div>
                  </motion.div>
                ) : m.from === "bot" ? (
                  <motion.div key={m.id} initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex gap-2">
                    <div className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-50 ring-1 ring-brand-100">
                      <Bot className="size-4 text-brand-600" />
                    </div>
                    <div
                      className={cn(
                        "max-w-[85%] rounded-2xl rounded-bl-sm px-3 py-2 text-sm",
                        m.tone === "err"
                          ? "bg-red-50 text-red-800"
                          : m.tone === "ok"
                            ? "bg-emerald-50 text-emerald-900"
                            : "bg-card ring-1 ring-border",
                      )}
                    >
                      {m.text}
                    </div>
                  </motion.div>
                ) : (
                  <DraftCard
                    key={m.id}
                    m={m}
                    active={m.id === activeId}
                    onNone={() => {
                      update(m.id, { state: "cancelled" } as Partial<Msg>);
                      push({ from: "bot", text: "No problem. Type the code on the label or a few words about it, or send another photo." });
                    }}
                    machineName={machineName}
                    stationName={stationName}
                    machines={machines}
                    stations={stations}
                    onChange={(patch) => update(m.id, patch)}
                    onConfirm={() => confirm(m)}
                  />
                ),
              )}
              {busy && (
                <div className="flex gap-2">
                  <div className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-50 ring-1 ring-brand-100">
                    <Bot className="size-4 text-brand-600" />
                  </div>
                  <div className="flex items-center gap-1 rounded-2xl rounded-bl-sm bg-card px-3 py-2.5 ring-1 ring-border">
                    {[0, 1, 2].map((k) => (
                      <motion.span
                        key={k}
                        className="size-1.5 rounded-full bg-slate-400"
                        animate={reduce ? undefined : { y: [0, -4, 0] }}
                        transition={{ duration: 0.6, repeat: Infinity, delay: k * 0.12 }}
                      />
                    ))}
                  </div>
                </div>
              )}
              <div ref={endRef} />
            </div>

            {/* examples and input */}
            <div className="border-t border-border bg-card p-3">
              {msgs.length < 2 && (
                <div className="mb-2 flex flex-wrap gap-1">
                  {EXAMPLES.map((e) => (
                    <button
                      key={e}
                      className="rounded-full border border-border bg-card px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700"
                      onClick={() => send(e)}
                    >
                      {e}
                    </button>
                  ))}
                </div>
              )}
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  send();
                }}
              >
                <input
                  ref={inputRef}
                  className={cn("input flex-1", speech.listening && "border-red-300 bg-red-50/50")}
                  placeholder={speech.listening ? "Listening…" : "e.g. took 2 o-ring for A3S, leaking"}
                  value={text}
                  readOnly={speech.listening}
                  onChange={(e) => setText(e.target.value)}
                />
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) sendPhoto(f);
                  }}
                />
                <button type="button" className="btn-secondary" onClick={() => fileRef.current?.click()} disabled={busy || speech.listening} aria-label="Send a photo of the part">
                  <Camera className="size-4" />
                </button>
                {speech.supported && (
                  <button
                    type="button"
                    className={cn("btn-secondary relative", speech.listening && "border-red-300 text-red-600")}
                    onClick={speech.listening ? speech.stop : speech.start}
                    disabled={busy}
                    aria-label={speech.listening ? "Stop listening" : "Speak"}
                  >
                    {speech.listening && !reduce && <span className="absolute inset-0 animate-ping rounded-[inherit] ring-2 ring-red-300" />}
                    {speech.listening ? <Square className="size-4 fill-current" /> : <Mic className="size-4" />}
                  </button>
                )}
                <button className="btn-primary" disabled={!text.trim() || busy || speech.listening} aria-label="Send">
                  <Send className="size-4" />
                </button>
              </form>
              {speech.error && <p className="mt-1.5 text-xs text-red-600">{speech.error}</p>}
              <p className="mt-1.5 text-center text-xs text-muted-foreground">
                Prefer a form?{" "}
                <Link href="/parts" onClick={() => setOpen(false)} className="underline hover:text-foreground">
                  Pick parts in the catalogue
                </Link>{" "}
                and tap Take or Return.
              </p>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      <BotButton open={open} reduce={!!reduce} onClick={() => setOpen((o) => !o)} />
    </div>
  );
}

/** What the robot says under "Hi <name>": the next one each time the cursor comes onto it. */
const GREETINGS = [
  "What are we doing today?",
  "Took a part? Just tell me.",
  "Returning something unused?",
  "Breakdown on the line?",
  "Doing planned maintenance?",
  "Type it like a WhatsApp message.",
];

const SPRING_SOFT: Transition = { type: "spring", stiffness: 260, damping: 24, mass: 0.8 };
const EYE = "#67e8f9";

/** One depth layer of the bot: a full-size SVG pushed forward or back along the Z axis. */
function Layer({ z, children, className }: { z: number; children: React.ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={cn("absolute inset-0 size-full overflow-visible", className)}
      style={{ transform: `translateZ(${z}px)` }}
      aria-hidden
    >
      {children}
    </svg>
  );
}

/**
 * The floating Quick log character, built in 3D from layers at different depths (ears and antenna at the back, a
 * shaded head, a glossy visor, glowing eyes in front) that tilt towards the cursor. Asleep and see-through while the
 * cursor is elsewhere; wakes up, waves and says hi when hovered, and stays awake while the chat is open. Touch screens
 * can't hover, so there it is always awake. Only opacity and transforms animate, so it stays smooth.
 */
function BotButton({ open, reduce, onClick }: { open: boolean; reduce: boolean; onClick: () => void }) {
  const [hover, setHover] = useState(false);
  // only keyboard focus (Tab) wakes it; a mouse click also focuses the button, and that must not keep it awake
  const [kbFocus, setKbFocus] = useState(false);
  const { profile } = useApp();
  const firstName = callName(profile);
  // the greeting only shows while the mouse is on the robot
  const greeting = hover && !open;
  // starts one before the first, so the first hover shows line 1
  const [line, setLine] = useState(GREETINGS.length - 1);
  const [canHover, setCanHover] = useState(true);
  const [blink, setBlink] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => setCanHover(window.matchMedia("(hover: hover)").matches), []);
  const awake = open || hover || kbFocus || !canHover;

  // head tilt follows the cursor (motion values, so moving the mouse never re-renders React)
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const sx = useSpring(px, { stiffness: 150, damping: 18, mass: 0.6 });
  const sy = useSpring(py, { stiffness: 150, damping: 18, mass: 0.6 });
  const rotateY = useTransform(sx, [-1, 1], [-16, 16]);
  const rotateX = useTransform(sy, [-1, 1], [12, -12]);
  const shadowX = useTransform(sx, [-1, 1], [5, -5]);

  useEffect(() => {
    if (reduce || !canHover) return;
    if (!awake) {
      // asleep: head droops forward a little and stops following the cursor
      px.set(0);
      py.set(0.45);
      return;
    }
    const onMove = (e: PointerEvent) => {
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      // look towards the cursor, more strongly the closer it is
      const reach = 420;
      const d = Math.hypot(dx, dy);
      const k = Math.max(0, 1 - d / reach);
      px.set(Math.max(-1, Math.min(1, (dx / 90) * (0.35 + k))));
      py.set(Math.max(-1, Math.min(1, (dy / 90) * (0.35 + k))));
    };
    const reset = () => {
      px.set(0);
      py.set(0);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", reset);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", reset);
    };
  }, [reduce, canHover, awake, px, py]);

  // blink every few seconds while awake
  useEffect(() => {
    if (!awake || reduce) return;
    let t: ReturnType<typeof setTimeout>;
    const loop = () => {
      t = setTimeout(() => {
        setBlink(true);
        t = setTimeout(() => {
          setBlink(false);
          loop();
        }, 140);
      }, 2200 + Math.random() * 2200);
    };
    loop();
    return () => clearTimeout(t);
  }, [awake, reduce]);

  const eyesOpen = awake && !blink;
  // wakes up quickly; dozes off slowly, after a short pause
  const tr: Transition = reduce ? { duration: 0 } : awake ? SPRING_SOFT : { duration: 1.4, ease: "easeInOut", delay: 0.5 };
  const center = { transformBox: "fill-box", transformOrigin: "center" } as const;

  return (
    <div className="fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 md:right-6 md:bottom-6">
      {/* greeting bubble */}
      <AnimatePresence>
        {greeting && (
          <motion.div
            key="hi"
            initial={reduce ? { opacity: 0 } : { opacity: 0, x: 12, scale: 0.85 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, x: 8, scale: 0.9 }}
            transition={reduce ? { duration: 0.1 } : { type: "spring", stiffness: 420, damping: 28 }}
            style={{ transformOrigin: "right center" }}
            className="pointer-events-none absolute top-1/2 right-[calc(100%+14px)] -translate-y-1/2 w-56 rounded-2xl rounded-br-sm bg-card px-3.5 py-2.5 text-sm shadow-lg ring-1 ring-border will-change-transform"
          >
            <p className="truncate font-semibold">Hi {firstName}!</p>
            <p className="truncate text-muted-foreground">{GREETINGS[line]}</p>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.button
        ref={ref}
        onClick={onClick}
        onHoverStart={() => {
          setHover(true);
          setLine((i) => (i + 1) % GREETINGS.length);
        }}
        onHoverEnd={() => setHover(false)}
        onFocus={(e) => setKbFocus(e.currentTarget.matches(":focus-visible"))}
        onBlur={() => setKbFocus(false)}
        aria-label={open ? "Close Quick log" : "Open Quick log"}
        aria-expanded={open}
        initial={reduce ? false : { opacity: 0, scale: 0.5, y: 20 }}
        animate={{ opacity: awake ? 1 : 0.5, scale: awake ? 1.06 : 0.94, y: 0 }}
        whileTap={reduce ? undefined : { scale: 0.92 }}
        transition={tr}
        style={{ perspective: 320 }}
        className="relative block size-16 rounded-full outline-none will-change-transform focus-visible:ring-4 focus-visible:ring-brand-200"
      >
        {/* soft floor shadow that slides opposite the tilt */}
        <motion.span
          style={{ x: shadowX }}
          animate={{ scaleX: awake ? 1 : 0.8, opacity: awake ? 0.35 : 0.2 }}
          transition={tr}
          className="absolute -bottom-2 left-1/2 h-2.5 w-11 -translate-x-1/2 rounded-[50%] bg-slate-900 blur-[5px]"
        />

        {/* gentle float while asleep */}
        <motion.div
          className="absolute inset-0"
          animate={!awake && !reduce ? { y: [0, -2.5, 0] } : { y: 0 }}
          transition={!awake && !reduce ? { duration: 3.2, repeat: Infinity, ease: "easeInOut" } : tr}
        >
          <motion.div className="absolute inset-0" style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}>
            {/* back: antenna, ears, waving arm */}
            <Layer z={-10}>
              <defs>
                <linearGradient id="bot-ear" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="var(--color-brand-500)" />
                  <stop offset="1" stopColor="var(--color-brand-900)" />
                </linearGradient>
              </defs>
              <rect x="4" y="26" width="9" height="15" rx="4.5" fill="url(#bot-ear)" />
              <rect x="51" y="26" width="9" height="15" rx="4.5" fill="url(#bot-ear)" />
              <line x1="32" y1="5" x2="32" y2="16" stroke="var(--color-brand-700)" strokeWidth="2.6" strokeLinecap="round" />
              <motion.g
                style={{ transformBox: "fill-box", originX: 0, originY: 1 }}
                initial={false}
                animate={
                  hover && !open && !reduce
                    ? { opacity: [0, 1, 1, 1, 1, 0], rotate: [-40, 0, -30, 8, -24, -40], x: 0 }
                    : { opacity: 0, rotate: -40, x: 0 }
                }
                transition={hover ? { duration: 1.4, ease: "easeInOut", times: [0, 0.15, 0.4, 0.6, 0.8, 1] } : { duration: 0.2 }}
              >
                <path d="M55 44 L66 27" stroke="url(#bot-ear)" strokeWidth="5.5" strokeLinecap="round" />
                <circle cx="66.5" cy="25.5" r="4.2" fill="var(--color-brand-500)" />
              </motion.g>
            </Layer>

            {/* antenna bulb, a little in front of the stick */}
            <Layer z={-4}>
              <motion.g initial={false} animate={{ scale: awake ? 1.15 : 1 }} transition={tr} style={center}>
                <circle cx="32" cy="5.5" r="4" fill="#94a3b8" />
                {/* lit bulb fades in over the grey one */}
                <motion.circle cx="32" cy="5.5" r="4" fill="#f59e0b" initial={false} animate={{ opacity: awake ? 1 : 0 }} transition={tr} />
                <circle cx="30.6" cy="4.2" r="1.3" fill="white" opacity="0.7" />
              </motion.g>
            </Layer>

            {/* head shell, shaded like a rounded solid */}
            <Layer z={0}>
              <defs>
                <radialGradient id="bot-head" cx="34%" cy="26%" r="85%">
                  <stop offset="0" stopColor="#8fb2ff" />
                  <stop offset="0.45" stopColor="var(--color-brand-500)" />
                  <stop offset="1" stopColor="var(--color-brand-900)" />
                </radialGradient>
                <linearGradient id="bot-rim" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="white" stopOpacity="0.55" />
                  <stop offset="0.5" stopColor="white" stopOpacity="0" />
                </linearGradient>
              </defs>
              <rect x="9" y="14" width="46" height="41" rx="16" fill="url(#bot-head)" />
              <rect x="9.5" y="14.5" width="45" height="40" rx="15.5" fill="none" stroke="url(#bot-rim)" strokeWidth="1.2" />
              {/* shine */}
              <ellipse cx="22" cy="20" rx="8" ry="3.2" fill="white" opacity="0.35" transform="rotate(-18 22 20)" />
            </Layer>

            {/* glossy visor */}
            <Layer z={7}>
              <defs>
                <linearGradient id="bot-visor" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#1e2a55" />
                  <stop offset="1" stopColor="#0b1230" />
                </linearGradient>
                <linearGradient id="bot-gloss" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="white" stopOpacity="0.28" />
                  <stop offset="0.5" stopColor="white" stopOpacity="0" />
                </linearGradient>
              </defs>
              <rect x="15" y="22" width="34" height="25" rx="10" fill="url(#bot-visor)" />
              <rect x="15" y="22" width="34" height="25" rx="10" fill="url(#bot-gloss)" />
              <rect x="15.5" y="22.5" width="33" height="24" rx="9.5" fill="none" stroke="white" strokeOpacity="0.15" />
            </Layer>

            {/* glowing face, right at the front */}
            <Layer z={12} className="drop-shadow-[0_0_3px_rgba(103,232,249,0.9)]">
              {[25, 39].map((cx) => (
                <g key={cx}>
                  <motion.ellipse
                    cx={cx}
                    cy="32.5"
                    rx="3.4"
                    ry="4.3"
                    fill={EYE}
                    initial={false}
                    animate={{ scaleY: eyesOpen ? 1 : 0.08, opacity: awake ? 1 : 0 }}
                    transition={blink ? { duration: 0.07 } : tr}
                    style={center}
                  />
                  <motion.path
                    d={`M${cx - 3.6} 33 q3.6 3 7.2 0`}
                    fill="none"
                    stroke={EYE}
                    strokeOpacity="0.7"
                    strokeWidth="2"
                    strokeLinecap="round"
                    initial={false}
                    animate={{ opacity: awake ? 0 : 1 }}
                    transition={tr}
                  />
                </g>
              ))}
              <motion.path
                fill="none"
                stroke={EYE}
                strokeWidth="2"
                strokeLinecap="round"
                initial={false}
                animate={{ d: awake ? "M28 39.5 Q32 43.5 36 39.5" : "M29.5 40.5 Q32 41.1 34.5 40.5", opacity: awake ? 1 : 0.6 }}
                transition={tr}
              />
              <motion.g initial={false} animate={{ opacity: awake ? 0.7 : 0 }} transition={tr}>
                <ellipse cx="20" cy="39.5" rx="2.4" ry="1.4" fill="#f9a8d4" />
                <ellipse cx="44" cy="39.5" rx="2.4" ry="1.4" fill="#f9a8d4" />
              </motion.g>
            </Layer>

            {/* sleepy z's float off the top */}
            <Layer z={14}>
              <AnimatePresence>
                {!awake &&
                  !reduce &&
                  [0, 1].map((k) => (
                    <motion.text
                      key={`z${k}`}
                      x={50 + k * 5}
                      y={12 - k * 4}
                      fontSize={9}
                      className="fill-brand-500 font-bold"
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: [0, 1, 0], y: [4, -6] }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 2.4, repeat: Infinity, delay: k * 1.2, ease: "easeOut" }}
                    >
                      z
                    </motion.text>
                  ))}
              </AnimatePresence>
            </Layer>
          </motion.div>
        </motion.div>

      </motion.button>
    </div>
  );
}

type Step = "part" | "machine" | "reason" | "confirm" | "edit";
const ORDER: Step[] = ["part", "machine", "reason", "confirm"];

/** The next question this log still needs answered, after `from`. Returns skip what is already known. */
function nextStep(d: ChatDraft, from: Step): Step {
  for (const s of ORDER.slice(ORDER.indexOf(from) + 1)) {
    if (s === "machine" && d.type === "take" && d.machineId == null) return s;
    if (s === "reason" && d.type === "take" && !d.reason) return s;
    if (s === "confirm") return s;
  }
  return "confirm";
}

const chip =
  "rounded-full border border-border bg-card px-3 py-1.5 text-sm font-medium transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700 disabled:opacity-50";

/**
 * One part to log. While something is missing it asks one question at a time with tap-able answers laid out left to
 * right (which part, which machine, why), then shows a summary to confirm. "Change" opens the full editor.
 */
function DraftCard({
  m,
  active,
  machineName,
  stationName,
  machines,
  stations,
  onChange,
  onConfirm,
  onNone,
}: {
  m: Extract<Msg, { from: "draft" }>;
  /** only the first log that still has a question shows it, so questions come one at a time */
  active: boolean;
  machineName: (id: number | null) => string;
  stationName: (id: number | null) => string;
  machines: { id: number; name: string }[];
  stations: { id: number; name: string; machine_id: number | null }[];
  onChange: (patch: Partial<Msg>) => void;
  onConfirm: () => void;
  onNone: () => void;
}) {
  const d = m.draft;
  const set = (patch: Partial<ChatDraft>) => onChange({ draft: { ...d, ...patch } } as Partial<Msg>);
  const answer = (patch: Partial<ChatDraft>, extra: Partial<Msg> = {}) => {
    const draft = { ...d, ...patch };
    onChange({ draft, step: nextStep(draft, m.step), ...extra } as Partial<Msg>);
  };
  const locked = m.state !== "open";
  const picked = m.candidates.find((c) => c.id === m.pick);
  const label = `${d.type === "take" ? "Take" : "Return"} ${d.qty} × ${picked && m.step !== "part" ? (picked.description ?? picked.code) : `“${d.query}”`}`;

  if (m.state === "done" || m.state === "cancelled")
    return (
      <div className="rounded-xl border border-slate-200 bg-card px-3 py-2 text-xs text-slate-500 sm:ml-9">
        {m.state === "done" ? "✓ Saved" : "Cancelled"}: {d.type} {d.qty} × {picked?.code} · {machineName(d.machineId)}
        {d.stationId ? ` · ${stationName(d.stationId)}` : ""}
        {d.reason ? ` · ${d.reason}` : ""}
      </div>
    );

  if (!active && m.step !== "confirm" && m.step !== "edit")
    return <div className="rounded-xl border border-dashed border-slate-200 px-3 py-2 text-xs text-slate-500 sm:ml-9">Next: {label}</div>;

  const question = (q: string, children: React.ReactNode) => (
    <div className="rounded-xl border border-brand-200 bg-card p-2.5 shadow-sm sm:ml-9">
      <div className="mb-0.5 text-xs text-slate-500">{label}</div>
      <div className="mb-2 text-sm font-semibold">{q}</div>
      {children}
    </div>
  );

  if (m.step === "part")
    return question(
      m.fromPhoto ? "I think it is one of these. Which one is it?" : "Which one is it?",
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {m.candidates.map((c) => (
          <button
            key={c.id}
            disabled={locked}
            onClick={() => answer({ machineId: d.machineId ?? c.machine_id, stationId: d.stationId ?? c.station_id }, { pick: c.id } as Partial<Msg>)}
            className="flex w-32 shrink-0 flex-col gap-1 rounded-xl border border-border p-2 text-left transition-colors hover:border-brand-400 hover:bg-brand-50"
          >
            <PartImage path={c.image_path} className="aspect-square w-full rounded-lg" />
            <span className="line-clamp-2 text-xs leading-snug font-medium">{c.description ?? c.code}</span>
            <span className="truncate text-xs text-slate-500">{c.code}</span>
            <span className={cn("text-xs", c.qty_unknown || c.qty_on_hand === 0 ? "text-red-600" : "text-emerald-700")}>
              {c.qty_unknown ? "Qty unknown" : `${c.qty_on_hand} in stock`}
            </span>
          </button>
        ))}
        <button disabled={locked} onClick={onNone} className="grid w-24 shrink-0 place-items-center rounded-xl border border-dashed border-border p-2 text-xs text-slate-500 hover:bg-muted">
          None of these
        </button>
      </div>,
    );

  if (m.step === "machine")
    return question(
      "Which machine was it for?",
      <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
        {[...machines]
          .sort((a, b) => Number(b.id === picked?.machine_id) - Number(a.id === picked?.machine_id))
          .map((x) => (
            <button key={x.id} className={chip} disabled={locked} onClick={() => answer({ machineId: x.id, stationId: null })}>
              {x.name}
            </button>
          ))}
        <button className={cn(chip, "border-dashed text-slate-500")} disabled={locked} onClick={() => onChange({ step: nextStep(d, "machine") } as Partial<Msg>)}>
          Not sure
        </button>
      </div>,
    );

  if (m.step === "reason")
    return question(
      "Why was it taken?",
      <div className="flex flex-wrap gap-1.5">
        {REASONS.map((r) => (
          <button key={r} className={chip} disabled={locked} onClick={() => answer({ reason: r })}>
            {r}
          </button>
        ))}
      </div>,
    );

  if (m.step === "confirm")
    return (
      <div className="rounded-xl border border-brand-200 bg-card p-2.5 shadow-sm sm:ml-9">
        <div className="flex items-center gap-2.5">
          <PartImage path={picked?.image_path ?? null} className="size-12 rounded-lg" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold">
              {d.type === "take" ? "Take" : "Return"} {d.qty} × <span className="font-normal">{picked?.description ?? picked?.code}</span>
            </p>
            <p className="truncate text-xs text-slate-500">
              {picked?.code} · {machineName(d.machineId)}
              {d.stationId ? ` · ${stationName(d.stationId)}` : ""}
              {d.reason ? ` · ${d.reason}` : ""}
            </p>
          </div>
        </div>
        <div className="mt-2.5 grid grid-cols-3 gap-2">
          <button className="btn-secondary" onClick={() => onChange({ state: "cancelled" } as Partial<Msg>)} disabled={locked}>
            <X className="size-4" /> Cancel
          </button>
          <button className="btn-secondary" onClick={() => onChange({ step: "edit" } as Partial<Msg>)} disabled={locked}>
            Change
          </button>
          <button className="btn-primary" onClick={onConfirm} disabled={locked || !picked}>
            {m.state === "saving" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Confirm
          </button>
        </div>
      </div>
    );

  return (
    <div className="rounded-xl border border-brand-200 bg-card p-2.5 shadow-sm sm:ml-9">
      <div className="mb-2 text-xs font-semibold text-slate-500 uppercase">Change the details</div>
      <div className="mb-3 space-y-1.5">
        {m.candidates.map((c) => (
          <label
            key={c.id}
            className={cn(
              "flex cursor-pointer items-center gap-2 rounded-lg border p-2",
              m.pick === c.id ? "border-brand-500 bg-brand-50" : "border-slate-200",
            )}
          >
            <input type="radio" checked={m.pick === c.id} onChange={() => onChange({ pick: c.id } as Partial<Msg>)} disabled={locked} />
            <PartImage path={c.image_path} className="size-9 rounded-lg" />
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 text-sm leading-snug font-medium">{c.description}</span>
              <span className="block truncate text-xs text-slate-500">
                {c.code} · {machineName(c.machine_id)}
              </span>
              <span className={cn("block text-xs", c.qty_unknown || c.qty_on_hand === 0 ? "text-red-600" : "text-emerald-700")}>
                {c.qty_unknown ? "Quantity unknown" : `${c.qty_on_hand} in stock`}
              </span>
            </span>
          </label>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <select className="input" value={d.type} onChange={(e) => set({ type: e.target.value as ChatDraft["type"] })} disabled={locked}>
          <option value="take">Take</option>
          <option value="return">Return</option>
        </select>
        <input className="input" type="number" min={1} value={d.qty} onChange={(e) => set({ qty: Math.max(1, Number(e.target.value)) })} disabled={locked} aria-label="Quantity" />
        <select className="input" value={d.machineId ?? ""} onChange={(e) => set({ machineId: e.target.value ? Number(e.target.value) : null, stationId: null })} disabled={locked}>
          <option value="">Machine?</option>
          {machines.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        <select className="input" value={d.stationId ?? ""} onChange={(e) => set({ stationId: e.target.value ? Number(e.target.value) : null })} disabled={locked}>
          <option value="">Station?</option>
          {stations
            .filter((s) => d.machineId == null || s.machine_id === d.machineId)
            .map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
        </select>
        <select className="input col-span-2" value={d.reason ?? ""} onChange={(e) => set({ reason: e.target.value || null })} disabled={locked}>
          <option value="">Reason?</option>
          {REASONS.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button className="btn-secondary" onClick={() => onChange({ state: "cancelled" } as Partial<Msg>)} disabled={locked}>
          <X className="size-4" /> Cancel
        </button>
        <button className="btn-primary" onClick={onConfirm} disabled={locked || !picked}>
          {m.state === "saving" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Confirm
        </button>
      </div>
    </div>
  );
}
