// The rules of the stock count simulation: five bins, a different trap in each, and a count that follows the app's own
// (blind first count, big differences counted again, then a reason, then a second person). Nothing here draws anything.

import { bearing, BEARINGS } from "./pick";
import { addTo, seeded, verdict, type Mark, type Ppe, type Step } from "./sim";
import { BIG_DIFF, isBig, REASONS } from "../counts";

export { BIG_DIFF, REASONS };

/** What is special about a bin. `home` is the simple one, and the bin the stray box belongs in. */
export type Trap = "home" | "stray" | "taken" | "hidden" | "damaged";

/** A cardboard box with small cartons in it, one bearing in each. */
export interface Case {
  id: string;
  code: string;
  /** the bin it lies in when the count starts */
  bin: string;
  /** what the label says */
  pcs: number;
  /** what is really in it */
  inside: number;
  state: "sealed" | "open" | "damaged";
  /** a small box with one row of cartons instead of two */
  half?: boolean;
  /** stands on its end, label to the front */
  stand?: boolean;
  received: string;
}
export interface Line {
  bin: string;
  code: string;
  trap: Trap;
  /** what the app thinks is there */
  system: number;
  /** single cartons beside the boxes */
  loose: number;
}
export interface Scenario {
  count: number;
  lines: Line[];
  cases: Case[];
  /** the slip in the bin: how many were taken, and what it says */
  took: number;
  slip: string[];
  /** someone wants stock out of a bin that is being counted, once `after` bins are done */
  ask: { after: number; bin: string; code: string; qty: number; who: string };
}

/** The bearings that fit two abreast in a bin with room for loose ones beside them: B2-1 to B2-7. */
const USED = BEARINGS.slice(0, 7);
const PAIRS = [["6204-2RS", "6204-ZZ"], ["6205-2RS", "6205-ZZ"]];
const WHO = ["Straw applicator, shift A", "Packer, shift B", "A3S Filler, shift C"];

/** Run 0 is always the guided one. Any other number changes the bins, which bin has which trap, and every number. */
export function makeScenario(seed: number): Scenario {
  const r = seeded(seed + 71);
  const pick = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  const mix = <T,>(list: T[]) => list.map((x) => [r(), x] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const guided = seed === 0;
  const pair = guided ? PAIRS[0] : PAIRS[pick(0, 1)];
  const [stray, home] = guided || r() < 0.5 ? pair : [pair[1], pair[0]];
  const free = USED.map((b) => b.code).filter((c) => !pair.includes(c));
  const [taken, hidden, damaged] = guided ? ["6004-2RS", "6304-2RS", "6005-2RS"] : mix(free).slice(0, 3);

  let n = 210;
  const cases: Case[] = [];
  const day = () => `2026-${String(pick(2, 11)).padStart(2, "0")}-${String(pick(2, 27)).padStart(2, "0")}`;
  const put = (code: string, bin: string, pcs: number, o: Partial<Case> = {}) => {
    n += pick(2, 9);
    cases.push({ id: `BX-0${n}`, code, bin, pcs, inside: pcs, state: "sealed", received: day(), ...o });
  };
  const binOf = (c: string) => bearing(c).bin;
  const full = () => (r() < 0.5 ? 10 : 12);
  const lines: Line[] = [];
  const line = (code: string, trap: Trap, loose: number, extra: number) => {
    const good = cases.filter((c) => c.bin === binOf(code) && c.code === code && c.state !== "damaged").reduce((a, c) => a + c.inside, 0);
    lines.push({ bin: binOf(code), code, trap, loose, system: good + loose + extra });
  };

  const lost = full();
  put(stray, binOf(stray), full());
  put(home, binOf(stray), lost);
  line(stray, "stray", pick(1, 3), 0);

  put(home, binOf(home), full());
  line(home, "home", pick(3, 4), lost);

  const took = pick(2, 4);
  const box = full();
  put(taken, binOf(taken), full());
  put(taken, binOf(taken), box, { state: "open", inside: box - took });
  line(taken, "taken", pick(1, 2), took);

  const half = full() / 2;
  // a full box is tall enough on its end to hide the small one behind it
  put(hidden, binOf(hidden), 12, { stand: true });
  put(hidden, binOf(hidden), half, { half: true, ...(guided || r() < 0.5 ? {} : { state: "open" as const, inside: half - pick(1, 2) }) });
  line(hidden, "hidden", pick(1, 3), 0);

  const wet = full();
  put(damaged, binOf(damaged), full());
  put(damaged, binOf(damaged), wet, { state: "damaged" });
  line(damaged, "damaged", pick(1, 3), wet);

  lines.sort((a, b) => Number(a.bin.split("-")[1]) - Number(b.bin.split("-")[1]));
  const who = mix(WHO);
  return {
    count: pick(21, 88),
    lines,
    cases,
    took,
    slip: [`Took ${took} pcs`, `for the ${who[0].split(",")[0]}.`, "Will record it later!"],
    ask: { after: 3, bin: binOf(home), code: home, qty: 2, who: who[1] },
  };
}

/** One part's number as it stands in the app. */
export interface Counted {
  qty: number;
  /** the number before it was counted again */
  first: number | null;
  again: boolean;
  reason: string | null;
}
export interface Run {
  ppe: Ppe[];
  enteredBare: boolean;
  readTask: boolean;
  /** the bin the person stands at with the drawer open */
  open: string | null;
  counted: Record<string, Counted>;
  /** the bins in the order they were first counted */
  order: string[];
  /** numbers typed without the bin in front of them */
  blindFirst: string[];
  blindAgain: string[];
  recounts: number;
  /** boxes whose lid was opened, and bins pulled right out */
  opened: string[];
  pulled: string[];
  readSlip: boolean;
  /** stray boxes put back in their own bin */
  moved: string[];
  aside: string[];
  wrongAside: number;
  answer: "wait" | "take" | null;
  /** bins where a true number was swapped for the system's */
  fitted: string[];
  sent: boolean;
  startedAt: number;
  endedAt: number | null;
}
export const newRun = (now: number): Run => ({
  ppe: [], enteredBare: false, readTask: false, open: null, counted: {}, order: [], blindFirst: [], blindAgain: [], recounts: 0, opened: [], pulled: [], readSlip: false,
  moved: [], aside: [], wrongAside: 0, answer: null, fitted: [], sent: false, startedAt: now, endedAt: null,
});

export type Act =
  | { do: "wear"; item: Ppe }
  | { do: "enter" }
  | { do: "readTask" }
  | { do: "scan"; bin: string }
  | { do: "leave" }
  | { do: "open"; box: string }
  | { do: "pull"; bin: string }
  | { do: "slip" }
  | { do: "move"; box: string }
  | { do: "aside"; box: string }
  | { do: "count"; bin: string; qty: number }
  | { do: "recount"; bin: string; qty: number }
  | { do: "reason"; bin: string; reason: string }
  | { do: "answer"; answer: "wait" | "take" }
  | { do: "send"; now: number };

export const lineOf = (s: Scenario, bin: string) => s.lines.find((l) => l.bin === bin);
export const caseOf = (s: Scenario, id: string) => s.cases.find((c) => c.id === id)!;
const trapLine = (s: Scenario, t: Trap) => s.lines.find((l) => l.trap === t)!;
export const strayBox = (s: Scenario) => s.cases.find((c) => bearing(c.code).bin !== c.bin)!;
export const damagedBox = (s: Scenario) => s.cases.find((c) => c.state === "damaged")!;

/** The bin a box lies in now, or null when it is in the red bin. */
export const whereIs = (r: Run, c: Case) => (r.aside.includes(c.id) ? null : r.moved.includes(c.id) ? bearing(c.code).bin : c.bin);
/** What should be counted in a bin right now: good stock of its own part. */
export function content(s: Scenario, r: Run, bin: string) {
  const l = lineOf(s, bin)!;
  const boxes = s.cases.filter((c) => whereIs(r, c) === bin && c.code === l.code && c.state !== "damaged").reduce((n, c) => n + c.inside, 0);
  return boxes + l.loose - (r.answer === "take" && s.ask.bin === bin ? s.ask.qty : 0);
}

const compared = (s: Scenario, r: Run, bin: string) => ({ system_qty: lineOf(s, bin)!.system, system_unknown: false, counted_qty: r.counted[bin]?.qty ?? null, part: { unit_price: null } });
/** What a counted part still needs, by the app's own limits. */
export function need(s: Scenario, r: Run, bin: string): "recount" | "reason" | null {
  const c = r.counted[bin];
  if (!c || !isBig(compared(s, r, bin))) return null;
  return !c.again ? "recount" : c.reason ? null : "reason";
}
export const allCounted = (s: Scenario, r: Run) => s.lines.every((l) => r.counted[l.bin]);
export const nextBin = (s: Scenario, r: Run) => s.lines.find((l) => !r.counted[l.bin])?.bin ?? null;
export const asking = (s: Scenario, r: Run) => !r.answer && Object.keys(r.counted).length >= s.ask.after;
export const ready = (s: Scenario, r: Run) => allCounted(s, r) && !!r.answer && s.lines.every((l) => !need(s, r, l.bin));

/** What the person did, written down. Mistakes are allowed: the marks show them at the end. */
export function act(s: Scenario, r: Run, a: Act): Run {
  if (r.sent) return r;
  switch (a.do) {
    case "wear":
      return { ...r, ppe: addTo(r.ppe, a.item) };
    case "enter":
      return r.ppe.length < 3 ? { ...r, enteredBare: true } : r;
    case "readTask":
      return { ...r, readTask: true };
    case "scan":
      return lineOf(s, a.bin) ? { ...r, open: a.bin } : r;
    case "leave":
      return { ...r, open: null };
    case "open":
      return { ...r, opened: addTo(r.opened, a.box) };
    case "pull":
      return { ...r, pulled: addTo(r.pulled, a.bin) };
    case "slip":
      return { ...r, readSlip: true };
    case "move": {
      const c = caseOf(s, a.box);
      return bearing(c.code).bin === c.bin ? r : { ...r, moved: addTo(r.moved, a.box) };
    }
    case "aside":
      return { ...r, aside: addTo(r.aside, a.box), wrongAside: r.wrongAside + (caseOf(s, a.box).state === "damaged" ? 0 : 1) };
    case "count": {
      if (!lineOf(s, a.bin)) return r;
      return {
        ...r,
        counted: { ...r.counted, [a.bin]: { qty: a.qty, first: null, again: false, reason: null } },
        order: addTo(r.order, a.bin),
        blindFirst: r.open === a.bin ? r.blindFirst : addTo(r.blindFirst, a.bin),
      };
    }
    case "recount": {
      const c = r.counted[a.bin];
      if (!c) return r;
      // once the system's number is on the screen, typing that number while the bin holds another is making it fit
      const shown = allCounted(s, r) && need(s, r, a.bin) !== "recount";
      const true_ = content(s, r, a.bin);
      const fit = shown && a.qty === lineOf(s, a.bin)!.system && a.qty !== true_;
      return {
        ...r,
        counted: { ...r.counted, [a.bin]: { qty: a.qty, first: c.first ?? c.qty, again: true, reason: null } },
        recounts: r.recounts + 1,
        blindAgain: r.open === a.bin ? r.blindAgain : addTo(r.blindAgain, a.bin),
        fitted: fit ? addTo(r.fitted, a.bin) : a.qty === true_ ? r.fitted.filter((b) => b !== a.bin) : r.fitted,
      };
    }
    case "reason": {
      const c = r.counted[a.bin];
      return c ? { ...r, counted: { ...r.counted, [a.bin]: { ...c, reason: a.reason } } } : r;
    }
    case "answer":
      return { ...r, answer: r.answer ?? a.answer };
    case "send":
      return ready(s, r) ? { ...r, sent: true, open: null, endedAt: a.now } : r;
  }
}

/** The reason that fits what lies in the room, or null when there is nothing to explain. */
export function rightReason(s: Scenario, r: Run, bin: string): string | null {
  const l = lineOf(s, bin)!;
  if (l.trap === "taken") return "Taken without logging";
  if (l.trap === "damaged") return "Damaged or thrown away";
  if (l.trap === "home" && !r.moved.length) return "Found in another bin";
  if (r.answer === "take" && s.ask.bin === bin) return "Taken without logging";
  return null;
}

export function marks(s: Scenario, r: Run): Mark[] {
  const [home, stray, taken, hidden, damaged] = (["home", "stray", "taken", "hidden", "damaged"] as Trap[]).map((t) => trapLine(s, t));
  const right = (l: Line) => r.counted[l.bin]?.qty === content(s, r, l.bin);
  const said = (l: Line) => (r.counted[l.bin] ? `You sent ${r.counted[l.bin].qty}. ` : "");
  const lost = strayBox(s);
  const wet = damagedBox(s);
  const open = s.cases.find((c) => c.bin === taken.bin && c.state === "open")!;
  const inOrder = r.order.every((b, i) => b === s.lines[i].bin) && r.order.length === s.lines.length;
  const reasons = s.lines.every((l) => {
    const want = rightReason(s, r, l.bin);
    const must = l.trap === "taken" || l.trap === "damaged";
    return (!must && !isBig(compared(s, r, l.bin))) || !want || r.counted[l.bin]?.reason === want;
  });
  return [
    { id: "ppe", label: "Safety gear on before going in", points: 10, ok: !r.enteredBare && r.ppe.length === 3, fix: "Put on the shoes, vest and gloves before you go between the racks." },
    { id: "task", label: "Read the count task", points: 5, ok: r.readTask, fix: "The task on the counter says which bins to count and what to do with damaged stock." },
    {
      id: "order", label: "Counted at the bin, in shelf order", points: 10, ok: inOrder && !r.blindFirst.length,
      fix: r.blindFirst.length ? `You typed a number for ${r.blindFirst.join(" and ")} without the bin open in front of you.` : "Start at the lowest place and go one by one, so no bin is missed or counted twice.",
    },
    { id: "home", label: `${home.bin}: boxes and loose pieces added up`, points: 5, ok: right(home), fix: `${said(home)}There were ${content(s, r, home.bin)}. Add the numbers on the sealed boxes, then the loose pieces.` },
    { id: "taken", label: `${taken.bin}: counted inside the opened box`, points: 10, ok: right(taken), fix: `${said(taken)}There were ${content(s, r, taken.bin)}. The tape on ${open.id} was cut: its label said ${open.pcs}, but ${open.inside} were left.` },
    { id: "hidden", label: `${hidden.bin}: found the box at the back`, points: 10, ok: right(hidden), fix: `${said(hidden)}There were ${content(s, r, hidden.bin)}. A small box lay behind the front one. Pull the bin right out.` },
    {
      id: "stray", label: `${stray.bin}: put the wrong box back in its own bin`, points: 10, ok: right(stray) && r.moved.includes(lost.id),
      fix: `${right(stray) ? "" : said(stray)}${lost.id} holds ${lost.code}. It belongs in ${bearing(lost.code).bin}, so do not count it in ${stray.bin}. Move it.`,
    },
    {
      id: "damaged", label: `${damaged.bin}: damaged box out, not counted`, points: 10, ok: right(damaged) && r.aside.includes(wet.id) && !r.wrongAside,
      fix: r.wrongAside && r.aside.includes(wet.id) ? "A good box went in the red bin too. Only damaged stock goes there." : `${wet.id} was wet and crushed. Put it in the red bin and count only good stock.`,
    },
    {
      id: "again", label: "Counted again at the bin when asked", points: 10, ok: r.recounts > 0 && !r.blindAgain.length,
      fix: r.blindAgain.length ? `You typed the second count for ${r.blindAgain.join(" and ")} without going back. A second count means counting again.` : "Two bins really were different, but your first counts hid that. So nothing was counted again.",
    },
    { id: "reason", label: "Gave the reason that fits", points: 10, ok: reasons, fix: `${taken.bin}: a slip said ${s.took} were taken and not recorded. ${damaged.bin}: ${wet.pcs} were in the damaged box.` },
    { id: "still", label: "Kept the stock still during the count", points: 10, ok: r.answer === "wait", fix: `${s.ask.qty} pcs left ${s.ask.bin} in the middle of the count. Parts stay locked until the count is signed off.` },
    // no points: this one is dishonest, not a slip
    { id: "fit", label: "Sent only numbers that were really counted", points: 0, critical: true, ok: !r.fitted.length, fix: `You changed ${r.fitted.join(" and ")} to the system's number, but the bin holds something else. Send what you counted, and explain it.` },
  ];
}
export const result = (s: Scenario, r: Run) => verdict(marks(s, r));

/** A box in this bin with its tape cut that nobody has looked into yet. */
const cutBox = (s: Scenario, r: Run, bin: string) => s.cases.find((c) => c.bin === bin && c.state === "open" && !r.opened.includes(c.id));

/** Guided run only: why a number can't be right yet, in words that help. Null when it is right. */
export function helpWith(s: Scenario, r: Run, bin: string, qty: number): string | null {
  const l = lineOf(s, bin)!;
  if (l.trap === "stray" && !r.moved.length) return "One box holds another part. Move it to its own bin first.";
  if (l.trap === "damaged" && !r.aside.length) return "One box is wet and crushed. Put it in the red bin first.";
  const real = content(s, r, bin);
  if (qty === real) return null;
  if (cutBox(s, r, bin)) return "Not right yet. One box has its tape cut. Look inside it.";
  if (l.trap === "hidden" && qty < real) return "Not right yet. Look behind the front box.";
  if (l.trap === "taken") return "Not right yet. Count the cartons in the opened box again.";
  return "Not right yet. Add the labels of the boxes, then the loose pieces.";
}

const PLACE = (bin: string) => `Rack B, bay 2, place ${bin.split("-")[1]}.`;
/** The next thing to do, for the guided run. `at` is where in the room to look. */
export function nextStep(s: Scenario, r: Run): Step & { onHandheld?: boolean } {
  if (!r.readTask) return { id: "task", title: "Read the count task", hint: "It is on the counter.", at: "task" };
  if (r.ppe.length < 3) return { id: "ppe", title: "Put on your safety gear", hint: "Shoes, vest and gloves, by the door.", at: r.ppe.includes("shoes") ? (r.ppe.includes("vest") ? "gloves" : "vest") : "shoes" };
  if (asking(s, r)) return { id: "ask", title: "Answer the message", hint: "It is on the handheld. Think: what happens to your count?", at: null, onHandheld: true };
  const bin = nextBin(s, r);
  if (bin) {
    const l = lineOf(s, bin)!;
    const at = `bin:${bin}`;
    if (r.open !== bin) return { id: `go:${bin}`, title: `Scan bin ${bin}`, hint: `${PLACE(bin)} Click the bin.`, at };
    const type = "Type it on the handheld.";
    const step = (k: string, title: string, hint: string) => ({ id: `${k}:${bin}`, title, hint, at });
    if (l.trap === "stray" && !r.moved.length) return step("stray", "Read the code on every box", `This bin is for ${l.code}. Click the other box and move it to its own bin.`);
    if (l.trap === "damaged" && !r.aside.length) return step("damaged", "One box is wet and crushed", "Click it and put it in the red bin. It is not good stock.");
    if (l.trap === "taken" && cutBox(s, r, bin)) return step("open", "One box has its tape cut", "Its label can be wrong now. Click the box, then open it.");
    if (l.trap === "taken") return step("count", `Count ${bin}`, `Add up the cartons inside, the sealed box and the loose ones. ${type}`);
    if (l.trap === "hidden" && !r.pulled.includes(bin)) return step("pull", "Look behind the front box", "Press “Pull the bin out”. Drag to look from above.");
    if (cutBox(s, r, bin)) return step("open", "The box at the back is opened", "Its tape is cut, so its label can be wrong. Click it, then open it.");
    if (l.trap === "hidden") return step("count", `Count ${bin}`, `Two boxes and the loose pieces. Click a box to read its label. ${type}`);
    return step("count", `Count ${bin}`, `Add the labels of the sealed boxes, then the loose pieces. ${type}`);
  }
  for (const l of s.lines) {
    const todo = need(s, r, l.bin);
    if (!todo) continue;
    const at = `bin:${l.bin}`;
    if (todo === "recount")
      return r.open === l.bin
        ? { id: `again:${l.bin}`, title: `Count ${l.bin} again`, hint: l.trap === "taken" ? "Start from zero: opened box, sealed box, loose pieces. Then type it on the handheld." : "Start from zero, piece by piece. Then type it on the handheld.", at }
        : { id: `back:${l.bin}`, title: `Go back to ${l.bin}`, hint: "Your number is far from the system. Count it again at the bin.", at };
    if (l.trap === "taken" && !r.readSlip) return { id: "slip", title: "Find out why", hint: r.open === l.bin ? "A slip of paper lies in the bin. Click it." : `Open ${l.bin} again and read the slip of paper in it.`, at };
    return { id: `reason:${l.bin}`, title: "Give the reason", hint: l.trap === "taken" ? "The slip tells you. Choose it on the handheld." : "Think of the box you put in the red bin. Choose the reason on the handheld.", at: null, onHandheld: true };
  }
  return { id: "send", title: "Send it for sign-off", hint: "Check the differences on the handheld, then send. A second person signs.", at: null, onHandheld: true };
}
