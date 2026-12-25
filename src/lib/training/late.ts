// The rules of the "late supplier" simulation: a delivery of bearings slips by some days. The storekeeper finds out how
// long the stock lasts, covers the gap (or sees that there is none), and then the days run and show what happens.
// Nothing here draws anything, so the rules can be tested without the 3D room. A day is a number counted from today.

import { ASSUMED } from "../downtime";
import { BEARINGS, bearing, type StockBox } from "./pick";
import { addTo, PER_HOUR, seeded, verdict, type Mark, type Ppe, type Step } from "./sim";

export const MACHINE = "A3S Filler";
export const OTHER = "Straw applicator";
/** Invented suppliers with invented scores. */
export const SUPPLIERS = {
  late: { name: "Selat Bearings", score: 71 },
  second: { name: "Kinta Supply", score: 88 },
  cheap: { name: "Murah Parts", score: 42 },
  zz: { name: "Sagu Trading", score: 81 },
} as const;
export const BORROW = 2;
/** The wall planner shows four weeks, Monday first. */
export const CELLS = 28;

export interface LateBox extends StockBox {
  /** what is really in it; the label says `pcs` */
  inside: number;
}
export type Kind = "cover" | "move" | "wait" | "express" | "mix";
export interface Scenario {
  kind: Kind;
  code: string;
  /** same size, other cover: does not keep water out */
  twin: string;
  order: string;
  ordered: number;
  /** the Monday the planner starts on, and which of its days is today */
  monday: string;
  today: number;
  boxes: LateBox[];
  /** the filler wears out one bearing in this many days */
  every: number;
  overhaul: { day: number; needs: number; movable: boolean; to: number };
  promised: number;
  arrives: number;
  expressDay: number;
  second: { day: number; price: number; fee: number };
  /** promises one day, comes on another */
  cheap: { day: number; really: number; price: number };
  zz: { day: number; price: number };
  /** the day the other machine needs its own bearings */
  otherDay: number;
}

export interface Plan {
  express: boolean;
  second: number;
  cheap: number;
  zz: number;
  borrow: boolean;
  moved: boolean;
}
export const NOTHING: Plan = { express: false, second: 0, cheap: 0, zz: 0, borrow: false, moved: false };

// ---- dates
export function dateOf(s: Pick<Scenario, "monday" | "today">, day: number) {
  const [y, m, d] = s.monday.split("-").map(Number);
  return new Date(y, m - 1, d + s.today + day);
}
/** "Wed 14 Oct" */
export const dayName = (s: Pick<Scenario, "monday" | "today">, day: number) => {
  const d = dateOf(s, day);
  return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()]} ${d.getDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()]}`;
};
export const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
export const rm = (n: number) => `RM ${Math.round(n).toLocaleString("en-MY")}`;

// ---- stock
export const mine = (s: Scenario) => s.boxes.filter((b) => b.code === s.code);
/** What the system believes: the labels. */
export const inSystem = (s: Scenario) => mine(s).reduce((n, b) => n + b.pcs, 0);
/** What can really be used. */
export const usable = (s: Scenario) => mine(s).reduce((n, b) => n + (b.damaged ? 0 : b.inside), 0);
/** The simple sum: pieces left for normal use, times the days each one lasts. The overhaul only counts when it comes first. */
export function lasts(s: Scenario, pieces = usable(s), moved = false) {
  const day = moved ? s.overhaul.to : s.overhaul.day;
  const taken = day < s.arrives ? s.overhaul.needs : 0;
  return { taken, left: pieces - taken, day: (pieces - taken) * s.every };
}

// ---- how the days go
export interface DayLog {
  day: number;
  /** what came in this morning, from whom */
  came: { from: keyof typeof SUPPLIERS | "express"; qty: number }[];
  used: number;
  overhaul: boolean;
  left: number;
}
export interface Stop {
  day: number;
  machine: string;
  why: "empty" | "seal" | "borrowed";
  /** full days stopped, the hours it should have packed, and what that costs with the emergency delivery */
  days: number;
  hours: number;
  lost: number;
  rescue: number;
  cost: number;
}
export interface Story {
  log: DayLog[];
  stop: Stop | null;
  spent: number;
}

export const spent = (s: Scenario, p: Plan) =>
  (p.express ? ASSUMED.express_fee : 0) + (p.second ? p.second * s.second.price + s.second.fee : 0) + p.cheap * s.cheap.price + p.zz * s.zz.price;

/** Goes through the days until the late delivery is in, or until the machine stands still. */
export function simulate(s: Scenario, p: Plan): Story {
  const comes = [
    { from: p.express ? ("express" as const) : ("late" as const), day: p.express ? s.expressDay : s.arrives, qty: s.ordered },
    ...(p.second ? [{ from: "second" as const, day: s.second.day, qty: p.second }] : []),
    ...(p.cheap ? [{ from: "cheap" as const, day: s.cheap.really, qty: p.cheap }] : []),
  ];
  const log: DayLog[] = [];
  let left = usable(s) + (p.borrow ? BORROW : 0);
  let zz = p.zz;
  let bad: number | null = null;
  const stopped = (day: number, why: Stop["why"], machine = MACHINE): Story => {
    // nobody waits for weeks: as on Planning > Downtime, someone then pays for express
    const next = Math.min(...comes.filter((c) => c.day > day).map((c) => c.day), Infinity) - day;
    const gone = Math.min(next, ASSUMED.express_days);
    const rescue = next > ASSUMED.express_days ? ASSUMED.express_fee : 0;
    const hours = gone * ASSUMED.hours_per_day;
    return { log, spent: spent(s, p), stop: { day, machine, why, days: gone, hours, lost: hours * PER_HOUR, rescue, cost: hours * PER_HOUR + rescue } };
  };
  const last = Math.max(p.express ? s.expressDay : s.arrives, s.arrives) + 1;
  const overhaul = p.moved ? s.overhaul.to : s.overhaul.day;
  for (let day = 0; day <= last; day++) {
    const came = comes.filter((c) => c.day === day).map(({ from, qty }) => ({ from, qty }));
    left += came.reduce((n, c) => n + c.qty, 0);
    const d: DayLog = { day, came, used: 0, overhaul: false, left };
    log.push(d);
    if (bad === day) return stopped(day, "seal");
    if (p.borrow && day === s.otherDay) {
      if (left < BORROW) return stopped(day, "borrowed", OTHER);
      left -= BORROW;
      d.used += BORROW;
    }
    if (day === overhaul) {
      if (left < s.overhaul.needs) return stopped(day, "empty");
      left -= s.overhaul.needs;
      d.used += s.overhaul.needs;
      d.overhaul = true;
    }
    if (day % s.every === 0) {
      if (left > 0) {
        left--;
        d.used++;
      } else if (zz > 0 && day >= s.zz.day) {
        zz--;
        // metal shields do not keep the washing water out
        bad = day + 1;
      } else return stopped(day, "empty");
    }
    d.left = left;
  }
  return { log, spent: spent(s, p), stop: null };
}
export const safe = (s: Scenario, p: Plan) => !simulate(s, p).stop && !p.zz;
/** What one stop would cost if nothing is done, or an example of three days when nothing would happen. */
export const stopCost = (s: Scenario) => simulate(s, NOTHING).stop?.cost ?? ASSUMED.express_days * ASSUMED.hours_per_day * PER_HOUR + ASSUMED.express_fee;

/** The cheapest plan that keeps every machine running. */
export function bestPlan(s: Scenario): Plan {
  const all: Plan[] = [];
  for (const moved of s.overhaul.movable ? [false, true] : [false]) {
    all.push({ ...NOTHING, moved }, { ...NOTHING, moved, express: true });
    for (let q = 1; q <= 10; q++) all.push({ ...NOTHING, moved, second: q });
  }
  return all.filter((p) => safe(s, p)).sort((a, b) => spent(s, a) - spent(s, b) || Number(a.moved) - Number(b.moved))[0];
}
/** Several ways are good. This much above the cheapest one is still sensible. */
const ROOM = 360;
export const sensible = (s: Scenario, p: Plan) => {
  const best = spent(s, bestPlan(s));
  const same = spent(s, p) - best;
  return safe(s, p) && (safe(s, NOTHING) ? same <= 0 : same <= ROOM);
};

// ---- a new situation from a number
const KINDS: Kind[] = ["cover", "move", "wait", "express", "mix"];
export function makeScenario(seed: number): Scenario {
  const r = seeded(seed + 401);
  const int = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  const kind = seed === 0 ? "cover" : KINDS[int(0, 4)];
  const code = seed === 0 ? "6204-2RS" : ["6204-2RS", "6205-2RS"][int(0, 1)];
  const monday = seed === 0 ? "2026-10-05" : ["2026-10-05", "2026-11-02"][int(0, 1)];
  const day = (m: number) => `2026-${String(m).padStart(2, "0")}-${String(int(2, 27)).padStart(2, "0")}`;
  let n = 300;
  const id = () => `BX-0${(n += int(3, 11))}`;
  const others = BEARINGS.filter((b) => b.code !== code).flatMap((b) => [3, 7].map((m) => ({ id: id(), code: b.code, received: day(m), pcs: int(4, 7), damaged: false }) as LateBox)).map((b) => ({ ...b, inside: b.pcs }));
  const weekday = (today: number, d: number) => (today + d) % 7 < 5;

  for (;;) {
    const today = seed === 0 ? 1 : int(0, 1);
    // the bin: a wet box, a box somebody took from without a record, or both
    const flaw = seed === 0 ? 2 : int(0, 2);
    const good = int(2, 5);
    const short = int(3, 5);
    const boxes: LateBox[] = [
      { id: "", code, received: day(6), pcs: good, inside: good, damaged: false },
      { id: "", code, received: day(4), pcs: short, inside: flaw === 0 ? short : 1, damaged: false },
      ...(flaw === 1 ? [] : [2].map((pcs) => ({ id: "", code, received: day(2), pcs, inside: pcs, damaged: true }))),
    ];
    const arrives = int(6, 18);
    const s: Scenario = {
      kind, code, monday, today, twin: code.replace("2RS", "ZZ"), order: `PO-0${int(380, 460)}`, ordered: 10,
      boxes: [...others, ...(r() < 0.5 ? boxes : boxes.reverse())],
      every: int(2, 4),
      overhaul: { day: int(3, 17), needs: int(1, 3), movable: kind === "move" || kind === "mix" || (kind === "wait" && r() < 0.5), to: arrives + int(2, 5) },
      promised: arrives - int(6, 10), arrives, expressDay: ASSUMED.express_days,
      second: { day: int(3, 9), price: int(48, 62), fee: 95 },
      cheap: { day: int(2, 4), really: 0, price: int(24, 32) },
      zz: { day: 1, price: int(28, 36) },
      otherDay: int(3, 12),
    };
    const run = lasts(s);
    const gap = arrives - run.day;
    const q = Math.ceil(gap / s.every);
    const second = { ...NOTHING, second: q };
    s.cheap.really = run.day + int(1, 3);
    const alone = () => simulate(s, NOTHING).stop;
    const ok =
      s.promised >= 1 && s.overhaul.to > s.overhaul.day && run.day >= 3 && s.otherDay < arrives && s.otherDay > 2 &&
      [s.promised, arrives, s.overhaul.day, s.overhaul.to, s.second.day, s.cheap.day, s.cheap.really, s.zz.day, s.otherDay].every((d) => weekday(today, d)) &&
      today + s.overhaul.to < CELLS && today + run.day < CELLS && run.taken + 1 < usable(s) &&
      // the overhaul never falls on the same day as something else, or in between the last pieces
      ![arrives, s.promised, run.day].includes(s.overhaul.day) && s.overhaul.day !== run.day && (run.taken === 0 || s.overhaul.day < run.day) &&
      (kind === "wait"
        ? gap <= -1 && gap >= -5 && !alone() && s.promised < run.day
        : gap >= 2 && gap <= 6 && alone()?.day === run.day && s.cheap.really < arrives &&
          // whoever trusts the system sees no problem at all
          lasts(s, inSystem(s)).day >= arrives &&
          (kind !== "cover" || (run.taken > 0 && s.second.day < run.day && safe(s, second))) &&
          (kind !== "move" || (run.taken > 0 && safe(s, { ...NOTHING, moved: true }) && s.second.day < run.day && safe(s, second))) &&
          (kind !== "express" || (s.second.day > run.day && s.second.day < arrives)) &&
          (kind !== "mix" || (run.taken > 0 && !safe(s, { ...NOTHING, moved: true }) && !safe(s, second) && !safe(s, { ...NOTHING, second: 10 }) && safe(s, { ...NOTHING, moved: true, second: q }))));
    if (ok && (seed !== 0 || (gap === 4 && s.every === 3 && s.overhaul.needs === 2))) {
      mine(s).forEach((b) => (b.id = id()));
      return s;
    }
  }
}

// ---- what the person does
export type Told = "maintenance" | "production";
export interface Run {
  ppe: Ppe[];
  enteredBare: boolean;
  answered: boolean;
  readMail: boolean;
  /** opened the part on the handheld */
  sawPart: boolean;
  opened: string[];
  counted: number | null;
  sawPlan: boolean;
  runsOut: number | null;
  arrives: number | null;
  askedMove: boolean;
  told: Told[];
  plan: Plan;
  /** chose to wait, on purpose */
  wait: boolean;
  record: "kept" | "changed" | null;
  followUp: number | null;
  started: boolean;
  startedAt: number;
  endedAt: number | null;
}
export const newRun = (now: number): Run => ({
  ppe: [], enteredBare: false, answered: false, readMail: false, sawPart: false, opened: [], counted: null, sawPlan: false, runsOut: null, arrives: null,
  askedMove: false, told: [], plan: NOTHING, wait: false, record: null, followUp: null, started: false, startedAt: now, endedAt: null,
});
export type Act =
  | { do: "wear"; item: Ppe }
  | { do: "enter" | "answer" | "readMail" | "sawPart" | "sawPlan" | "askMove" }
  | { do: "open"; box: string }
  | { do: "count"; pcs: number }
  | { do: "pin"; what: "runsOut" | "arrives"; day: number }
  | { do: "move"; yes: boolean }
  | { do: "tell"; who: Told }
  | { do: "plan"; change: Partial<Omit<Plan, "moved">> }
  | { do: "wait" }
  | { do: "record"; how: "kept" | "changed" }
  | { do: "followUp"; day: number }
  | { do: "start"; now: number };

/** What the person did, written down. It never stops a mistake: the days and the marks show it, as real work would. */
export function act(s: Scenario, r: Run, a: Act): Run {
  if (r.started) return r;
  switch (a.do) {
    case "wear":
      return { ...r, ppe: addTo(r.ppe, a.item) };
    case "enter":
      return r.ppe.length < 3 ? { ...r, enteredBare: true } : r;
    case "answer":
      return { ...r, answered: true };
    case "readMail":
      return { ...r, readMail: true };
    case "sawPart":
      return { ...r, sawPart: true };
    case "sawPlan":
      return { ...r, sawPlan: true };
    case "open":
      return { ...r, opened: addTo(r.opened, a.box) };
    case "count":
      return { ...r, counted: a.pcs };
    case "pin":
      return { ...r, [a.what]: a.day };
    case "askMove":
      return { ...r, askedMove: true };
    case "move":
      return { ...r, plan: { ...r.plan, moved: a.yes && s.overhaul.movable } };
    case "tell":
      return { ...r, told: addTo(r.told, a.who) };
    case "plan":
      return { ...r, plan: { ...r.plan, ...a.change }, wait: false };
    case "wait":
      return { ...r, wait: true, plan: { ...NOTHING, moved: r.plan.moved } };
    case "record":
      return { ...r, record: a.how };
    case "followUp":
      return { ...r, followUp: a.day };
    case "start":
      return { ...r, started: true, endedAt: a.now };
  }
}

/** The first delivery the plan counts on. */
export const due = (s: Scenario, p: Plan) => Math.min(p.express ? s.expressDay : s.arrives, p.second ? s.second.day : Infinity, p.cheap ? s.cheap.day : Infinity);
const rightRunOut = (s: Scenario, r: Run) => r.runsOut === lasts(s).day || (r.plan.moved && r.runsOut === lasts(s, usable(s), true).day);
/** The sum, in words. */
export function sum(s: Scenario) {
  const l = lasts(s);
  return `${l.taken ? `${usable(s)} good ones, less ${l.taken} for the overhaul, leaves ${l.left}. ` : ""}${l.left} x ${days(s.every)} = ${days(l.day)}.`;
}

export function marks(s: Scenario, r: Run): Mark[] {
  const story = simulate(s, r.plan);
  const n = usable(s);
  const l = lasts(s);
  const best = bestPlan(s);
  const by = due(s, r.plan);
  const how = [best.moved && "moving the overhaul", best.express && "express", best.second && `${best.second} pcs from ${SUPPLIERS.second.name}`].filter(Boolean).join(" and ");
  const need = safe(s, NOTHING) ? "The stock lasted until the delivery, so nothing had to be paid." : `${how[0].toUpperCase()}${how.slice(1)} would have been enough, for ${rm(spent(s, best))}.`;
  return [
    { id: "ppe", label: "Safety gear on before going in", points: 5, ok: !r.enteredBare && r.ppe.length === 3, fix: "Put on the shoes, vest and gloves before you go between the racks." },
    { id: "mail", label: "Found out exactly what is late", points: 10, ok: r.readMail, fix: "Read the email. It names the part, the order and the new date." },
    { id: "count", label: "Counted what is really there", points: 10, ok: r.counted === n && mine(s).every((b) => r.opened.includes(b.id)), fix: `Open every box, then save your count. The system said ${inSystem(s)}, but only ${n} were good.` },
    { id: "runout", label: "Worked out the day the stock runs out", points: 15, ok: rightRunOut(s, r), fix: `${sum(s)} From today that is ${dayName(s, l.day)}.` },
    { id: "arrives", label: "Marked the new delivery day", points: 5, ok: r.arrives === s.arrives, fix: `The email gave the new date: ${dayName(s, s.arrives)}.` },
    {
      id: "running", label: "Kept the machines running", points: 20, critical: true, ok: !story.stop,
      fix: !story.stop ? "" : story.stop.why === "borrowed"
        ? `The ${OTHER} needed its own bearings back and stopped. Never cover a gap with parts another machine is waiting for.`
        : story.stop.why === "seal"
          ? "Water got past the metal shields and the bearing failed. The machine stopped."
          : `The ${MACHINE} stopped for ${days(story.stop.days)}. That cost ${rm(story.stop.cost)}. ${need}`,
    },
    // no points: a wrong part is a fail by itself
    { id: "part", label: "Ordered only the exact part", points: 0, critical: true, ok: !r.plan.zz, fix: `${s.twin} is the same size, but it does not keep water out. Only ${s.code} is right.` },
    { id: "cost", label: "Spent no more than needed", points: 10, ok: sensible(s, r.plan), fix: story.stop ? need : `You spent ${rm(story.spent)}. ${need}` },
    { id: "tell", label: "Told maintenance and production early", points: 10, ok: r.told.length === 2, fix: r.told.length ? `You did not call ${r.told[0] === "production" ? "maintenance" : "production"}. Both plan their work around this machine.` : "Call maintenance and production the same day. Then they can plan around it." },
    { id: "record", label: "Recorded the delay on the order", points: 10, ok: r.record === "kept", fix: r.record ? "You changed the promised date, so the delay disappears from the supplier's score. Keep it and add the new date." : `Open ${s.order} on the handheld and add the new date. The delay then counts in the supplier's score.` },
    { id: "follow", label: "Set a day to follow up", points: 5, ok: r.followUp !== null && r.followUp >= 1 && r.followUp < by, fix: `Choose a day before the delivery on ${dayName(s, by)}, so there is still time to act.` },
  ];
}
export const result = (s: Scenario, r: Run) => verdict(marks(s, r));

/** The next thing to do, for the guided run. `at` is where in the room to look, null when it is on the handheld. */
export function nextStep(s: Scenario, r: Run): Step {
  const l = lasts(s);
  const bin = bearing(s.code).bin;
  const p = r.plan;
  const gap = s.arrives - l.day;
  const name = SUPPLIERS.second.name;
  if (!r.answered) return { id: "phone", title: "Answer the phone", hint: "It is ringing on the counter.", at: "phone" };
  if (!r.readMail) return { id: "mail", title: "Read the email", hint: "On the computer, on the counter.", at: "pc" };
  if (!r.sawPart) return { id: "part", title: "Look up the part", hint: "Press \"The part\" on the handheld.", at: null };
  if (r.ppe.length < 3) return { id: "ppe", title: "Put on your safety gear", hint: "Shoes, vest and gloves, by the door.", at: r.ppe.includes("shoes") ? (r.ppe.includes("vest") ? "gloves" : "vest") : "shoes" };
  if (!mine(s).every((b) => r.opened.includes(b.id))) return { id: "count", title: "Count what is really there", hint: `Go to ${bin}: rack B, bay 2, place ${bin.split("-")[1]}. Open every box.`, at: `bin:${bin}` };
  if (r.counted !== usable(s)) return { id: "save", title: r.counted === null ? "Save your count" : "Count again", hint: `Only the good ones: ${mine(s).filter((b) => !b.damaged).map((b) => b.inside).join(" + ")} = ${usable(s)}. Save it on the handheld.`, at: null };
  if (!rightRunOut(s, r)) return { id: "runout", title: r.runsOut === null ? "Work out when the stock runs out" : "That is not the day", hint: `${sum(s)} Put the red magnet on ${dayName(s, l.day)}.`, at: "board" };
  if (r.arrives !== s.arrives) return { id: "arrives", title: r.arrives === null ? "Mark the new delivery day" : "That is not the day", hint: `The email said ${dayName(s, s.arrives)}. Put the blue magnet there.`, at: "board" };
  if (!r.told.includes("maintenance")) return { id: "maintenance", title: "Call maintenance", hint: `On the phone. Tell them what is late${gap > 0 && l.taken ? ", and ask if the overhaul can move" : ""}.`, at: "phone" };
  if (s.kind !== "wait" && s.overhaul.movable && !p.moved && !safe(s, p)) return { id: "move", title: "Ask to move the overhaul", hint: "Call maintenance again. It takes bearings you do not have.", at: "phone" };
  if (p.zz) return { id: "cover", title: `Cancel the ${s.twin}`, hint: `Same size, other cover. Only ${s.code} is right.`, at: null };
  if (!safe(s, p)) {
    if (p.cheap || p.borrow) return { id: "cover", title: "That does not cover it", hint: p.borrow ? `The ${OTHER} needs those itself. Cancel it.` : `${SUPPLIERS.cheap.name} is late more often than on time. Cancel it.`, at: null };
    const end = l.day + (p.moved ? l.taken * s.every : 0);
    const more = Math.ceil((s.arrives - end) / s.every);
    return { id: "cover", title: `Cover ${days(s.arrives - end)}`, hint: s.kind === "express" ? `Press "Cover the gap". Only express comes before ${dayName(s, end)}.` : `One lasts ${days(s.every)}, so ${more} more ${more === 1 ? "is" : "are"} enough. Find the exact part before ${dayName(s, end)}, with a good supplier score.`, at: null };
  }
  if (!sensible(s, p)) return { id: "cover", title: "That costs more than needed", hint: safe(s, NOTHING) ? "The stock lasts until the delivery. Cancel the order and choose Wait." : `Cancel it. ${bestPlan(s).second ? `${bestPlan(s).second} pcs from ${name} are enough.` : "You are covered without it."}`, at: null };
  if (safe(s, NOTHING) && !r.wait) return { id: "cover", title: "Decide what to do", hint: `The stock lasts ${days(-gap)} longer than the delay. Press "Cover the gap", then "Wait".`, at: null };
  if (!r.told.includes("production")) return { id: "production", title: "Call production", hint: "Tell them what is late and what you did about it.", at: "phone" };
  if (r.record !== "kept") return { id: "record", title: "Record the delay", hint: `Open ${s.order} on the handheld. Keep the promised date and add the new one.`, at: null };
  if (r.followUp === null || r.followUp < 1 || r.followUp >= due(s, p)) return { id: "follow", title: "Set a day to follow up", hint: `Before the delivery on ${dayName(s, due(s, p))}, so there is still time to act.`, at: null };
  return { id: "go", title: "See what happens", hint: "Go to the wall planner and let the days run.", at: "board" };
}
