// The rules of the second simulation: a delivery stands by the door and the driver waits for a signature. Check it
// outside, sign with remarks, open and count it, keep bad pieces apart, label the good ones and shelve them.
// The words and the order of the work follow the app: purchase order, goods received note, print labels, on the shelves.
// Nothing here draws anything, so the rules can be tested without the 3D room.

import { boxRef } from "../boxes";
import { isoInDays, orderRef } from "../orders";
import { BEARINGS, bearing, type StockBox } from "./pick";
import { addTo, seeded, verdict, type Mark, type Ppe, type Step } from "./sim";

export interface Line {
  code: string;
  qty: number;
}
export interface Order {
  id: number;
  supplier: string;
  placed: string;
  lines: Line[];
}
/** One bearing in its own small printed carton. */
export interface Packet {
  id: string;
  code: string;
  damaged: boolean;
}
export interface Carton {
  id: string;
  /** "Carton 2 of 3", as printed on its label */
  no: number;
  of: number;
  /** the order line inside. null: this carton is for another company */
  line: number | null;
  packets: Packet[];
  /** the crushed, wet corner at the bottom: which way it lies from the middle. The front is z = 1. */
  crushed: { x: 1 | -1; z: 1 | -1 } | null;
  po: string;
  to: string;
  from: string;
}
export interface Scenario {
  today: string;
  order: Order;
  /** every order the handheld shows as Ordered */
  orders: Order[];
  note: { no: string; lines: Line[]; cartons: number };
  cartons: Carton[];
  /** what lies in the bins already */
  stock: StockBox[];
  /** the numbers of the new boxes, one for each order line */
  ids: string[];
}

/** Invented names. */
export const SUPPLIERS = ["Kancil Bearing Supply", "Tapir Industrial Parts", "Rusa Machine Parts"];
export const US = "DLMI Spare Parts Store";
const NEIGHBOUR = "Belimbing Foods";
/** Only bearings whose packets fit in a stock box. */
const POOL = BEARINGS.filter((b) => b.outer <= 55);
const base = (code: string) => code.slice(0, 4);
/** Codes that are easily read as this one: the other cover, or one digit different. */
export const lookalikes = (code: string) =>
  POOL.map((b) => b.code).filter((c) => c !== code && (base(c) === base(code) || (c.slice(4) === code.slice(4) && [...base(c)].filter((d, i) => d !== code[i]).length === 1)));

/** Run 0 is always the guided one. Any other number changes the order, what is wrong with it, and sometimes nothing is. */
export function makeScenario(seed: number, today = isoInDays(0)): Scenario {
  const r = seeded(seed * 7 + 211);
  const guided = seed === 0;
  const pick = <T,>(list: T[]) => list[Math.floor(r() * list.length)];
  const mix = <T,>(list: T[]) => list.map((x) => [r(), x] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);

  const small = pick(["6204", "6205"]);
  const codes = guided
    ? ["6204-2RS", "6005-2RS", "6304-2RS"]
    : mix([`${small}-${pick(["2RS", "ZZ"])}`, ...mix(["6004", "6204", "6304", "6005", "6205", "6006"].filter((b) => b !== small)).slice(0, 2).map((b) => `${b}-2RS`)]);
  const lines = codes.map((code, i) => ({ code, qty: guided ? [6, 5, 6][i] : 5 + Math.floor(r() * 2) }));

  // what is wrong, if anything
  const outside = guided ? "extra" : (["extra", "extra", "none", "none", "missing"] as const)[Math.floor(r() * 5)];
  const lost = outside === "missing" ? Math.floor(r() * 3) : -1;
  const here = mix([0, 1, 2].filter((i) => i !== lost));
  const strange = (i: number) => lookalikes(codes[i]).filter((c) => !codes.includes(c));
  const wrongAt = guided ? 0 : r() < 0.8 ? (here.find((i) => strange(i).length) ?? -1) : -1;
  const shortAt = guided ? 1 : r() < 0.75 || wrongAt < 0 ? (here.find((i) => i !== wrongAt) ?? -1) : -1;
  const crushedAt = guided ? 2 : r() < 0.75 ? pick(here) : -1;
  const wrongs = wrongAt < 0 ? 0 : guided ? 1 : 1 + Math.floor(r() * 2);
  const shorts = shortAt < 0 ? 0 : guided ? 1 : 1 + Math.floor(r() * 2);
  // a crushed carton can still hold good parts
  const hurt = crushedAt < 0 ? 0 : guided ? 2 : r() < 0.25 ? 0 : crushedAt === wrongAt || crushedAt === shortAt ? 1 : 1 + Math.floor(r() * 2);
  const swap = wrongAt < 0 ? "" : guided ? "6204-ZZ" : pick(strange(wrongAt));

  const [a, b] = guided ? [4, 7] : mix([3, 4, 5, 6, 7, 8]).slice(0, 2);
  const supplier = guided ? SUPPLIERS[0] : pick(SUPPLIERS);
  const order: Order = { id: a * 10 + b, supplier, placed: isoInDays(-14 - Math.floor(r() * 9)), lines };
  const other = (id: number, name: string, days: number): Order => ({ id, supplier: name, placed: isoInDays(-days), lines: mix(POOL).slice(0, 3).map((p) => ({ code: p.code, qty: 4 + Math.floor(r() * 3) })) });
  const orders = [order, other(b * 10 + a, supplier, 6), other(a * 10 + b + 1 + Math.floor(r() * 2), SUPPLIERS[(SUPPLIERS.indexOf(supplier) + 1) % 3], 10)].sort((x, y) => x.id - y.id);

  const numbers = mix([1, 2, 3]);
  const ours = lines.flatMap(({ code, qty }, i): Carton[] => {
    if (i === lost) return [];
    const n = qty - (i === shortAt ? shorts : 0);
    const no = guided ? i + 1 : numbers[i];
    const packets = Array.from({ length: n }, (_, k) => ({ id: `${no}-${k}`, code, damaged: false }));
    // damaged pieces lie in the crushed corner, so they come first; the wrong ones lie anywhere else
    if (i === crushedAt) packets.slice(0, hurt).forEach((p) => (p.damaged = true));
    if (i === wrongAt) mix(packets.filter((p) => !p.damaged)).slice(0, wrongs).forEach((p) => (p.code = swap));
    const crushed = i !== crushedAt ? null : { x: (r() < 0.5 ? 1 : -1) as 1 | -1, z: (guided || r() < 0.75 ? -1 : 1) as 1 | -1 };
    return [{ id: `c${no}`, no, of: 3, line: i, packets, crushed, po: orderRef(order.id), to: US, from: supplier }];
  });
  const cartons = mix(ours);
  if (outside === "extra")
    cartons.splice(guided ? 1 : Math.floor(r() * (cartons.length + 1)), 0, {
      id: "x1", no: 1, of: 1, line: null, crushed: null, po: "BF-2210", to: NEIGHBOUR, from: supplier,
      packets: Array.from({ length: 4 }, (_, k) => ({ id: `x-${k}`, code: "6206-2RS", damaged: false })),
    });

  // two older boxes of every bearing, with the numbers and dates of their own delivery
  let n = 140;
  const day = (m: number) => `2026-${String(m).padStart(2, "0")}-${String(2 + Math.floor(r() * 26)).padStart(2, "0")}`;
  const stock = BEARINGS.flatMap((p) => [3, 8].map((m) => ({ id: boxRef((n += 3 + Math.floor(r() * 6))), code: p.code, received: day(m), pcs: 2 + Math.floor(r() * 4), damaged: false })));
  n += 9 + Math.floor(r() * 20);
  // the supplier sometimes knows it sent less and says so on the note
  const told = !guided && r() < 0.35;
  return {
    today, order, orders, cartons, stock, ids: lines.map((_, i) => boxRef(n + i)),
    note: { no: `DN-${3100 + Math.floor(r() * 800)}`, cartons: 3, lines: lines.map((l, i) => ({ ...l, qty: l.qty - (told && i === shortAt ? shorts : 0) })) },
  };
}

export interface Count {
  missing: number;
  wrong: number;
  damaged: number;
}
/** What the count of an order line should say. */
export function truth(s: Scenario, line: number): Count & { good: number } {
  const { code, qty } = s.order.lines[line];
  const all = s.cartons.filter((c) => c.line === line).flatMap((c) => c.packets);
  const damaged = all.filter((p) => p.damaged).length;
  const wrong = all.filter((p) => p.code !== code).length;
  return { missing: qty - all.length, wrong, damaged, good: all.length - wrong - damaged };
}
export const isBad = (s: Scenario, c: Carton, p: Packet) => p.damaged || (c.line !== null && p.code !== s.order.lines[c.line].code);
export const cartonOf = (s: Scenario, packet: string) => s.cartons.find((c) => c.packets.some((p) => p.id === packet))!;

export type Remark = "missing" | "extra" | `damaged:${string}`;
/** What belongs on the delivery note before anyone signs it. */
export function remarksOf(s: Scenario): Remark[] {
  const ours = s.cartons.filter((c) => c.line !== null);
  return [
    ...ours.filter((c) => c.crushed).map((c): Remark => `damaged:${c.id}`),
    ...(ours.length < s.note.cartons ? (["missing"] as const) : []),
    ...(ours.length < s.cartons.length ? (["extra"] as const) : []),
  ];
}
/** Every remark that can be written, true or not. */
export const REMARKS: { id: Remark; name: string; ink: string }[] = [
  ...[1, 2, 3].map((n) => ({ id: `damaged:c${n}` as Remark, name: `Carton ${n} damaged`, ink: `Carton ${n} crushed and wet` })),
  { id: "missing", name: "1 carton missing", ink: "Only 2 of 3 cartons came" },
  { id: "extra", name: "1 carton not ours", ink: "1 carton not ours, sent back" },
];

export interface Run {
  ppe: Ppe[];
  /** handled the delivery, or went between the racks, before all three were on */
  bare: boolean;
  readNote: boolean;
  order: number | null;
  firstOrder: number | null;
  /** the sides of each carton that were looked at before signing: 0 front, 2 back */
  seen: Record<string, number[]>;
  remarks: Remark[];
  signedAt: number | null;
  /** where every carton is; on the pallet when it is not named */
  at: Record<string, "hands" | "bench" | "done" | "back">;
  cut: string[];
  /** pieces in the red tray */
  hold: string[];
  tray: "bench" | "hands" | "cage";
  counts: Record<number, Count>;
  received: boolean;
  /** stock boxes filled at the bench: carton, and the pieces in it */
  packed: { carton: string; packets: string[] }[];
  labels: "none" | "printer" | "hand";
  /** the order line on the label that was stuck on each box */
  stuck: Record<string, number>;
  carrying: boolean;
  shelved: Record<string, { bin: string; behind: boolean }>;
  startedAt: number;
  endedAt: number | null;
}
export const newRun = (now: number): Run => ({
  ppe: [], bare: false, readNote: false, order: null, firstOrder: null, seen: {}, remarks: [], signedAt: null, at: {}, cut: [], hold: [], tray: "bench",
  counts: {}, received: false, packed: [], labels: "none", stuck: {}, carrying: false, shelved: {}, startedAt: now, endedAt: null,
});

export type Act =
  | { do: "wear"; item: Ppe }
  | { do: "enter" }
  | { do: "readNote" }
  | { do: "order"; id: number | null }
  | { do: "look"; carton: string; side: number }
  | { do: "remark"; id: Remark }
  | { do: "sign"; now: number }
  | { do: "take"; carton: string }
  | { do: "place" }
  | { do: "cut" }
  | { do: "hold"; packet: string }
  | { do: "count"; line: number; count: Count }
  | { do: "pack" }
  | { do: "sendBack" }
  | { do: "receive" }
  | { do: "liftTray" }
  | { do: "cage" }
  | { do: "print" }
  | { do: "takeLabels" }
  | { do: "stick"; carton: string; line: number }
  | { do: "carry" }
  | { do: "shelve"; carton: string; bin: string; behind: boolean }
  | { do: "finish"; now: number };

const FULL = 3;
export const where = (r: Run, id: string): "pallet" | Run["at"][string] => r.at[id] ?? "pallet";
export const onBench = (s: Scenario, r: Run) => s.cartons.find((c) => r.at[c.id] === "bench") ?? null;
export const inHands = (s: Scenario, r: Run) => s.cartons.find((c) => r.at[c.id] === "hands") ?? null;
/** Both hands are full: a carton, the red tray, or the boxes for the shelf. */
export const busyHands = (s: Scenario, r: Run) => !!inHands(s, r) || r.tray === "hands" || (r.carrying && r.packed.some((b) => !r.shelved[b.carton]));
export const orderOf = (s: Scenario, r: Run) => s.orders.find((o) => o.id === r.order) ?? null;
export const goodOf = (l: Line, c?: Count) => l.qty - (c ? c.missing + c.wrong + c.damaged : 0);
/** The labels the printer makes: one box for every line with something good in it. */
export const labelsOf = (s: Scenario, r: Run) =>
  (orderOf(s, r)?.lines ?? []).map((l, line) => ({ line, id: s.ids[line], code: l.code, pcs: goodOf(l, r.counts[line]), bin: bearing(l.code).bin })).filter((l) => l.pcs > 0);

/** What the person did, written down. It never stops a mistake: the marks do that at the end, as real work would. */
export function act(s: Scenario, r: Run, a: Act): Run {
  if (r.endedAt !== null) return r;
  const bare = r.bare || r.ppe.length < FULL;
  switch (a.do) {
    case "wear":
      return { ...r, ppe: addTo(r.ppe, a.item) };
    case "enter":
      return { ...r, bare };
    case "readNote":
      return { ...r, readNote: true };
    case "order":
      if (r.received || a.id === r.order) return r;
      return { ...r, order: a.id, firstOrder: r.firstOrder ?? a.id, counts: {} };
    case "look":
      return r.signedAt !== null ? r : { ...r, bare, seen: { ...r.seen, [a.carton]: addTo(r.seen[a.carton] ?? [], a.side) } };
    case "remark":
      return r.signedAt !== null ? r : { ...r, remarks: r.remarks.includes(a.id) ? r.remarks.filter((x) => x !== a.id) : [...r.remarks, a.id] };
    case "sign":
      if (r.signedAt !== null) return r;
      // the driver takes back what is not ours, but only when someone said so
      return { ...r, signedAt: a.now, at: r.remarks.includes("extra") ? { ...r.at, ...Object.fromEntries(s.cartons.filter((c) => c.line === null).map((c) => [c.id, "back" as const])) } : r.at };
    case "take":
      return r.signedAt === null || busyHands(s, r) || onBench(s, r) || where(r, a.carton) !== "pallet" ? r : { ...r, bare, at: { ...r.at, [a.carton]: "hands" } };
    case "place": {
      const c = inHands(s, r);
      return c ? { ...r, at: { ...r.at, [c.id]: "bench" } } : r;
    }
    case "cut": {
      const c = onBench(s, r);
      return c ? { ...r, cut: addTo(r.cut, c.id) } : r;
    }
    case "hold":
      return { ...r, hold: r.hold.includes(a.packet) ? r.hold.filter((x) => x !== a.packet) : [...r.hold, a.packet] };
    case "count":
      return r.received || r.order === null ? r : { ...r, counts: { ...r.counts, [a.line]: a.count } };
    case "pack": {
      const c = onBench(s, r);
      if (!c || c.line === null || !r.cut.includes(c.id)) return r;
      const packets = c.packets.filter((p) => !r.hold.includes(p.id)).map((p) => p.id);
      return { ...r, at: { ...r.at, [c.id]: "done" }, packed: packets.length ? [...r.packed, { carton: c.id, packets }] : r.packed };
    }
    case "sendBack": {
      const c = onBench(s, r);
      return c?.line === null ? { ...r, at: { ...r.at, [c.id]: "back" }, hold: r.hold.filter((h) => !c.packets.some((p) => p.id === h)) } : r;
    }
    case "receive":
      return r.order === null ? r : { ...r, received: true };
    case "liftTray":
      return busyHands(s, r) || r.tray !== "bench" ? r : { ...r, tray: "hands" };
    case "cage":
      return r.tray === "hands" ? { ...r, tray: "cage" } : r;
    case "print":
      return r.received && r.labels === "none" ? { ...r, labels: "printer" } : r;
    case "takeLabels":
      return r.labels === "printer" ? { ...r, labels: "hand" } : r;
    case "stick":
      return r.labels !== "hand" || a.carton in r.stuck || Object.values(r.stuck).includes(a.line) ? r : { ...r, stuck: { ...r.stuck, [a.carton]: a.line } };
    case "carry":
      return busyHands(s, r) || !r.packed.length ? r : { ...r, carrying: true };
    case "shelve":
      return !r.carrying || r.shelved[a.carton] ? r : { ...r, shelved: { ...r.shelved, [a.carton]: { bin: a.bin, behind: a.behind } } };
    case "finish":
      return r.received ? { ...r, endedAt: a.now } : r;
  }
}

const sameCount = (a: Count | undefined, b: Count) => !!a && a.missing === b.missing && a.wrong === b.wrong && a.damaged === b.damaged;
const allSeen = (s: Scenario, r: Run) => s.cartons.every((c) => (r.seen[c.id] ?? []).length === 4);
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
const codeOf = (s: Scenario, id: string) => {
  const c = s.cartons.find((x) => x.id === id)!;
  return c.line === null ? "" : s.order.lines[c.line].code;
};
const inkOf = (list: Remark[]) => list.map((id) => REMARKS.find((x) => x.id === id)!.ink.toLowerCase()).join("; ");
export const sayCount = (c: Count, good: number) => [`${good} good`, c.missing && `${c.missing} missing`, c.wrong && `${c.wrong} wrong part`, c.damaged && `${c.damaged} damaged`].filter(Boolean).join(", ");

export function marks(s: Scenario, r: Run): Mark[] {
  const ours = s.cartons.filter((c) => c.line !== null);
  const bad = ours.flatMap((c) => c.packets.filter((p) => isBad(s, c, p)).map((p) => p.id));
  const packed = r.packed.flatMap((b) => b.packets);
  const badOut = bad.some((id) => packed.includes(id));
  const goodHeld = r.hold.some((id) => !bad.includes(id));
  const due = remarksOf(s);
  const unsaid = due.filter((x) => !r.remarks.includes(x));
  const opened = ours.every((c) => where(r, c.id) === "done");
  const off = s.order.lines.map((_, i) => i).filter((i) => !sameCount(r.counts[i], truth(s, i)));
  const strange = s.cartons.find((c) => c.line === null);
  const put = r.packed.map((b) => ({ ...b, spot: r.shelved[b.carton] }));
  const astray = put.find((b) => !b.spot || b.spot.bin !== bearing(codeOf(s, b.carton)).bin);
  const wrongOrder = r.received && r.order !== s.order.id;
  return [
    { id: "ppe", label: "Safety gear on before touching the delivery", points: 8, ok: !r.bare && r.ppe.length === FULL, fix: "Put on the shoes, vest and gloves before you lift a carton or go between the racks." },
    { id: "order", label: "Opened the right order the first time", points: 8, ok: r.firstOrder === s.order.id, fix: `The delivery note says ${orderRef(s.order.id)}. Read the number digit by digit: another order looks almost the same.` },
    { id: "outside", label: "Looked at every side of every carton", points: 12, ok: r.signedAt !== null && allSeen(s, r), fix: "Turn every carton before you sign. Damage often sits on the side that faces away from you." },
    {
      id: "remarks", label: "Wrote the right remarks before signing", points: 15,
      ok: r.signedAt !== null && same(r.remarks, due),
      critical: unsaid.some((x) => x !== "extra") || r.signedAt === null,
      fix: r.signedAt === null ? "Nobody signed the delivery note, so there is no proof of what came."
        : unsaid.length ? `You signed without writing: ${inkOf(unsaid)}. After that, the supplier can say it was fine when it left them.`
        : "You wrote something that was not true. Write only what you saw.",
    },
    { id: "ours", label: "Opened only our own cartons", points: 5, ok: !strange || !r.at[strange.id] || (r.at[strange.id] === "back" && !r.cut.includes(strange.id)), fix: `One carton was addressed to ${NEIGHBOUR}. Read the label before you take a carton.` },
    {
      id: "hold", label: "Kept wrong and damaged pieces apart", points: 15, critical: badOut,
      ok: opened && !badOut && !goodHeld && bad.every((id) => r.hold.includes(id)) && (!bad.length || r.tray === "cage"),
      fix: badOut ? "A wrong or damaged piece went into a stock box. Someone will put it in a machine."
        : !opened ? "Not every carton was opened, so nobody knows what is in it."
        : goodHeld ? "Good pieces were put on hold too. Only wrong and damaged ones belong there."
        : "The red tray has to go into the ON HOLD cage, or someone takes parts from it.",
    },
    {
      id: "count", label: "Entered what really came", points: 15, critical: wrongOrder,
      ok: r.received && !wrongOrder && !off.length,
      fix: wrongOrder ? `You received on ${orderRef(r.order!)}, but this delivery is ${orderRef(s.order.id)}. Two orders are wrong now.`
        : off.length ? `${s.order.lines[off[0]].code} should say: ${sayCount(truth(s, off[0]), truth(s, off[0]).good)}.` : "Press Goods received so the stock is updated.",
    },
    { id: "label", label: "Right label on every box", points: 7, ok: !!r.packed.length && !wrongOrder && r.packed.every((b) => r.stuck[b.carton] === s.cartons.find((c) => c.id === b.carton)!.line), fix: "Read the code on the pieces in the box, then choose the label with the same code." },
    { id: "bin", label: "Every box in its own bin", points: 7, ok: !!put.length && !astray, fix: astray ? `${codeOf(s, astray.carton)} belongs in ${bearing(codeOf(s, astray.carton)).bin}.` : "No box was put on a shelf." },
    { id: "behind", label: "New boxes behind the older ones", points: 8, ok: !!put.length && put.every((b) => b.spot?.behind), fix: "Put the new box behind. People take from the front, so the oldest is used first." },
    // no points: saying it is on the shelves when it is not makes the stock wrong for everyone
    { id: "done", label: "Everything really is on the shelves", points: 0, critical: true, ok: opened && put.every((b) => b.spot), fix: "You pressed All on the shelves, but there were still parts of this delivery standing around." },
  ];
}
export function result(s: Scenario, r: Run) {
  return verdict(marks(s, r));
}

/** Guided run only: why this would be a mistake, so a new person is put right at once. `null` when it is fine. */
export function objection(s: Scenario, r: Run, a: Act): string | null {
  const bench = onBench(s, r);
  const left = bench?.packets.some((p) => isBad(s, bench, p) && !r.hold.includes(p.id));
  switch (a.do) {
    case "look":
      return r.ppe.length < FULL ? "Put on your safety gear first." : null;
    case "order":
      return a.id !== null && a.id !== s.order.id ? `Not this one. The delivery note says ${orderRef(s.order.id)}.` : null;
    case "remark":
      return r.remarks.includes(a.id) || remarksOf(s).includes(a.id) ? null : "That is not what you saw. Write only what is true.";
    case "sign":
      return !allSeen(s, r) ? "Do not sign yet. Look at every side of every carton first." : !same(r.remarks, remarksOf(s)) ? "Do not sign yet. Write down everything that is wrong first." : null;
    case "take":
      return s.cartons.find((c) => c.id === a.carton)!.line === null ? `This one is not ours. The label says ${NEIGHBOUR}.` : null;
    case "hold": {
      const c = cartonOf(s, a.packet);
      return r.hold.includes(a.packet) || isBad(s, c, c.packets.find((p) => p.id === a.packet)!) ? null : "This one is right and not damaged. Put it back.";
    }
    case "count":
      return sameCount(a.count, truth(s, a.line)) ? null : "Not quite. Count the pieces in the carton and in the red tray again.";
    case "pack":
      return left ? "Not yet. There is still a wrong or damaged piece in the carton." : bench?.line != null && !r.counts[bench.line] ? "Enter the count on the handheld first." : null;
    case "receive":
      return s.cartons.some((c) => c.line !== null && where(r, c.id) !== "done") || s.order.lines.some((_, i) => !r.counts[i]) ? "Open and count every carton first." : null;
    case "stick":
      return s.cartons.find((c) => c.id === a.carton)!.line !== a.line ? `Look at the pieces: this box holds ${codeOf(s, a.carton)}.` : null;
    case "shelve":
      if (bearing(codeOf(s, a.carton)).bin !== a.bin) return `Not here. ${codeOf(s, a.carton)} belongs in ${bearing(codeOf(s, a.carton)).bin}.`;
      return a.behind ? null : "The older boxes must stay in front. Put it behind them.";
    case "finish":
      return r.packed.some((b) => !r.shelved[b.carton]) || !r.packed.length || (r.hold.length > 0 && r.tray !== "cage") ? "Not everything is in its place yet." : null;
    default:
      return null;
  }
}

/** The next thing to do, for the guided run. `at` is where in the room to look. */
export function nextStep(s: Scenario, r: Run): Step {
  const po = orderRef(s.order.id);
  if (r.ppe.length < FULL) return { id: "ppe", title: "Put on your safety gear", hint: "Shoes, vest and gloves, on the wall by the door.", at: r.ppe.includes("shoes") ? (r.ppe.includes("vest") ? "gloves" : "vest") : "shoes" };
  if (!r.readNote) return { id: "note", title: "Read the delivery note", hint: "It is on the clipboard on the counter.", at: "note" };
  if (r.order !== s.order.id) return { id: "order", title: "Open the order", hint: `On the handheld: ${po}, the number on the delivery note.`, at: "note" };
  if (r.signedAt === null) {
    const todo = s.cartons.filter((c) => (r.seen[c.id] ?? []).length < 4).length;
    if (todo) return { id: "outside", title: "Check the cartons before you sign", hint: `Go to the pallet, click a carton and turn it once around. ${todo} left.`, at: "pallet" };
    const say = remarksOf(s).find((x) => !r.remarks.includes(x));
    if (say) return { id: "remarks", title: "Write down what is wrong", hint: `On the delivery note, press "${REMARKS.find((x) => x.id === say)!.name}".`, at: "note" };
    return { id: "sign", title: "Sign the delivery note", hint: "Now the paper says what you really got.", at: "note" };
  }
  const bench = onBench(s, r);
  if (inHands(s, r)) return { id: "place", title: "Put the carton on the workbench", hint: "Against the right wall.", at: "bench" };
  if (bench && bench.line !== null) {
    const code = s.order.lines[bench.line].code;
    if (!r.cut.includes(bench.id)) return { id: "cut", title: "Cut the tape", hint: "Press the button. The safety cutter only goes through the tape.", at: "bench" };
    const bad = bench.packets.find((p) => isBad(s, bench, p) && !r.hold.includes(p.id));
    if (bad) return { id: "check", title: "Look at every piece", hint: bad.damaged ? "Some are wet or crushed. Click one to pick it up, then put it on hold." : `They should all say ${code}. Click the one that does not, then put it on hold.`, at: "bench" };
    if (!r.counts[bench.line]) return { id: "count", title: `Enter the count of ${code}`, hint: `On the handheld, open the line. Ordered: ${s.order.lines[bench.line].qty}. In this carton: ${bench.packets.length}.`, at: "bench" };
    return { id: "pack", title: "Pack the good ones", hint: "They go into a stock box in the green tray.", at: "bench" };
  }
  const next = s.cartons.find((c) => c.line !== null && where(r, c.id) === "pallet");
  if (next) return { id: "take", title: "Take a carton to the workbench", hint: `Click carton ${next.no} on the pallet, then "Carry to the bench".`, at: "pallet" };
  if (!r.received) {
    const none = s.order.lines.findIndex((_, i) => !r.counts[i]);
    if (none >= 0) return { id: "count", title: `Enter the count of ${s.order.lines[none].code}`, hint: "Its carton never came, so all of them are missing.", at: "bench" };
    return { id: "receive", title: "Press Goods received", hint: "On the handheld. Only the good pieces are added to stock.", at: "bench" };
  }
  if (r.hold.length && r.tray === "bench") return { id: "tray", title: "Pick up the red tray", hint: "It is on the workbench, with the pieces on hold.", at: "hold" };
  if (r.tray === "hands") return { id: "cage", title: "Lock it in the ON HOLD cage", hint: "The red cage by the wall, so nobody uses these parts.", at: "cage" };
  if (r.labels === "none") return { id: "print", title: "Print the box labels", hint: "Press Print labels on the handheld.", at: "printer" };
  if (r.labels === "printer") return { id: "labels", title: "Take the labels", hint: "The small printer on the counter.", at: "printer" };
  const bare = r.packed.find((b) => !(b.carton in r.stuck));
  if (bare) return { id: "stick", title: "Put a label on every box", hint: "Green tray on the workbench. Read the code in the box, then press the same label.", at: "boxes" };
  if (!r.carrying) return { id: "carry", title: "Pick up the boxes", hint: "Take them from the green tray to the shelves.", at: "boxes" };
  const go = r.packed.find((b) => !r.shelved[b.carton]);
  if (go) {
    const [code, id] = [codeOf(s, go.carton), s.ids[r.stuck[go.carton]]];
    const bin = bearing(code).bin;
    return { id: "shelve", title: `Shelve ${code} in ${bin}`, hint: `Rack B, bay 2, place ${bin.split("-")[1]}. Press ${id}, then "Behind".`, at: `bin:${bin}` };
  }
  return { id: "finish", title: "Press All on the shelves", hint: "On the handheld. The order is finished.", at: "bench" };
}
