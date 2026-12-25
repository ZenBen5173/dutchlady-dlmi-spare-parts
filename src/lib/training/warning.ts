// The rules of the machine warning simulation: a machine uses far more bearings than normal, and the storekeeper has to
// find out why from what lies in the store, tell the right people and make sure there is good stock for the next job.
// The warning itself is worked out by the app's own model (machineWatch.ts) from a made-up year of records.

import { machineWarnings, type MachineWarning, type WatchMove, WATCH } from "../machineWatch";
import { bearing, BEARINGS, MACHINES, type StockBox } from "./pick";
import { addTo, seeded, verdict, type Mark, type Ppe, type Step } from "./sim";

export type Cause = "water" | "dry" | "fitting" | "batch" | "record" | "normal";
export const CAUSES: Record<Cause, string> = {
  water: "Water gets in",
  dry: "No grease",
  fitting: "Bad fitting",
  batch: "Bad batch from the supplier",
  record: "Recording mistake",
  normal: "Normal, nothing wrong",
};
export type Action = "maintenance" | "supplier" | "record" | "nothing";
export const ACTIONS: Record<Action, string> = {
  maintenance: "Tell maintenance",
  supplier: "Hold the batch, report the supplier",
  record: "Correct the record",
  nothing: "Nothing, it is normal",
};
export const rightAction: Record<Cause, Action> = { water: "maintenance", dry: "maintenance", fitting: "maintenance", batch: "supplier", record: "record", normal: "nothing" };
/** The machine or its parts really have a problem, so doing nothing means the next stop. */
export const isReal = (c: Cause) => c !== "record" && c !== "normal";

/** The four places that tell something. `record` is the stock record held against a count of the bin. */
export type Source = "old" | "cards" | "boxes" | "record";
export const SOURCES: Record<Source, string> = { old: "Old bearings", cards: "Job cards", boxes: "Used boxes", record: "Record and count" };
const PROOF: Record<Cause, [Source, Source]> = { water: ["old", "cards"], dry: ["old", "cards"], fitting: ["old", "cards"], batch: ["old", "boxes"], record: ["record", "cards"], normal: ["old", "cards"] };

/** How an old bearing looks. `even` is honest wear, `fake` a badly made one with a wrong name on its seal. */
export type Look = "rust" | "burnt" | "dents" | "fake" | "even";
const LOOK: Record<Cause, Look> = { water: "rust", dry: "burnt", fitting: "dents", batch: "fake", record: "even", normal: "even" };

export interface Batch {
  no: string;
  supplier: string;
  received: string;
}
export interface Change {
  at: string;
  qty: number;
  job: string;
  shift: string;
  reason: string;
  /** what the fitter saw, two short lines */
  found: [string, string];
  /** what the fitter thinks, which is not a fact */
  guess: string;
}
export interface OldPart {
  id: string;
  look: Look;
  at: string;
  job: string;
  batch: Batch;
  lasted: number;
}
/** One line of the stock record: a take in the last 30 days. */
export interface Take {
  at: string;
  qty: number;
  job: string;
  reason: string;
}
export interface BinBox extends StockBox {
  batch: Batch;
}
export type Say = "facts" | "vague" | "repair";
export interface Scenario {
  cause: Cause;
  code: string;
  machine: string;
  warning: MachineWarning;
  changes: Change[];
  old: OldPart[];
  takes: Take[];
  boxes: BinBox[];
  /** the batch that must be stopped, when there is one */
  bad: Batch | null;
  /** pieces the app believes are in the bin, and what really lies there */
  app: number;
  real: number;
  /** order when the good stock is below this */
  low: number;
  /** when nobody acts: days until the next stop, and how long it stops */
  next: { days: number; hours: number };
  says: Say[];
}

/** The day the training plays on. */
export const TODAY = Date.parse("2026-11-24T02:00:00Z");
const DAY = 86_400_000;
const ago = (days: number, minutes = 0) => new Date(TODAY - days * DAY + minutes * 60_000).toISOString();
export const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** Invented suppliers. */
const SUPPLIERS = ["Selat Parts", "Utama Supply", "Kilat Trading"];
const FOUND: Record<Cause, [string, string][]> = {
  water: [["Wet inside, water ran out.", "Stopped after the night wash."], ["Bearing rusty and wet.", "Cover next to it drips."], ["Water in the bearing seat.", "Rust on the shaft too."]],
  dry: [["Very hot, smelled burnt.", "No grease came out."], ["Shaft too hot to touch.", "Grease line was empty."], ["Hot and loud.", "Old grease dry and black."]],
  fitting: [["Press in use, fitted by hammer.", "Noisy from the first hour."], ["No sleeve, hit on the outer ring.", "Went in crooked."], ["Hammered in, was very tight.", "Knocking noise after start."]],
  batch: [["Rough from the first day.", "Dry, clean, fitted with press."], ["Loose and noisy.", "Seat dry, grease is fine."], ["Turned rough by hand.", "Shaft and seat are fine."]],
  record: [["Worn out after long use.", "No damage seen."], ["Normal wear.", "Changed, runs well."], ["A little noise, old part.", "Dry and clean inside."]],
  normal: [["Yearly service, set of 4.", "All 4 changed together."], ["Some noise, long in use.", "Dry and clean inside."], ["Normal wear.", "Dry and clean inside."]],
};
/** Fitters guess too. The guess is often wrong, so it must never be read as a fact. */
const GUESS: Record<Cause, string[]> = {
  water: ["Bad bearings again?", "Too little grease?", ""],
  dry: ["Bad bearings again?", "Water maybe?", ""],
  fitting: ["Bad bearings again?", "Too little grease?", ""],
  batch: ["Too little grease?", "Water maybe?", ""],
  record: ["", "", ""],
  normal: ["", "", ""],
};

/** Run 0 is always the first guided one: a bad batch. Every other number draws its own cause, machine, part and numbers. */
export function makeScenario(seed: number): Scenario {
  const r = seeded(seed + 401);
  const pick = <T,>(list: readonly T[]) => list[Math.floor(r() * list.length)];
  const between = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  const mix = <T,>(list: T[]) => list.map((x) => ({ x, k: r() })).sort((a, b) => a.k - b.k).map((o) => o.x);
  const first = seed === 0;
  const cause = first ? "batch" : pick(Object.keys(CAUSES) as Cause[]);
  const code = first ? "6204-2RS" : pick(["6204-2RS", "6205-2RS", "6206-2RS"]);
  const machine = first ? MACHINES[0] : pick(MACHINES);
  const early = ["water", "dry", "fitting"].includes(cause) && r() < 0.35;

  // ---- batches: the letter is the supplier's, and two numbers look much alike
  const names = mix(SUPPLIERS);
  const n = between(20, 28) * 100 + between(1, 8) * 10 + 9;
  const twist = (x: number) => Math.floor(x / 100) * 100 + (x % 10) * 10 + (Math.floor(x / 10) % 10);
  const received = mix([between(20, 45), between(60, 90), between(100, 140)]);
  const made = (i: number, no: number, supplier: string): Batch => ({ no: `${supplier[0]}${no}`, supplier, received: ago(received[i] + 25) });
  const A = made(0, n, names[0]);
  const B = made(1, twist(n), r() < 0.5 || first ? names[0] : names[1]);
  const C = made(2, n + between(101, 190), names[2]);

  // ---- what was changed in the last 30 days
  let jobNo = between(2100, 2800);
  const job = () => `WR-${(jobNo += between(3, 40))}`;
  const lasted = between(6, 11);
  const usual = between(50, 75);
  const twice = r() < 0.5;
  const plan: [number, number][] = early
    ? [[2 + lasted, 1], [2, 1]]
    : cause === "record"
      ? [[between(16, 24), 1], [between(3, 10), twice ? 2 : 1]]
      : cause === "normal"
        ? [[between(18, 26), 1], [between(4, 12), 4]]
        : first ? [[24, 1], [13, 2], [3, 2]] : pick<[number, number][]>([[[25, 1], [14, 2], [3, 2]], [[23, 2], [12, 2], [2, 2]], [[26, 1], [15, 1], [4, 3]], [[22, 2], [11, 1], [3, 2]]]);
  const found = mix([0, 1, 2]);
  const changes = plan.map(([d, qty], i): Change => {
    // the first of an early pair, and a single one before a service, were changed after a full life
    const plain = (early && i === 0) || (cause === "normal" && qty === 1);
    return {
      at: ago(d, between(-60, 240)), qty, job: job(), shift: `shift ${pick(["A", "B", "C"])}`,
      reason: cause === "normal" && qty === 4 ? "Planned maintenance" : plain || cause === "record" ? "Wear replacement" : "Breakdown repair",
      found: cause === "normal" ? FOUND.normal[qty === 4 ? 0 : 1] : plain ? FOUND.record[1] : FOUND[cause][found[i]],
      guess: plain ? "" : GUESS[cause][i % 3],
    };
  });

  // ---- the parts that came out, oldest first, and the boxes the new ones came in
  const count = changes.reduce((s, c) => s + c.qty, 0);
  let k = 0;
  const old = changes.flatMap((c, i) =>
    Array.from({ length: c.qty }, (): OldPart => {
      const nth = k++;
      const plain = (early && i === 0) || (nth === 0 && !early && count >= 4 && isReal(cause));
      const look = plain ? "even" : LOOK[cause];
      // with a bad batch every bad one is from it; otherwise the same damage comes from different batches
      const batch = cause === "batch" ? (plain ? C : A) : cause === "normal" ? (c.qty === 4 ? A : C) : [A, C, B][(nth + (count > 4 ? 1 : 0)) % 3];
      const gap = i ? Math.round((Date.parse(c.at) - Date.parse(changes[i - 1].at)) / DAY) : between(6, 12);
      return { id: String(nth + 1), look, at: c.at, job: c.job, batch, lasted: look === "even" ? (early ? usual : cause === "normal" ? between(330, 360) : between(150, 260)) : gap };
    }),
  );

  // ---- the stock record, with the mistake in it when that is the cause
  const takes = changes.map((c): Take => ({ at: c.at, qty: c.qty, job: c.job, reason: c.reason }));
  const last = takes[takes.length - 1];
  let extra = 0;
  if (cause === "record" && twice) {
    takes.push({ ...last, at: new Date(Date.parse(last.at) + 2 * 60_000).toISOString() });
    extra = last.qty;
  } else if (cause === "record") {
    last.qty = 4;
    extra = 3;
  }
  const past: [number, number][] = early
    ? Array.from({ length: 6 }, (_, i): [number, number] => [2 + lasted + usual * (i + 1) - (i % 2 ? 2 : 0), 1])
    : // two close together, so that a short gap is not strange by itself for this machine
      Array.from({ length: 11 }, (_, i): [number, number] => [i === 4 ? 129 : i === 3 ? 124 : 34 + i * 30 + between(0, 8), 1]);
  const moves = [...past.map(([d, q]) => ({ at: ago(d), qty: q, reason: "Wear replacement" })).reverse(), ...takes].map(
    (t, i): WatchMove => ({ id: i + 1, part_id: 1, machine_id: 1, type: "take", qty: -t.qty, reason: t.reason, created_at: t.at }),
  );
  const [warning] = machineWarnings(moves, [], TODAY);
  if (!warning) throw new Error(`Run ${seed} gives no warning`);

  // ---- what lies in the bin
  const low = between(4, 5);
  const short = first || r() < 0.5;
  const share = (total: number) => {
    const a = between(1, total - 2);
    const b = between(1, total - a - 1);
    return [a, b, total - a - b];
  };
  const real = cause === "record" ? low + extra - 1 : short ? low - 1 : low + between(2, 5);
  const [x, y, z] = share(real);
  const mine: [Batch, number][] = cause === "batch" ? [[A, between(3, 6)], [B, short ? low - between(1, 2) : low + between(1, 3)], [A, between(2, 5)]] : [[A, x], [B, y], [C, z]];
  let id = 200;
  const boxOf = (c: string, batch: Batch, pcs: number): BinBox => ({ id: `BX-0${(id += between(2, 9))}`, code: c, received: batch.received, pcs, damaged: false, batch });
  const boxes = BEARINGS.flatMap((b) => (b.code === code ? (first ? mine : mix(mine)).map(([batch, pcs]) => boxOf(b.code, batch, pcs)) : [B, C].map((batch) => boxOf(b.code, batch, between(3, 8)))));
  const total = mine.reduce((s, [, pcs]) => s + pcs, 0);

  return {
    cause, code, machine, warning, changes, old, takes, boxes, bad: cause === "batch" ? A : null,
    app: total - extra, real: total, low, next: { days: between(5, 9), hours: between(3, 6) }, says: mix<Say>(["facts", "vague", "repair"]),
  };
}

export const binOf = (s: Scenario) => bearing(s.code).bin;
export const mineIn = (s: Scenario) => s.boxes.filter((b) => b.code === s.code);
export const badBoxes = (s: Scenario) => mineIn(s).filter((b) => b.batch.no === s.bad?.no);
/** Pieces that may go to a machine. */
export const goodStock = (s: Scenario) => mineIn(s).filter((b) => b.batch.no !== s.bad?.no).reduce((n, b) => n + b.pcs, 0);
/** Old bearings to look at before anyone can say something about them all. */
export const enough = (s: Scenario) => Math.min(3, s.old.length);

/** The bars of the app's own chart: units in each 30 days, or how many days each one lasted. */
export function chart(w: MachineWarning) {
  if (w.kind === "often") {
    const bars = Array<number>(12).fill(0);
    for (const u of w.uses) {
      const i = 11 - Math.floor((TODAY - Date.parse(u.at)) / (WATCH.windowDays * DAY));
      if (i >= 0) bars[i] += u.qty;
    }
    return { bars, line: w.normal, caption: "Used every 30 days, last 12 months" };
  }
  const on = [...new Set(w.uses.map((u) => Math.floor(Date.parse(u.at) / DAY)))];
  return { bars: on.slice(1).map((d, i) => d - on[i]), line: w.usual!, caption: "Days each one lasted" };
}

export interface Run {
  read: boolean;
  ppe: Ppe[];
  /** went between the racks, or held an old bearing, without the gear */
  bare: boolean;
  seen: string[];
  closer: boolean;
  pages: number[];
  boxes: boolean;
  /** what was typed after counting, and what lay in the bin at that moment */
  count: { n: number; truth: number } | null;
  marked: Source[];
  cause: Cause | null;
  firstCause: Cause | null;
  action: Action | null;
  say: Say | null;
  /** tagged boxes in the hands, and those on the hold shelf */
  carry: string[];
  held: string[];
  kept: boolean;
  binned: boolean;
  order: boolean | null;
  closed: boolean;
  startedAt: number;
  endedAt: number | null;
}
export const newRun = (now: number): Run => ({
  read: false, ppe: [], bare: false, seen: [], closer: false, pages: [], boxes: false, count: null, marked: [], cause: null, firstCause: null, action: null, say: null,
  carry: [], held: [], kept: false, binned: false, order: null, closed: false, startedAt: now, endedAt: null,
});

export type Act =
  | { do: "read" }
  | { do: "wear"; item: Ppe }
  | { do: "enter" }
  | { do: "look"; old: string }
  | { do: "closer" }
  | { do: "page"; page: number }
  | { do: "boxes" }
  | { do: "count"; n: number }
  | { do: "mark"; what: Source }
  | { do: "cause"; cause: Cause }
  | { do: "action"; action: Action }
  | { do: "say"; say: Say }
  | { do: "tag"; box: string }
  | { do: "untag"; box: string }
  | { do: "hold" }
  | { do: "keep" }
  | { do: "waste" }
  | { do: "order"; order: boolean }
  | { do: "close"; now: number };

/** What the person did, written down. Mistakes are allowed; the marks speak at the end. */
export function act(s: Scenario, r: Run, a: Act): Run {
  if (r.closed) return r;
  switch (a.do) {
    case "read":
      return { ...r, read: true };
    case "wear":
      return { ...r, ppe: addTo(r.ppe, a.item) };
    case "enter":
      return r.ppe.length < 3 ? { ...r, bare: true } : r;
    case "look":
      return r.binned ? r : { ...r, seen: addTo(r.seen, a.old), bare: r.bare || !r.ppe.includes("gloves") };
    case "closer":
      return { ...r, closer: true };
    case "page":
      return { ...r, pages: addTo(r.pages, a.page) };
    case "boxes":
      return { ...r, boxes: true };
    case "count": {
      const away = [...r.carry, ...r.held];
      return { ...r, count: { n: a.n, truth: mineIn(s).filter((b) => !away.includes(b.id)).reduce((n, b) => n + b.pcs, 0) } };
    }
    case "mark":
      return { ...r, marked: r.marked.includes(a.what) ? r.marked.filter((x) => x !== a.what) : [...r.marked, a.what] };
    case "cause":
      return { ...r, cause: a.cause, firstCause: r.firstCause ?? a.cause };
    case "action":
      return a.action === r.action ? r : { ...r, action: a.action, say: null };
    case "say":
      return { ...r, say: a.say };
    case "tag":
      return r.held.includes(a.box) ? r : { ...r, carry: addTo(r.carry, a.box) };
    case "untag":
      return { ...r, carry: r.carry.filter((b) => b !== a.box) };
    case "hold":
      return { ...r, held: [...r.held, ...r.carry], carry: [] };
    case "keep":
      return r.binned ? r : { ...r, kept: true };
    case "waste":
      return r.kept ? r : { ...r, binned: true };
    case "order":
      return { ...r, order: a.order };
    case "close":
      return { ...r, closed: true, endedAt: a.now };
  }
}

/** Which of the four places have been looked at properly. */
export const looked = (s: Scenario, r: Run): Source[] => {
  const done: Record<Source, boolean> = { old: r.seen.length >= enough(s), cards: r.pages.length === s.changes.length, boxes: r.boxes, record: !!r.count };
  return (Object.keys(SOURCES) as Source[]).filter((k) => done[k]);
};
/** Pieces in the app: as recorded, or as counted once the record was corrected. */
export const inApp = (s: Scenario, r: Run) => (r.action === "record" && r.count ? r.count.n : s.app);
export const onHold = (s: Scenario, r: Run) => mineIn(s).filter((b) => r.held.includes(b.id)).reduce((n, b) => n + b.pcs, 0);

const since = (s: Scenario) => shortDate(s.changes[0].at);
const SEEN: Record<Look, string> = { rust: "Rusty and wet inside", burnt: "Burnt blue, grease dry and black", dents: "Hammer marks on the ring", fake: "Wrong name on the seal, rough inside", even: "Worn evenly" };
/** Three ways to say it: the facts, too little, or telling someone else how to do their work. */
export function sayText(s: Scenario, action: Action, say: Say): string {
  const many = s.old.filter((o) => o.look !== "even").length;
  const look = SEEN[LOOK[s.cause]];
  const last = s.changes[s.changes.length - 1];
  const all = s.old.length;
  if (action === "maintenance")
    return {
      facts: `${s.machine}: ${all} bearings ${s.code} since ${since(s)}. ${look}${many < all ? ` on ${many} of them` : ""}. Old ones are kept on the bench.`,
      vague: `The ${s.machine} uses too many bearings. Please have a look.`,
      repair: `Please change the shaft on the ${s.machine}, and use better bearings next time.`,
    }[say];
  if (action === "supplier") {
    const no = (s.bad ?? s.old[s.old.length - 1].batch).no;
    return {
      facts: `Batch ${no}: ${many || all} bearings ${s.code} failed since ${since(s)}. ${look}. Boxes are on hold, old parts are kept.`,
      vague: `Your bearings are bad. We want our money back.`,
      repair: `Please send 10 more ${s.code} from batch ${no} as soon as you can.`,
    }[say];
  }
  if (action === "record")
    return {
      facts: `Job ${last.job} on ${shortDate(last.at)} took ${last.qty}. The record says ${s.takes.filter((t) => t.job === last.job).reduce((n, t) => n + t.qty, 0)}. The bin was counted.`,
      vague: `The stock was wrong. Corrected.`,
      repair: `Shift workers must stop using the app without training.`,
    }[say];
  return {
    facts: `${last.reason} on ${shortDate(last.at)}: ${last.qty} changed on job ${last.job}. ${SEEN.even}, record agrees with the bin.`,
    vague: `Looks fine to me.`,
    repair: `Please use fewer bearings on the ${s.machine}.`,
  }[say];
}

const WHY: Record<Cause, string> = {
  water: "The old bearings were rusty and the job cards said wet.",
  dry: "The steel was burnt blue, the grease was dry and black, and the cards said hot.",
  fitting: "There were hammer marks on the rings and the cards said they were hammered in.",
  batch: "Every bad bearing had a wrong name on its seal and came from one batch.",
  record: "The bin held more than the app said, and the job card shows how many were really used.",
  normal: "The bearings were worn evenly and a planned service changed the whole set.",
};

export function marks(s: Scenario, r: Run): Mark[] {
  const [a, b] = PROOF[s.cause];
  const bad = badBoxes(s).map((x) => x.id);
  const wrongHeld = r.held.filter((x) => !bad.includes(x));
  const need = goodStock(s) < s.low;
  const right = rightAction[s.cause];
  const ignored = isReal(s.cause) && (r.action === null || r.action === "nothing");
  return [
    { id: "ppe", label: "Safety gear on first", points: 10, ok: !r.bare && r.ppe.length === 3, fix: "Put on shoes, vest and gloves before you hold old parts or go between the racks. Broken bearings are sharp." },
    { id: "old", label: "Looked closely at the old bearings", points: 10, ok: r.seen.length >= enough(s) && r.closer, fix: `Pick up at least ${enough(s)} old bearings and put one under the magnifier.` },
    { id: "cards", label: "Read every job card", points: 5, ok: r.pages.length === s.changes.length, fix: `There were ${s.changes.length} job cards on the clipboard. Turn the pages.` },
    { id: "boxes", label: "Checked the used boxes", points: 5, ok: r.boxes, fix: "The used boxes show if the parts came from one batch or from several." },
    { id: "count", label: "Counted the bin", points: 10, ok: !!r.count && r.count.n === r.count.truth, fix: r.count ? `You typed ${r.count.n}, but there were ${r.count.truth} pieces.` : "First ask: is the record right? Count the bin and compare it with the app." },
    { id: "cause", label: "Found the cause the first time", points: 15, ok: r.firstCause === s.cause, fix: `It was: ${CAUSES[s.cause].toLowerCase()}. ${WHY[s.cause]}` },
    { id: "evidence", label: "Marked the evidence that shows it", points: 10, ok: r.marked.includes(a) && r.marked.includes(b) && r.marked.length <= 3, fix: `Mark what shows the cause: ${SOURCES[a].toLowerCase()} and ${SOURCES[b].toLowerCase()}.` },
    { id: "action", label: "Did the right thing about it", points: 15, critical: ignored, ok: r.action === right, fix: ignored ? "A real problem was closed and nobody was told. The machine will stop again." : `The right step was: ${ACTIONS[right].toLowerCase()}.` },
    { id: "say", label: "Said the facts", points: 5, ok: r.say === "facts", fix: "Say how many, which part, since when and what you saw. Leave the repair to maintenance." },
    {
      id: "hold", label: s.bad ? "Put the whole bad batch on hold" : "Left good stock in its bin", points: 5, ok: !wrongHeld.length && bad.every((x) => r.held.includes(x)),
      fix: wrongHeld.length ? `${wrongHeld.join(" and ")} ${wrongHeld.length > 1 ? "were" : "was"} good stock. Hold only the bad batch.` : `Batch ${s.bad?.no} was still in the bin. The next fitter would use it.`,
    },
    { id: "keep", label: "Kept the old bearings", points: 5, critical: r.binned, ok: r.kept, fix: r.binned ? "The old bearings went in the waste bin. Without them nobody can check the cause." : "Tag the old bearings, so nobody throws them away." },
    { id: "stock", label: "Made sure there is enough good stock", points: 5, ok: r.order === need, fix: need ? `Only ${goodStock(s)} good ones are left and the reorder point is ${s.low}. Order more.` : `${goodStock(s)} good ones are left and the reorder point is ${s.low}. No order was needed.` },
  ];
}
export const result = (s: Scenario, r: Run) => verdict(marks(s, r));

const TIP: Record<Cause, Partial<Record<Source, string>>> = {
  water: { old: "They are rusty inside. Healthy steel is bright.", cards: "The cards say wet. The guess below is not a fact." },
  dry: { old: "Blue steel and black, dry grease mean it ran hot.", cards: "The cards say hot. The guess below is not a fact." },
  fitting: { old: "The rings have hammer marks.", cards: "The cards say they were hammered in." },
  batch: { old: "The bad ones have PRECISON on the seal. One letter is missing.", boxes: "The bad ones all came from one batch." },
  record: { record: "The bin holds more than the app says.", cards: "The card shows how many were really used." },
  normal: { old: "They are worn evenly. That is healthy.", cards: "A planned service changed the whole set." },
};
const MARK_AT: Record<Source, string | null> = { old: "old", cards: "cards", boxes: "boxes", record: null };

/** The next thing to do, for the guided run. */
export function nextStep(s: Scenario, r: Run): Step {
  const bin = `bin:${binOf(s)}`;
  const proof = PROOF[s.cause];
  const mark = (what: Source): Step | null =>
    proof.includes(what) && !r.marked.includes(what) ? { id: `mark-${what}`, title: what === "record" ? "Mark the record as evidence" : `Mark the ${SOURCES[what].toLowerCase()} as evidence`, hint: TIP[s.cause][what]!, at: MARK_AT[what] } : null;
  if (!r.read) return { id: "read", title: "Read the warning", hint: "It is on your handheld.", at: null };
  if (r.ppe.length < 3) return { id: "ppe", title: "Put on your safety gear", hint: "Shoes, vest and gloves, by the door.", at: r.ppe.includes("shoes") ? (r.ppe.includes("vest") ? "gloves" : "vest") : "shoes" };
  const left = enough(s) - r.seen.length;
  if (left > 0) return { id: "old", title: "Look at the old bearings", hint: `They are on the workbench. Pick up ${r.seen.length ? `${left} more` : enough(s)}.`, at: "old" };
  if (!r.closer) return { id: "closer", title: "Use the magnifier", hint: "Pick up a bearing and press Magnifier.", at: "old" };
  const m1 = mark("old");
  if (m1) return m1;
  if (!r.kept) return { id: "keep", title: "Keep the old bearings", hint: "Put a keep tag on the tray, so nobody throws them away.", at: "old" };
  if (r.pages.length < s.changes.length) return { id: "cards", title: s.changes.length > 1 ? `Read all ${s.changes.length} job cards` : "Read the job card", hint: "On the counter. Look for what was found.", at: "cards" };
  const m2 = mark("cards");
  if (m2) return m2;
  if (!r.boxes) return { id: "boxes", title: "Check the used boxes", hint: "In the tray on the counter. Compare the batch numbers.", at: "boxes" };
  const m3 = mark("boxes");
  if (m3) return m3;
  if (!r.count || r.count.n !== r.count.truth) return { id: "count", title: r.count ? "Count again" : "Count the stock", hint: `Go to ${binOf(s)}. Add up the pieces on the labels and type the total.`, at: bin };
  const m4 = mark("record");
  if (m4) return m4;
  if (r.cause !== s.cause) return { id: "cause", title: r.cause ? "That does not fit the evidence" : "Choose the cause", hint: WHY[s.cause], at: null };
  if (r.action !== rightAction[s.cause]) return { id: "action", title: r.action ? "Choose again" : "Choose what to do", hint: s.cause === "batch" ? "The bad parts must not be used, and the supplier must know." : isReal(s.cause) ? "Maintenance repairs the machine, not you." : s.cause === "record" ? "The app must show what is really there." : "Nothing is wrong here.", at: null };
  if (r.say !== "facts") return { id: "say", title: r.say ? "Say it better" : "Choose the message", hint: "Give the facts: how many, since when, what you saw.", at: null };
  const out = badBoxes(s).filter((b) => !r.carry.includes(b.id) && !r.held.includes(b.id));
  if (out.length) return { id: "tag", title: `Take out batch ${s.bad!.no}`, hint: `Pick up each box of this batch in ${binOf(s)} and tag it.`, at: bin };
  if (r.carry.length) return { id: "hold", title: "Bring them to the hold shelf", hint: "It is by the right wall, behind the trolley.", at: "hold" };
  if (r.order !== goodStock(s) < s.low) return { id: "stock", title: r.order === null ? "Is there enough good stock?" : "Look at the numbers again", hint: "Compare the good stock with the reorder point.", at: null };
  return { id: "close", title: "Close the warning", hint: "Press Checked on the handheld.", at: null };
}
