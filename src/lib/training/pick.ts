// The rules of the first simulation: a filler has stopped, and the new storekeeper must hand over the right bearing.
// Nothing here draws anything, so the rules can be tested without the 3D room.

/** Ball bearings with their real standard sizes in mm: hole x outside x width (ISO 15). */
export interface Bearing {
  code: string;
  bore: number;
  outer: number;
  width: number;
  seal: "2RS" | "ZZ";
  bin: string;
}
const SIZES: [string, number, number, number][] = [
  ["6004", 20, 42, 12],
  ["6204", 20, 47, 14],
  ["6304", 20, 52, 15],
  ["6005", 25, 47, 12],
  ["6205", 25, 52, 15],
  ["6305", 25, 62, 17],
  ["6006", 30, 55, 13],
  ["6206", 30, 62, 16],
  ["6306", 30, 72, 19],
];
export const BEARINGS: Bearing[] = SIZES.flatMap(([n, bore, outer, width]) =>
  (n[1] === "2" ? (["2RS", "ZZ"] as const) : (["2RS"] as const)).map((seal) => ({ code: `${n}-${seal}`, bore, outer, width, seal, bin: "" })),
).map((b, i) => ({ ...b, bin: `B2-${i + 1}` }));
export const bearing = (code: string) => BEARINGS.find((b) => b.code === code)!;

export interface StockBox {
  id: string;
  code: string;
  received: string;
  pcs: number;
  damaged: boolean;
}
export interface Scenario {
  code: string;
  need: number;
  machine: string;
  job: string;
  boxes: StockBox[];
}
export const MACHINES = ["A3S Filler", "Straw applicator", "Packer"];
/** Invented parts lists. Every machine uses all the 62 bearings, so its name alone never gives the answer away. */
const FITS: Record<string, string[]> = { "A3S Filler": ["6304", "6005"], "Straw applicator": ["6004", "6305"], Packer: ["6006", "6306"] };
export const machinesOf = (b: Bearing) => MACHINES.filter((m) => b.code.startsWith("62") || FITS[m].includes(b.code.slice(0, 4)));

/** The handheld's search: a code, sizes in mm or a machine name, in any order. `machine` is set when one was named. */
export function findParts(q: string): { list: Bearing[]; machine: string | null } {
  const words = q.toLowerCase().replace(/[x*×]/g, " ").split(/[\s-]+/).filter((w) => w && !["mm", "machine"].includes(w) && !"bearings".startsWith(w));
  const named = MACHINES.filter((m) => words.some((w) => w.length > 1 && !/^\d+$/.test(w) && m.toLowerCase().includes(w)));
  const machine = named.length === 1 ? named[0] : null;
  const rest = machine ? words.filter((w) => /^\d+$/.test(w) || !machine.toLowerCase().includes(w)) : words;
  return { machine, list: BEARINGS.filter((b) => (!machine || machinesOf(b).includes(machine)) && rest.every((w) => `${b.code} ${b.bore} ${b.outer} ${b.width}`.toLowerCase().includes(w))) };
}
export const REASONS = ["Breakdown repair", "Planned maintenance", "Wear replacement"];

/** A small repeatable random, so a run can be drawn again from its number. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Run 0 is always the guided one. Any other number changes the bearing, the amount, the dates and the machine. */
export function makeScenario(seed: number): Scenario {
  const r = seeded(seed + 11);
  const code = seed === 0 ? "6204-2RS" : ["6204-2RS", "6205-2RS", "6206-2RS"][Math.floor(r() * 3)];
  const day = (m: number) => `2026-${String(m).padStart(2, "0")}-${String(2 + Math.floor(r() * 26)).padStart(2, "0")}`;
  let n = 140;
  const id = () => `BX-0${(n += 3 + Math.floor(r() * 9))}`;
  const boxes = BEARINGS.flatMap((b) => {
    const list = (b.code === code ? [[2, true], [5, false], [9, false]] : [[4, false], [8, false]]) as [number, boolean][];
    const made = list.map(([m, damaged]) => ({ id: id(), code: b.code, received: day(m), pcs: 4 + Math.floor(r() * 5), damaged }));
    // the oldest never simply stands on the left
    return r() < 0.5 && seed !== 0 ? made.reverse() : [made[1], made[0], ...made.slice(2)];
  });
  return { code, need: seed === 0 ? 2 : 1 + Math.floor(r() * 3), machine: MACHINES[seed === 0 ? 0 : Math.floor(r() * 3)], job: `WR-${2100 + Math.floor(r() * 800)}`, boxes };
}

export type Ppe = "shoes" | "vest" | "gloves";
export type Dim = "bore" | "outer" | "width";
export interface Run {
  ppe: Ppe[];
  /** went between the racks before all three were on */
  enteredBare: boolean;
  readJob: boolean;
  measured: Dim[];
  /** the part open on the handheld, and the first one ever chosen */
  chosen: string | null;
  firstChosen: string | null;
  sizedFirst: boolean;
  shelf: string | null;
  wrongShelf: number;
  aside: string[];
  wrongAside: number;
  taken: { box: string; qty: number } | null;
  logged: { qty: number; machine: string; reason: string } | null;
  handed: boolean;
  startedAt: number;
  endedAt: number | null;
}
export const newRun = (now: number): Run => ({
  ppe: [], enteredBare: false, readJob: false, measured: [], chosen: null, firstChosen: null, sizedFirst: false, shelf: null, wrongShelf: 0,
  aside: [], wrongAside: 0, taken: null, logged: null, handed: false, startedAt: now, endedAt: null,
});

export type Act =
  | { do: "wear"; item: Ppe }
  | { do: "enter" }
  | { do: "readJob" }
  | { do: "measure"; dim: Dim }
  | { do: "choose"; code: string }
  | { do: "scanShelf"; bin: string }
  | { do: "aside"; box: string }
  | { do: "take"; box: string; qty: number }
  | { do: "putBack" }
  | { do: "log"; qty: number; machine: string; reason: string }
  | { do: "hand"; now: number };

const add = <T,>(list: T[], x: T) => (list.includes(x) ? list : [...list, x]);

/** What the person did, written down. It never stops a mistake: the marks do that at the end, as real work would. */
export function act(s: Scenario, r: Run, a: Act): Run {
  if (r.handed) return r;
  switch (a.do) {
    case "wear":
      return { ...r, ppe: add(r.ppe, a.item) };
    case "enter":
      return r.ppe.length < 3 ? { ...r, enteredBare: true } : r;
    case "readJob":
      return { ...r, readJob: true };
    case "measure":
      return { ...r, measured: add(r.measured, a.dim) };
    case "choose":
      return {
        ...r,
        chosen: a.code,
        firstChosen: r.firstChosen ?? a.code,
        // the hole alone fits three bearings, so the outside has to be measured too
        sizedFirst: r.firstChosen ? r.sizedFirst : r.measured.includes("bore") && r.measured.includes("outer"),
        shelf: a.code === r.chosen ? r.shelf : null,
      };
    case "scanShelf": {
      if (!r.chosen) return r;
      const right = bearing(r.chosen).bin === a.bin;
      return right ? { ...r, shelf: a.bin } : { ...r, wrongShelf: r.wrongShelf + 1 };
    }
    case "aside": {
      const box = s.boxes.find((b) => b.id === a.box)!;
      return { ...r, aside: add(r.aside, a.box), wrongAside: r.wrongAside + (box.damaged ? 0 : 1) };
    }
    case "take":
      return r.taken || r.aside.includes(a.box) ? r : { ...r, taken: { box: a.box, qty: a.qty } };
    case "putBack":
      return { ...r, taken: null, logged: null };
    case "log":
      return r.taken ? { ...r, logged: { qty: a.qty, machine: a.machine, reason: a.reason } } : r;
    case "hand":
      return r.taken ? { ...r, handed: true, endedAt: a.now } : r;
  }
}

export interface Mark {
  id: string;
  label: string;
  points: number;
  ok: boolean;
  /** shown when it went wrong: what happened and what to do next time */
  fix: string;
  /** failing this fails the whole run, whatever the score */
  critical?: boolean;
}
export const PASS = 80;

/** The box that should be used: the oldest one that is not damaged. */
export const bestBox = (s: Scenario, code: string) =>
  s.boxes.filter((b) => b.code === code && !b.damaged).sort((a, b) => a.received.localeCompare(b.received))[0];

export function marks(s: Scenario, r: Run): Mark[] {
  const box = s.boxes.find((b) => b.id === r.taken?.box);
  const want = bearing(s.code);
  const bad = s.boxes.find((b) => b.code === s.code && b.damaged)!;
  return [
    { id: "ppe", label: "Safety gear on before going in", points: 10, ok: !r.enteredBare && r.ppe.length === 3, fix: "Put on the shoes, vest and gloves before you go between the racks." },
    { id: "job", label: "Read the job card", points: 5, ok: r.readJob, fix: "The job card says how many are needed and for which machine." },
    { id: "size", label: "Measured the worn part before searching", points: 10, ok: r.sizedFirst, fix: "Measure the hole and the outside. Three bearings share each hole size." },
    { id: "part", label: "Chose the right part the first time", points: 15, ok: r.firstChosen === s.code, fix: `The part was ${s.code}: ${want.bore} mm hole, ${want.outer} mm outside, rubber seals.` },
    { id: "shelf", label: "Went to the right shelf", points: 10, ok: r.wrongShelf === 0 && !!r.shelf, fix: `Scan the shelf before you take anything. ${s.code} lies in ${want.bin}.` },
    { id: "oldest", label: "Used the oldest good box", points: 15, ok: !!box && box.id === bestBox(s, box.code)?.id, fix: "Read the date on every box. Use the oldest one that is not damaged." },
    { id: "damaged", label: "Set the damaged box aside", points: 10, ok: r.aside.includes(bad.id) && r.wrongAside === 0, fix: r.wrongAside ? "A good box was set aside too. Only damaged stock goes in the red bin." : `${bad.id} was wet and crushed. Put damaged stock in the red bin so nobody uses it.` },
    { id: "qty", label: "Took the right amount", points: 10, ok: r.taken?.qty === s.need, fix: `The job card asked for ${s.need}.` },
    {
      id: "log", label: "Recorded it before handing over", points: 15, critical: !r.logged,
      ok: !!r.logged && r.logged.qty === r.taken?.qty && r.logged.machine === s.machine && r.logged.reason === "Breakdown repair",
      fix: r.logged ? `The record should say ${r.taken?.qty} for the ${s.machine}, breakdown repair.` : "The part left the store with no record. The stock number is now wrong for everyone.",
    },
    // no points: a wrong part on the machine is a fail by itself
    { id: "handed", label: "Handed over the right part", points: 0, critical: true, ok: box?.code === s.code && !box.damaged, fix: box?.damaged ? "Damaged bearings went to the machine. They would fail early." : `${box?.code ?? "Nothing"} does not fit. The machine stays stopped.` },
  ];
}

export function result(s: Scenario, r: Run) {
  const list = marks(s, r);
  const score = list.reduce((n, m) => n + (m.ok ? m.points : 0), 0);
  const failed = list.filter((m) => !m.ok && m.critical);
  return { list, score, failed, passed: score >= PASS && !failed.length };
}

/** The next thing to do, for the guided run. `at` is where in the room to look. */
export function nextStep(s: Scenario, r: Run): { id: string; title: string; hint: string; at: string } {
  const good = r.chosen === s.code;
  const bad = s.boxes.find((b) => b.code === s.code && b.damaged)!;
  if (!r.readJob) return { id: "job", title: "Read the job card", hint: "It is on the counter.", at: "job" };
  if (r.ppe.length < 3) return { id: "ppe", title: "Put on your safety gear", hint: "Shoes, vest and gloves, by the door.", at: r.ppe.includes("shoes") ? (r.ppe.includes("vest") ? "gloves" : "vest") : "shoes" };
  if (!r.measured.includes("bore") || !r.measured.includes("outer")) return { id: "size", title: "Measure the worn bearing", hint: "The code is rubbed off. Measure the hole and the outside.", at: "worn" };
  if (!good) return { id: "part", title: r.chosen ? "That is not the right one" : "Find the part on the handheld", hint: "Match both sizes, then the seal: this one has rubber seals (2RS).", at: "worn" };
  if (!r.shelf) return { id: "shelf", title: "Scan the shelf label", hint: `Go to ${bearing(s.code).bin}: rack B, bay 2, place ${bearing(s.code).bin.split("-")[1]}.`, at: `bin:${bearing(s.code).bin}` };
  if (!r.aside.includes(bad.id) && !r.taken) return { id: "damaged", title: "Check every box", hint: "Read the dates and look for damage. Set a damaged box aside.", at: `bin:${bearing(s.code).bin}` };
  if (!r.taken) return { id: "take", title: "Take from the oldest good box", hint: `The job card asked for ${s.need}.`, at: `bin:${bearing(s.code).bin}` };
  if (!r.logged) return { id: "log", title: "Record it now", hint: "Amount, machine and reason, on the handheld.", at: `bin:${bearing(s.code).bin}` };
  return { id: "hand", title: "Hand it over", hint: "Put it in the tray on the counter.", at: "tray" };
}
