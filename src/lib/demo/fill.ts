import { isBig, shelfOf } from "../counts";
import { orderRef } from "../orders";
import type { Row } from "./query";
import { addDays, DAY, dayOf, daysBetween, VIEWS, type Tables } from "./views";

// Fills what Dutch Lady has not filled in yet with sample data. Two rules:
//   1. a value or list that has real data keeps it,
//   2. nothing here is saved: the rows live in this browser until the next day.
// The same parts get the same sample data every time, so numbers don't jump between visits.

/** Invented people, with names no one in the store has, so no real person seems to have done something they did not. */
export const SAMPLE_PEOPLE: Row[] = [
  { id: "demo-aisyah", username: "demo.aisyah", full_name: "Aisyah", role: "storekeeper" },
  { id: "demo-hakim", username: "demo.hakim", full_name: "Hakim", role: "technician" },
  { id: "demo-weijie", username: "demo.weijie", full_name: "Wei Jie", role: "technician" },
  { id: "demo-priya", username: "demo.priya", full_name: "Priya", role: "technician" },
].map((p) => ({ ...p, active: true, email: null, nickname: null, created_at: "2026-01-01T00:00:00Z", sample: true }));
const [AISYAH, HAKIM] = SAMPLE_PEOPLE;

/** The columns the database works out by itself. */
export function derive(p: Row) {
  p.stock_status = p.qty_unknown ? "unknown" : p.qty_on_hand <= 0 ? "out" : p.qty_on_hand <= Math.max(p.threshold, 1) ? "risk" : "ok";
  p.search_text = `${p.code} ${p.alt_codes ?? ""} ${p.description ?? ""} ${p.bin ?? ""}`.toLowerCase();
  // also without dashes and spaces, so "oring" finds "O-ring"
  p.search_text += ` ${p.search_text.replace(/[\s-]+/g, "")}`;
}

export const nextId = (rows: Row[]) => rows.reduce((m, r) => Math.max(m, r.id), 0) + 1;

function randomFrom(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** A fixed number between 0 and 1 for a part. */
const chance = (id: number, salt: number) => randomFrom(id * 7919 + salt)();
const money = (n: number) => Math.max(0.05, Math.round(n * 100) / 100);
/** What was paid each on a sample order: mostly a little under the usual price, now and then above it. */
const paidEach = (part: Row, orderedAt: number) => {
  const month = Math.floor(orderedAt / (30 * DAY));
  return money(part.unit_price * (0.9 - Math.min(12, Math.max(0, month - SAMPLES_FROM)) * 0.006 + (chance(part.id * 31 + month, 43) - 0.5) * 0.08));
};
const SAMPLES_FROM = Math.floor(Date.parse("2026-01-01") / (30 * DAY));
const SAMPLE_REF = "QT-S";

const WEARS = /seal|o-ring|belt|bearing|gasket|roller|bushing|filter|knife|nozzle/i;
const HAS_WARRANTY = /sensor|valve|cylinder|electrical|pump|heater|inductor/i;
const AGES = /seal|o-ring|gasket|rubber|diaphragm|lubricant/i;
const REASONS = ["Breakdown repair", "Wear replacement", "Planned maintenance", "Inspection"];

function fillParts(t: Tables) {
  for (const m of t.machines) {
    if (t.stations.filter((s) => s.machine_id === m.id).length > 1) continue;
    for (const name of ["Infeed", "Drive unit", "Outfeed"]) t.stations.push({ id: nextId(t.stations), machine_id: m.id, name });
  }
  const stations = new Map(t.machines.map((m) => [m.id, t.stations.filter((s) => s.machine_id === m.id)]));
  const critical = t.parts.some((p) => p.is_critical);
  const sourced = t.parts.some((p) => p.sourcing !== "oem_only");
  for (const p of t.parts) {
    const c = (salt: number) => chance(p.id, salt);
    const kind = p.category ?? "";
    if (p.machine_id == null && t.machines.length) p.machine_id = t.machines[Math.floor(c(1) * t.machines.length)].id;
    if (p.station_id == null) {
      const list = stations.get(p.machine_id) ?? [];
      p.station_id = list[Math.floor(c(2) * list.length)]?.id ?? null;
    }
    if (p.qty_unknown) Object.assign(p, { qty_unknown: false, qty_on_hand: 3 + Math.floor(c(3) * 9) });
    p.bin ??= `Z1-${1 + Math.floor(c(4) * 9)}`;
    if (p.unit_price == null) Object.assign(p, { unit_price: money(20 + c(5) * 300), price_estimated: true });
    if (HAS_WARRANTY.test(kind) || (!WEARS.test(kind) && c(6) < 0.35)) p.warranty_months ??= c(10) < 0.7 ? 12 : 24;
    if (AGES.test(kind)) p.shelf_life_months ??= c(7) < 0.5 ? 36 : 60;
    // a machine can't run without some of its wear parts either, however little they cost
    if (!critical) p.is_critical = (p.unit_price > 400 && c(8) < 0.18) || (WEARS.test(kind) && c(13) < 0.06);
    if (!sourced && !p.is_food_contact) {
      if (/bearing|belt|fastener/i.test(kind)) p.sourcing = "generic_ok";
      else if (/o-ring|sensor|spring|hose/i.test(kind)) p.sourcing = "equivalent_ok";
    }
    derive(p);
  }
}

function fillSuppliers(t: Tables) {
  for (const s of t.suppliers) {
    s.contact_name ??= "Sales desk";
    s.phone ??= "03-0000 0000";
    s.email ??= "sales@example.com";
    if (!s.shipping_cost) s.shipping_cost = s.is_oem ? 350 : 30 + 10 * Math.floor(chance(s.id, 1) * 9);
  }
}

interface Event {
  part: Row;
  at: number;
  /** signed change to stock */
  qty: number;
  type: "take" | "count_adjust";
  reason: string | null;
  who: Row;
  pending?: boolean;
}

/** Twelve months of use for parts that have no real records. */
function usage(t: Tables, me: Row, now: number) {
  const rnd = randomFrom(20261224);
  const between = (a: number, b: number) => a + rnd() * (b - a);
  const shuffled = <T,>(list: T[]) => list.map((v) => [rnd(), v] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const techs = SAMPLE_PEOPLE.filter((p) => p.role === "technician");
  const tech = () => techs[Math.floor(rnd() * techs.length)];
  const midnight = Date.parse(new Date(now).toISOString().slice(0, 10));
  /** Working hours in Malaysia, never in the future. */
  const shift = (daysAgo: number) => Math.min(midnight - Math.floor(daysAgo) * DAY + between(0.5, 9) * 3_600_000, now - between(1, 5) * 3_600_000);

  const real = new Set(t.stock_movements.map((m) => m.part_id));
  const pool = shuffled(t.parts.filter((p) => p.active && !real.has(p.id) && p.qty_on_hand > 0));
  const used = new Set<number>();
  const events: Event[] = [];

  // 1. parts always changed together, which become kits
  const kits: { name: string; machine: Row; station: Row; parts: Row[] }[] = [];
  for (const station of shuffled(t.stations)) {
    if (kits.length === 5) break;
    const machine = t.machines.find((m) => m.id === station.machine_id);
    const parts = pool.filter((p) => p.station_id === station.id && p.qty_on_hand > 1 && p.warranty_months == null).slice(0, 3);
    if (!machine || parts.length < 3 || kits.filter((k) => k.machine === machine).length > 1) continue;
    kits.push({ name: `${machine.name} ${station.name} service set`, machine, station, parts });
    parts.forEach((p) => used.add(p.id));
    const cycle = between(45, 90);
    for (let ago = between(3, cycle); ago < 365; ago += cycle * between(0.92, 1.08)) {
      const [at, who] = [shift(ago), tech()];
      for (const part of parts) events.push({ part, at, qty: -1, type: "take", reason: "Planned maintenance", who });
    }
  }

  // 2. wear parts on a steady cycle
  const wear = pool.filter((p) => !used.has(p.id) && p.qty_on_hand > 1 && WEARS.test(p.category ?? "")).slice(0, 60);
  for (const [i, part] of wear.entries()) {
    used.add(part.id);
    // some go fast enough to run out before a new delivery could arrive
    const cycle = i < 24 ? between(8, 20) : between(28, 110);
    const each = part.qty_on_hand > 5 && rnd() < 0.4 ? 2 : 1;
    for (let ago = between(1, cycle); ago < 365; ago += cycle * between(0.88, 1.12))
      events.push({ part, at: shift(ago), qty: -each, type: "take", reason: "Wear replacement", who: tech() });
  }

  // one busy part from each smaller supplier, so there is more than one supplier to compare
  const size = new Map<number, number>();
  for (const p of t.parts) if (p.active) size.set(p.supplier_id, (size.get(p.supplier_id) ?? 0) + 1);
  const largest = Math.max(0, ...size.values());
  const compared = new Set<number>();
  for (const part of pool) {
    if (part.supplier_id == null || size.get(part.supplier_id) === largest || compared.has(part.supplier_id) || compared.size === 8) continue;
    if (used.has(part.id) || part.qty_on_hand < 2 || part.warranty_months != null) continue;
    compared.add(part.supplier_id);
    used.add(part.id);
    const cycle = between(7, 13);
    for (let ago = between(1, cycle); ago < 365; ago += cycle * between(0.88, 1.12)) events.push({ part, at: shift(ago), qty: -1, type: "take", reason: "Wear replacement", who: tech() });
  }

  // 3. parts that broke again inside their warranty
  const early = pool.filter((p) => !used.has(p.id) && p.warranty_months != null).slice(0, 7);
  for (const part of early) {
    used.add(part.id);
    const failed = between(8, 150);
    events.push({ part, at: shift(failed), qty: -1, type: "take", reason: "Failed early", who: tech() });
    events.push({ part, at: shift(failed + between(25, 120)), qty: -1, type: "take", reason: "Breakdown repair", who: tech() });
  }

  // 4. everything else now and then, and a few not at all, as in any store
  const rest = pool.filter((p) => !used.has(p.id));
  const once = (p: Row) => p.warranty_months != null; // twice would look like a warranty claim
  const pending = rest.filter((p) => !once(p)).slice(0, 2);
  for (const part of rest) {
    if (pending.includes(part) || rnd() < 0.12) continue;
    // at least two, so there is a normal pace to compare with (machineWatch.ts)
    const times = once(part) ? 1 : 2 + Math.floor(rnd() * 3);
    for (let i = 0; i < times; i++)
      // a single take last week would read as one a month, so those lie further back
      events.push({ part, at: shift(times === 1 ? between(45, 364) : ((i + rnd()) / times) * 364), qty: -1, type: "take", reason: REASONS[Math.floor(rnd() * REASONS.length)], who: tech() });
  }

  // 5. two quick grabs the signed-in person still has to finish
  for (const [i, part] of pending.entries())
    events.push({ part, at: now - (i + 1) * 2.2 * 3_600_000, qty: -1, type: "take", reason: null, who: me, pending: true });

  return { events, kits, spare: rest };
}

/** Finished, waiting and half-done stock counts of whole shelves. */
function counts(t: Tables, events: Event[], now: number) {
  if (t.stock_counts.length) return;
  const shelves = new Map<string, Row[]>();
  for (const p of t.parts.filter((x) => x.active)) {
    const { shelf } = shelfOf(p.bin);
    shelves.set(shelf, [...(shelves.get(shelf) ?? []), p]);
  }
  // the smallest shelves, and at most 12 parts of each, so a count can be finished while trying it out
  const picked = [...shelves]
    .filter(([name, list]) => /^[A-Z]+\d+$/.test(name) && list.length >= 5)
    .sort((a, b) => a[1].length - b[1].length || a[0].localeCompare(b[0]))
    .slice(0, 4)
    .map(([name, list]) => [name, list.slice(0, 12)] as const);
  const iso = (hoursAgo: number) => new Date(now - hoursAgo * 3_600_000).toISOString();
  const plans = [
    { hours: 24 * 33, state: "posted" },
    { hours: 24 * 12, state: "posted" },
    { hours: 27, state: "waiting" },
    { hours: 3, state: "open" },
  ];
  picked.forEach(([shelf, parts], i) => {
    const { hours, state } = plans[i];
    const id = nextId(t.stock_counts);
    const by = state === "waiting" ? HAKIM : AISYAH;
    t.stock_counts.push({
      id, bin: null, name: `Shelf ${shelf}`, status: state === "posted" ? "posted" : "open", counted_by: by.id, created_at: iso(hours),
      submitted_by: state === "open" ? null : by.id, submitted_at: state === "open" ? null : iso(hours - 1.5),
      signed_off_by: state === "posted" ? HAKIM.id : null, posted_at: state === "posted" ? iso(hours - 2) : null, cancelled_at: null, return_note: null,
    });
    parts.forEach((part, n) => {
      const line: Row = {
        id: nextId(t.stock_count_lines), count_id: id, part_id: part.id, system_qty: part.qty_on_hand, system_unknown: false, counted_qty: null,
        variance: null, counted_at: null, counted_by: null, first_qty: null, recounted_at: null, reason: null,
      };
      t.stock_count_lines.push(line);
      if (state === "open" && n >= parts.length / 2) return;
      // one part in each finished shelf was a piece short
      const off = n === 1 && part.qty_on_hand > 0 ? -1 : 0;
      Object.assign(line, { counted_qty: part.qty_on_hand + off, variance: off, counted_at: iso(hours - 0.05 * (n + 1)), counted_by: by.id });
      if (off && state === "posted") events.push({ part, at: now - (hours - 2) * 3_600_000, qty: off, type: "count_adjust", reason: "Taken without logging", who: HAKIM });
      if (off && isBig({ ...line, part } as unknown as Parameters<typeof isBig>[0]))
        Object.assign(line, { first_qty: line.counted_qty, recounted_at: iso(hours - 1), reason: "Taken without logging" });
    });
  });
}

/** Turns use into records whose balances end at the real stock, with a delivery wherever stock would have run out. */
function record(t: Tables, events: Event[], now: number) {
  const byPart = new Map<number, Event[]>();
  for (const e of events) byPart.set(e.part.id, [...(byPart.get(e.part.id) ?? []), e]);
  const rows: Row[] = [];
  const add = (part: Row, at: number, type: string, qty: number, balance_after: number, who: Row, extra: Row = {}) => {
    const created_at = new Date(at).toISOString();
    rows.push({
      id: 0, part_id: part.id, user_id: who.id, actor_name: who.full_name, type, qty, balance_after, machine_id: part.machine_id,
      station_id: part.station_id, reason: null, note: null, status: "complete", source: "app", is_simulated: true, created_at, completed_at: created_at, ...extra,
    });
  };
  for (const list of byPart.values()) {
    const part = list[0].part;
    // from today backwards
    list.sort((a, b) => b.at - a.at);
    let balance: number = part.qty_on_hand;
    const most = Math.max(4, balance + 2, -3 * list[0].qty);
    list.forEach((e, i) => {
      const extra = e.pending ? { reason: null, machine_id: null, station_id: null, status: "pending", completed_at: null } : { reason: e.reason };
      add(part, e.at, e.type, e.qty, balance, e.who, extra);
      balance -= e.qty;
      const before = list[i + 1]?.at;
      if (balance > most && before && e.at - before > 2 * DAY) {
        const left = Math.floor(chance(part.id, i) * 2);
        add(part, (e.at + before) / 2, "receive", balance - left, balance, AISYAH, { reason: "Restock arrived" });
        balance = left;
      }
    });
  }
  // the lines of a finished count show the stock as it was that day
  for (const line of t.stock_count_lines) {
    const c = t.stock_counts.find((x) => x.id === line.count_id);
    if (c?.status !== "posted" || line.counted_qty == null) continue;
    const after = rows.filter((r) => r.part_id === line.part_id && Date.parse(r.created_at) >= Date.parse(c.created_at)).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))[0];
    if (after) line.system_qty = after.balance_after - after.qty;
    line.counted_qty = line.system_qty + line.variance;
  }
  rows.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  let id = nextId(t.stock_movements);
  for (const r of rows) r.id = id++;
  t.stock_movements.push(...rows);
  return rows.filter((r) => r.type === "receive" && Date.parse(r.created_at) < now);
}

function orders(t: Tables, received: Row[], spare: Row[], now: number) {
  if (t.purchase_orders.length) return;
  const parts = new Map(t.parts.map((p) => [p.id, p]));
  const suppliers = new Map(t.suppliers.map((s) => [s.id, s]));
  const iso = (ms: number) => new Date(ms).toISOString();
  const add = (supplier: Row, lines: { part: Row; qty: number; got: number | null }[], status: string, times: { created: number; ordered?: number; arrived?: number; shelved?: number; cancelled?: number }, expected: string | null) => {
    const id = nextId(t.purchase_orders);
    const total = lines.reduce((s, l) => s + l.qty * paidEach(l.part, times.ordered ?? times.created), 0);
    const stamp = (what: string, at?: number) => ({ [`${what}_at`]: at ? iso(at) : null, [`${what}_by`]: at ? AISYAH.id : null });
    t.purchase_orders.push({
      id, supplier_id: supplier.id, status, notes: null, created_by: AISYAH.id, created_at: iso(times.created),
      title: `${lines[0].part.description ?? lines[0].part.code}${lines.length > 1 ? ` and ${lines.length - 1} more` : ""} from ${supplier.name}`,
      supplier_ref: times.ordered ? `${SAMPLE_REF}${1000 + id}` : null, quoted_total: times.ordered ? money(total + supplier.shipping_cost) : null,
      expected_on: expected, ...stamp("ordered", times.ordered), ...stamp("arrived", times.arrived), ...stamp("shelved", times.shelved), ...stamp("cancelled", times.cancelled),
    });
    for (const l of lines)
      t.purchase_order_lines.push({ id: nextId(t.purchase_order_lines), order_id: id, part_id: l.part.id, qty: l.qty, unit_price: l.part.unit_price, received_qty: l.got });
    return id;
  };

  // every delivery in the records came with an order: one per supplier and month
  const groups = new Map<string, Row[]>();
  for (const r of received) {
    const key = `${r.created_at.slice(0, 7)}|${parts.get(r.part_id)!.supplier_id}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const deliveries = [...groups.values()].filter((g) => suppliers.has(parts.get(g[0].part_id)!.supplier_id));
  deliveries.forEach((g, i) => {
    const supplier = suppliers.get(parts.get(g[0].part_id)!.supplier_id)!;
    const arrived = Date.parse(g[g.length - 1].created_at);
    const ordered = Date.parse(g[0].created_at) - supplier.lead_time_days * DAY;
    const byPart = new Map<number, number>();
    for (const r of g) byPart.set(r.part_id, (byPart.get(r.part_id) ?? 0) + r.qty);
    const last = i === deliveries.length - 1;
    // some suppliers are often late, others hardly ever
    const late = chance(i, 3) < 0.04 + chance(supplier.id, 41) * 0.5;
    const id = add(
      supplier,
      [...byPart].map(([p, qty]) => ({ part: parts.get(p)!, qty, got: qty })),
      last ? "arrived" : "shelved",
      { created: ordered - 3 * DAY, ordered, arrived, shelved: last ? undefined : Math.min(arrived + 4 * 3_600_000, now) },
      dayOf(iso(arrived + (late ? -1 - Math.floor(chance(i, 5) * 8) : Math.floor(chance(i, 5) * 3)) * DAY)),
    );
    for (const r of g) r.note = orderRef(id);
  });

  // open orders, starting with what has run out
  const open = new Set(t.restock_tasks.filter((x) => ["alerted", "registered_in_sap", "ordered"].includes(x.status)).map((x) => x.part_id));
  const low = [...t.parts.filter((p) => p.active && p.qty_on_hand === 0 && !open.has(p.id)), ...spare.filter((p) => p.qty_on_hand === 1)].filter((p) => suppliers.has(p.supplier_id));
  const taken = new Set<number>();
  const next = (n: number, from?: number) => {
    const first = low.find((p) => !taken.has(p.id) && (from === undefined || p.supplier_id === from));
    if (!first) return null;
    const lines = low.filter((p) => !taken.has(p.id) && p.supplier_id === first.supplier_id).slice(0, n);
    lines.forEach((p) => taken.add(p.id));
    return { supplier: suppliers.get(first.supplier_id)!, lines: lines.map((part) => ({ part, qty: 2 + Math.floor(chance(part.id, 9) * 4), got: null })) };
  };
  const today = dayOf(iso(now));
  const other = low.find((p) => !suppliers.get(p.supplier_id)!.is_oem)?.supplier_id;
  const plans = [
    { n: 2, status: "cancelled", times: { created: now - 40 * DAY, cancelled: now - 36 * DAY }, expected: null },
    { n: 2, status: "ordered", times: { created: now - 27 * DAY, ordered: now - 24 * DAY }, expected: addDays(today, -2) },
    { n: 2, status: "ordered", from: other, times: { created: now - 11 * DAY, ordered: now - 9 * DAY }, expected: addDays(today, 5) },
    { n: 3, status: "quotation", times: { created: now - 1.2 * DAY }, expected: null },
  ];
  for (const p of plans) {
    const found = next(p.n, p.from);
    if (!found) continue;
    const id = add(found.supplier, found.lines, p.status, p.times, p.expected);
    const ordered = p.status === "ordered";
    // like the real cancel: its parts go back to waiting for someone to order them
    if (p.status === "cancelled") for (const l of found.lines) task(t, l.part, "alerted", p.times.created - DAY);
    else
      for (const l of found.lines) task(t, l.part, ordered ? "ordered" : "alerted", p.times.created - DAY, { order_id: id, po_number: ordered ? orderRef(id) : null, ordered_at: ordered ? iso(now - 9 * DAY) : null });
  }
  // and a few still waiting for someone to order them
  for (const p of low.filter((x) => !taken.has(x.id)).slice(0, 4)) task(t, p, "alerted", now - (1 + chance(p.id, 4) * 5) * DAY, { notes: p.qty_on_hand ? "Needed for the next service" : null });
}

export function task(t: Tables, part: Row, status: string, at: number, extra: Row = {}) {
  const row = {
    id: nextId(t.restock_tasks), part_id: part.id, status, trigger_qty: part.qty_on_hand, po_number: null, notes: null, created_at: new Date(at).toISOString(),
    registered_by: null, registered_at: null, ordered_by: null, ordered_at: null, received_by: null, received_at: null, received_qty: null, order_id: null, ...extra,
  };
  t.restock_tasks.push(row);
  return row;
}

/** Splits each part's stock over the deliveries it can still come from, newest first. The rest was already there. */
function boxes(t: Tables, received: Row[]) {
  if (t.part_boxes.length) return;
  const rows: Omit<Row, "id">[] = [];
  const byPart = new Map<number, Row[]>();
  for (const r of received) byPart.set(r.part_id, [r, ...(byPart.get(r.part_id) ?? [])]);
  const today = dayOf(new Date().toISOString());
  for (const p of t.parts.filter((x) => x.active && x.qty_on_hand > 0)) {
    let left: number = p.qty_on_hand;
    const put = (received_on: string | null, qty_in: number, qty_left: number, source: string) => {
      left -= qty_left;
      rows.push({ part_id: p.id, received_on, qty_in, qty_left, source, created_at: `${received_on ?? "2026-01-01"}T00:00:00Z` });
    };
    for (const r of byPart.get(p.id) ?? []) if (left > 0) put(dayOf(r.created_at), r.qty, Math.min(left, r.qty), r.note ?? "Delivery");
    if (left >= 4 && !byPart.has(p.id)) {
      const n = Math.ceil(left * (0.3 + chance(p.id, 11) * 0.3));
      put(addDays(today, -10 - Math.floor(chance(p.id, 12) * 120)), n, n, "Delivery");
    }
    if (left > 0) put(null, left, left, "Opening stock");
  }
  rows.sort((a, b) => (a.received_on ?? "").localeCompare(b.received_on ?? "") || a.part_id - b.part_id);
  t.part_boxes = rows.map((r, i) => ({ id: i + 1, ...r }));
}

function pricesAndPapers(t: Tables, now: number) {
  const today = dayOf(new Date(now).toISOString());
  const created_at = new Date(now).toISOString();
  if (!t.part_prices.length && t.suppliers.length) {
    let id = 1;
    for (const p of t.parts) {
      const other = t.suppliers[Math.floor(chance(p.id, 21) * t.suppliers.length)].id;
      const seen: [string, number | null, number, number][] = [
        ["list", p.supplier_id, 400 + chance(p.id, 22) * 60, 0.88 + chance(p.id, 23) * 0.06],
        ["quote", p.supplier_id, 180 + chance(p.id, 24) * 60, 0.93 + chance(p.id, 25) * 0.05],
        ["quote", other, 20 + chance(p.id, 26) * 80, 0.9 + chance(p.id, 27) * 0.25],
      ];
      for (const [kind, supplier_id, ago, times] of seen) {
        if (supplier_id == null) continue;
        t.part_prices.push({
          id: id++, part_id: p.id, supplier_id, kind, unit_price: money(p.unit_price * times), qty: 1 + Math.floor(chance(p.id, 28) * 5),
          shipping_total: kind === "quote" ? (t.suppliers.find((s) => s.id === supplier_id)?.shipping_cost ?? null) : null,
          priced_on: addDays(today, -Math.floor(ago)), order_id: null, note: null, created_by: null, created_at,
        });
      }
    }
    // and what was paid on the sample orders that have arrived
    const parts = new Map(t.parts.map((p) => [p.id, p]));
    for (const o of t.purchase_orders) {
      if (!o.arrived_at || !o.supplier_ref?.startsWith(SAMPLE_REF)) continue;
      for (const l of t.purchase_order_lines.filter((x) => x.order_id === o.id))
        t.part_prices.push({
          id: id++, part_id: l.part_id, supplier_id: o.supplier_id, kind: "paid", unit_price: paidEach(parts.get(l.part_id)!, Date.parse(o.ordered_at)), qty: l.qty,
          shipping_total: t.suppliers.find((s) => s.id === o.supplier_id)?.shipping_cost ?? null,
          priced_on: dayOf(o.ordered_at), order_id: o.id, note: null, created_by: null, created_at,
        });
    }
  }
  if (!t.part_documents.length)
    t.parts.forEach((p, i) => {
      const page = String(10 + Math.floor(chance(p.id, 31) * 180));
      const base = { part_id: p.id, file_path: null, url: "https://example.com/", created_by: null, created_at };
      t.part_documents.push({ id: 2 * i + 1, ...base, title: "Maintenance manual", kind: "manual", page });
      t.part_documents.push({ id: 2 * i + 2, ...base, title: "Drawing", kind: "drawing", page: null });
    });
}

function planning(t: Tables, kits: ReturnType<typeof usage>["kits"], now: number) {
  const today = dayOf(new Date(now).toISOString());
  const created_at = new Date(now).toISOString();
  if (!t.kits.length)
    kits.forEach((k, i) => {
      t.kits.push({ id: i + 1, name: k.name, description: "These parts are changed together.", machine_id: k.machine.id, station_id: k.station.id, created_by: null, created_at, is_demo: true });
      for (const p of k.parts) t.kit_parts.push({ kit_id: i + 1, part_id: p.id, qty: 1 });
    });
  const serviced = t.machines.filter((m) => t.parts.some((p) => p.machine_id === m.id));
  if (!t.calendar_events.length) {
    const add = (title: string, kind: string, starts_on: string, ends_on: string, machine_id: number | null = null) =>
      ends_on >= today && t.calendar_events.push({ id: nextId(t.calendar_events), title, kind, supplier_id: null, machine_id, starts_on, ends_on, is_demo: true });
    add("Christmas Day", "holiday", "2026-12-25", "2026-12-25");
    add("New Year's Day", "holiday", "2027-01-01", "2027-01-01");
    add("Chinese New Year", "holiday", "2027-02-06", "2027-02-07");
    add("Hari Raya Aidilfitri (expected)", "holiday", "2027-03-10", "2027-03-11");
    if (serviced[0]) add(`${serviced[0].name} yearly service`, "shutdown", addDays(today, 22), addDays(today, 23), serviced[0].id);
  }
  if (!t.service_plans.length) {
    const wear = VIEWS.part_wear_cycles(t);
    const busiest = [...serviced].sort((a, b) => wear.filter((w) => w.machine_id === b.id).length - wear.filter((w) => w.machine_id === a.id).length);
    busiest.slice(0, 3).forEach((m, i) => {
      t.service_plans.push({ id: i + 1, title: `${m.name} service`, machine_id: m.id, planned_on: addDays(today, 22 + 19 * i), notes: null, status: "planned", created_by: null, created_at, is_demo: true });
      const due = wear.filter((w) => w.machine_id === m.id).sort((a, b) => daysBetween(b.next_due, a.next_due));
      for (const w of due.slice(0, 7)) t.service_plan_parts.push({ plan_id: i + 1, part_id: w.part_id, qty: Math.max(1, Math.round(w.avg_qty)) });
    });
  }
  if (!t.warranty_claims.length)
    VIEWS.warranty_candidates(t).slice(0, 5).forEach((w, i) =>
      t.warranty_claims.push({
        movement_id: w.movement_id, status: ["claimed", "approved", "rejected", "approved", "approved"][i], note: null, updated_by: null,
        // suppliers take about ten days to answer
        updated_at: new Date(Math.min(now, Date.parse(w.failed_on) + 10 * DAY)).toISOString(),
      }),
    );
}

export function notify(t: Tables, me: Row, kind: string, title: string, body: string | null, link: string, hoursAgo = 0) {
  const row = { id: nextId(t.notifications), user_id: me.id, kind, title, body, link, read_at: null as string | null, created_at: new Date(Date.now() - hoursAgo * 3_600_000).toISOString() };
  t.notifications.push(row);
  return row;
}

function notices(t: Tables, me: Row) {
  if (t.notifications.length) return;
  const waiting = t.stock_counts.find((c) => c.status === "open" && c.submitted_at);
  const arrived = t.purchase_orders.find((o) => o.status === "arrived");
  const out = t.parts.find((p) => p.stock_status === "out");
  if (arrived) notify(t, me, "task", "Goods received", `Sort ${arrived.title} onto the shelves.`, `/purchasing/orders/${arrived.id}`, 30);
  if (out) notify(t, me, "out_of_stock", `Out of stock: ${out.code}`, `Order ${out.description ?? out.code} now.`, `/parts/${out.id}`, 20);
  if (waiting) notify(t, me, "task", "Stock count to sign off", waiting.name, `/count/${waiting.id}`, 5);
  notify(t, me, "reminder", "You have 2 unfinished logs", "Please complete them before the end of your shift.", "/history?tab=mine", 1);
}

export function fillGaps(t: Tables, me: Row, now = Date.now()) {
  t.profiles.push(...SAMPLE_PEOPLE.map((p) => ({ ...p })));
  fillParts(t);
  fillSuppliers(t);
  const { events, kits, spare } = usage(t, me, now);
  counts(t, events, now);
  const received = record(t, events, now);
  orders(t, received, spare, now);
  boxes(t, received);
  pricesAndPapers(t, now);
  planning(t, kits, now);
  notices(t, me);
}

