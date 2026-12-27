import { splitTake, type Box } from "../boxes";
import { isBig, todo, type StockCountLine } from "../counts";
import { machineWarnings, warningText, type MachineCheck, type WatchMove } from "../machineWatch";
import { orderRef, restNote } from "../orders";
import { derive, nextId, notify, task } from "./fill";
import { QueryError, type Row } from "./query";
import type { Tables } from "./views";

// What the database's functions do, done to the demo rows instead. Same rules and messages as the migrations, so a
// demo behaves like the real thing, but it only ever changes rows in this tab.

type Change = (table: string, event: "INSERT" | "UPDATE" | "DELETE", row: Row) => void;
export interface Ctx {
  t: Tables;
  me: Row;
  changed: Change;
}
type Action = (c: Ctx, a: Row) => unknown;

const fail = (message: string): never => {
  throw new QueryError(message);
};
const now = () => new Date().toISOString();
const text = (s: unknown) => String(s ?? "").trim() || null;
const OPEN_TASK = ["alerted", "registered_in_sap"];

const partOf = ({ t }: Ctx, id: number) => t.parts.find((p) => p.id === id) ?? fail("Part not found");
const openTask = ({ t }: Ctx, part: number) => t.restock_tasks.find((x) => x.part_id === part && [...OPEN_TASK, "ordered"].includes(x.status));
/** The order that is already bringing this part in, if there is one. */
const openOrderOf = ({ t }: Ctx, part: number) => {
  const ids = new Set(t.purchase_order_lines.filter((l) => l.part_id === part).map((l) => l.order_id));
  return t.purchase_orders.find((o) => ids.has(o.id) && ["quotation", "ordered"].includes(o.status));
};
const lockOf = ({ t }: Ctx, part: number): number | null => {
  const open = new Set(t.stock_counts.filter((c) => c.status === "open").map((c) => c.id));
  return t.stock_count_lines.find((l) => l.part_id === part && open.has(l.count_id))?.count_id ?? null;
};

/** Keeps the boxes adding up to the stock, as move_boxes does (migration 0020). */
function moveBoxes(c: Ctx, m: Row, boxId: number | null) {
  const mine = c.t.part_boxes.filter((b) => b.part_id === m.part_id);
  if (m.qty < 0) {
    for (const s of splitTake(mine as Box[], boxId, -m.qty)) s.box.qty_left -= s.qty;
    return;
  }
  const newest = mine.at(-1);
  if (m.type !== "receive" && newest) newest.qty_left += m.qty;
  else c.t.part_boxes.push({ id: nextId(c.t.part_boxes), part_id: m.part_id, received_on: m.created_at.slice(0, 10), qty_in: m.qty, qty_left: m.qty, source: m.note ?? m.reason, created_at: m.created_at });
}

/** Tells the person who took a part when that machine has now used far more of it than normal. Once, until it is checked. */
function watchMachine(c: Ctx, m: Row) {
  const find = (moves: Row[]) =>
    machineWarnings(moves as WatchMove[], (c.t.machine_checks ?? []) as MachineCheck[]).find((w) => w.machine_id === m.machine_id && w.part_id === m.part_id);
  const w = find(c.t.stock_movements);
  if (!w || find(c.t.stock_movements.filter((x) => x !== m))) return;
  const machine = c.t.machines.find((x) => x.id === m.machine_id);
  const p = partOf(c, m.part_id);
  c.changed("notifications", "INSERT", notify(c.t, c.me, "machine_check", `Check ${machine?.name ?? "the machine"}`, `${p.description ?? p.code}: ${warningText(w)}.`, "/reports?tab=machines"));
}

function move(c: Ctx, a: { part: number; type: string; qty: number; machine?: number | null; station?: number | null; reason?: string | null; note?: string | null; pending?: boolean; source?: string; box?: number | null; posting?: boolean }) {
  const p = partOf(c, a.part);
  if (a.type !== "count_adjust" && !(a.qty > 0)) fail("Quantity must be greater than 0");
  const lock = lockOf(c, p.id);
  if (lock && !a.posting) fail(`This part is being counted (count #${lock}). Try again after the count is signed off.`);
  const qty = a.type === "take" ? -a.qty : a.qty;
  const had = p.qty_on_hand;
  if (had + qty < 0) fail(`Only ${had} in stock for ${p.code}`);
  p.qty_on_hand = had + qty;
  if (a.type !== "take") p.qty_unknown = false;
  p.updated_at = now();
  derive(p);
  const m: Row = {
    id: nextId(c.t.stock_movements), part_id: p.id, user_id: c.me.id, actor_name: null, type: a.type, qty, balance_after: p.qty_on_hand,
    machine_id: a.machine ?? p.machine_id, station_id: a.station ?? p.station_id, reason: a.reason ?? null, note: a.note ?? null,
    status: a.pending ? "pending" : "complete", source: a.source ?? "app", is_simulated: true, created_at: now(), completed_at: a.pending ? null : now(),
  };
  c.t.stock_movements.push(m);
  moveBoxes(c, m, a.box ?? null);
  if (p.qty_on_hand <= 0 && had > 0) {
    if (!openTask(c, p.id)) {
      const order = openOrderOf(c, p.id);
      const placed = order?.status === "ordered";
      const link = order ? { order_id: order.id, po_number: placed ? orderRef(order.id) : null, ordered_by: order.ordered_by, ordered_at: order.ordered_at } : {};
      c.changed("restock_tasks", "INSERT", task(c.t, p, placed ? "ordered" : "alerted", Date.now(), link));
    }
    c.changed("notifications", "INSERT", notify(c.t, c.me, "out_of_stock", `Out of stock: ${p.code}`, `Order ${p.description ?? p.code} now.`, `/parts/${p.id}`));
  }
  if (m.type === "take") watchMachine(c, m);
  c.changed("parts", "UPDATE", p);
  c.changed("stock_movements", "INSERT", m);
  return m;
}

const orderOf = ({ t }: Ctx, id: number) => t.purchase_orders.find((o) => o.id === id) ?? fail("Order not found");

function putLine(c: Ctx, order: number, partId: number, qty: number) {
  const p = partOf(c, partId);
  if (!(qty > 0)) fail(`Enter a quantity for ${p.code}`);
  const busy = c.t.purchase_order_lines.find((l) => l.part_id === p.id && l.order_id !== order && ["quotation", "ordered"].includes(orderOf(c, l.order_id).status));
  if (busy) fail(`${p.code} is already on ${orderRef(busy.order_id)}`);
  const line = c.t.purchase_order_lines.find((l) => l.order_id === order && l.part_id === p.id);
  if (line) line.qty = qty;
  else c.t.purchase_order_lines.push({ id: nextId(c.t.purchase_order_lines), order_id: order, part_id: p.id, qty, unit_price: p.unit_price, received_qty: null });
  for (const x of c.t.restock_tasks) if (x.part_id === p.id && x.order_id == null && OPEN_TASK.includes(x.status)) x.order_id = order;
  return p;
}

const titleOf = (c: Ctx, parts: Row[], supplierId: number | null) => {
  const supplier = c.t.suppliers.find((s) => s.id === supplierId);
  return `${parts[0].description ?? parts[0].code}${parts.length > 1 ? ` and ${parts.length - 1} more` : ""}${supplier ? ` from ${supplier.name}` : ""}`;
};

/** Puts what a supplier still owes on an order of its own, already placed, so it stays on the list until it comes. */
function orderTheRest(c: Ctx, from: Row, short: { line: Row; left: number }[], expected: string) {
  const id = nextId(c.t.purchase_orders);
  const ref = orderRef(id);
  const rest: Row = {
    ...from, id, title: titleOf(c, short.map((s) => partOf(c, s.line.part_id)), from.supplier_id), status: "ordered", notes: restNote(from.id), quoted_total: null, expected_on: expected,
    created_by: c.me.id, created_at: now(), arrived_by: null, arrived_at: null, shelved_by: null, shelved_at: null,
  };
  c.t.purchase_orders.push(rest);
  for (const { line, left } of short) {
    c.t.purchase_order_lines.push({ ...line, id: nextId(c.t.purchase_order_lines), order_id: id, qty: left, received_qty: null });
    const link = { status: "ordered", order_id: id, po_number: ref, ordered_by: from.ordered_by, ordered_at: from.ordered_at };
    const waiting = openTask(c, line.part_id);
    if (waiting) Object.assign(waiting, link);
    else task(c.t, partOf(c, line.part_id), "ordered", Date.now(), link);
  }
  from.notes = [from.notes, `Rest on ${ref}`].filter(Boolean).join(" · ");
  c.changed("purchase_orders", "INSERT", rest);
}

const countOf = ({ t }: Ctx, id: number) => {
  const count = t.stock_counts.find((x) => x.id === id) ?? fail("Count not found");
  if (count.status !== "open") fail("This count is already closed");
  return count;
};
const lineOf = (c: Ctx, id: number) => {
  const line = c.t.stock_count_lines.find((l) => l.id === id) ?? fail("Count not found");
  if (countOf(c, line.count_id).submitted_at) fail("This count is waiting for sign-off. Send it back first to change a number.");
  return line;
};
const linesOf = ({ t }: Ctx, id: number) => t.stock_count_lines.filter((l) => l.count_id === id);
const iCounted = (c: Ctx, id: number) => linesOf(c, id).some((l) => l.counted_by === c.me.id);
function typed(c: Ctx, line: Row, qty: number | null) {
  if (qty !== null && !(qty >= 0)) fail("A count can't be below 0");
  Object.assign(line, { counted_qty: qty, variance: qty === null ? null : qty - line.system_qty, counted_at: qty === null ? null : now(), counted_by: qty === null ? null : c.me.id, reason: null });
}

export const ACTIONS: Record<string, Action> = {
  record_movement: (c, a) =>
    move(c, { part: a.p_part_id, type: a.p_type, qty: a.p_qty, machine: a.p_machine_id, station: a.p_station_id, reason: a.p_reason, note: a.p_note, pending: a.p_pending, source: a.p_source }),
  take_from_box: (c, a) => {
    if (a.p_box_id != null && !c.t.part_boxes.some((b) => b.id === a.p_box_id && b.part_id === a.p_part_id && b.qty_left > 0))
      fail("That box is empty or holds another part. Scan again.");
    return move(c, { part: a.p_part_id, type: "take", qty: a.p_qty, machine: a.p_machine_id, station: a.p_station_id, reason: a.p_reason, note: a.p_note, box: a.p_box_id });
  },
  complete_movement: (c, a) => {
    const m = c.t.stock_movements.find((x) => x.id === a.p_movement_id && x.status === "pending") ?? fail("Pending log not found");
    Object.assign(m, { machine_id: a.p_machine_id, station_id: a.p_station_id, reason: a.p_reason, note: a.p_note ?? m.note, status: "complete", completed_at: now() });
    c.changed("stock_movements", "UPDATE", m);
    return m;
  },
  flag_restock: (c, a) => {
    const p = partOf(c, a.p_part_id);
    if (openTask(c, p.id)) fail("There is already an open restock task for this part");
    const row = task(c.t, p, "alerted", Date.now(), { notes: a.p_note ?? null });
    c.changed("restock_tasks", "INSERT", row);
    return row;
  },

  create_purchase_order: (c, a) => {
    if (!a.p_lines?.length) fail("Add at least one part to the order");
    const id = nextId(c.t.purchase_orders);
    const none = Object.fromEntries(["ordered", "arrived", "shelved", "cancelled"].flatMap((s) => [[`${s}_by`, null], [`${s}_at`, null]]));
    const order: Row = { id, title: "", supplier_id: a.p_supplier_id ?? null, status: "quotation", notes: text(a.p_notes), supplier_ref: null, quoted_total: null, expected_on: null, created_by: c.me.id, created_at: now(), ...none };
    c.t.purchase_orders.push(order);
    try {
      const parts = (a.p_lines as Row[]).map((l) => putLine(c, id, Number(l.part_id), Number(l.qty)));
      order.title = text(a.p_title) ?? titleOf(c, parts, order.supplier_id);
    } catch (e) {
      // all or nothing, like the database
      c.t.purchase_orders = c.t.purchase_orders.filter((o) => o !== order);
      c.t.purchase_order_lines = c.t.purchase_order_lines.filter((l) => l.order_id !== id);
      for (const x of c.t.restock_tasks) if (x.order_id === id) x.order_id = null;
      throw e;
    }
    c.changed("purchase_orders", "INSERT", order);
    return order;
  },
  set_purchase_order_line: (c, a) => {
    const order = orderOf(c, a.p_order_id);
    if (order.status !== "quotation") fail("Parts can only change before the order is placed");
    if (a.p_qty > 0) putLine(c, order.id, a.p_part_id, a.p_qty);
    else {
      if (c.t.purchase_order_lines.filter((l) => l.order_id === order.id).length <= 1) fail("An order needs at least one part. Cancel the order instead.");
      c.t.purchase_order_lines = c.t.purchase_order_lines.filter((l) => l.order_id !== order.id || l.part_id !== a.p_part_id);
      for (const x of c.t.restock_tasks) if (x.order_id === order.id && x.part_id === a.p_part_id) x.order_id = null;
    }
    c.changed("purchase_orders", "UPDATE", order);
    return null;
  },
  update_purchase_order: (c, a) => {
    const order = orderOf(c, a.p_order_id);
    if (!text(a.p_title)) fail("Give the order a short description");
    Object.assign(order, { title: text(a.p_title), supplier_id: a.p_supplier_id, supplier_ref: text(a.p_supplier_ref), expected_on: a.p_expected_on, quoted_total: a.p_quoted_total, notes: text(a.p_notes) });
    c.changed("purchase_orders", "UPDATE", order);
    return order;
  },
  advance_purchase_order: (c, a) => {
    const order = orderOf(c, a.p_order_id);
    const ref = orderRef(order.id);
    const step = `${order.status}>${a.p_status}`;
    const tasks = c.t.restock_tasks.filter((x) => x.order_id === order.id && [...OPEN_TASK, "ordered"].includes(x.status));
    const stamp = { status: a.p_status, [`${a.p_status}_by`]: c.me.id, [`${a.p_status}_at`]: now() };
    if (step === "quotation>ordered") {
      Object.assign(order, stamp, { supplier_ref: text(a.p_supplier_ref) ?? order.supplier_ref, expected_on: a.p_expected_on ?? order.expected_on, quoted_total: a.p_quoted_total ?? order.quoted_total });
      for (const x of tasks) Object.assign(x, { status: "ordered", ordered_by: c.me.id, ordered_at: now(), po_number: ref });
    } else if (step === "ordered>arrived") {
      const lines = c.t.purchase_order_lines.filter((l) => l.order_id === order.id);
      const got = lines.map((l) => Number((a.p_received as Row[] | null)?.find((r) => Number(r.line_id) === l.id)?.qty ?? l.qty));
      if (got.some((n) => n < 0)) fail("Arrived quantity cannot be negative");
      if (!got.some((n) => n > 0)) fail("Nothing arrived. Enter at least one quantity.");
      const counting = lines.map((l) => lockOf(c, l.part_id)).find((x) => x);
      if (counting) fail(`A part on this order is being counted (count #${counting}). Try again after the count is signed off.`);
      lines.forEach((l, i) => {
        l.received_qty = got[i];
        if (got[i] > 0) move(c, { part: l.part_id, type: "receive", qty: got[i], reason: "Restock arrived", note: ref });
        // a part that did not come at all is still needed; a delivery also settles a request made outside this order
        const mine = c.t.restock_tasks.filter((x) => x.part_id === l.part_id && [...OPEN_TASK, "ordered"].includes(x.status) && (x.order_id == null || x.order_id === order.id));
        for (const x of mine)
          Object.assign(x, got[i] > 0 ? { status: "received", received_by: c.me.id, received_at: now(), received_qty: got[i], po_number: ref } : { status: "alerted", order_id: null, ordered_by: null, ordered_at: null, po_number: null });
      });
      Object.assign(order, stamp);
      const short = lines.map((line, i) => ({ line, left: line.qty - got[i] })).filter((s) => s.left > 0);
      if (short.length && a.p_rest_on) orderTheRest(c, order, short, a.p_rest_on);
    } else if (step === "arrived>shelved") Object.assign(order, stamp);
    else if (step === "quotation>cancelled" || step === "ordered>cancelled") {
      Object.assign(order, stamp);
      for (const x of tasks) Object.assign(x, { status: "alerted", order_id: null, ordered_by: null, ordered_at: null, po_number: null });
    } else fail(`${ref} cannot go from ${order.status} to ${a.p_status}`);
    c.changed("purchase_orders", "UPDATE", order);
    c.changed("restock_tasks", "UPDATE", {});
    return order;
  },

  part_count_lock: (c, a) => lockOf(c, a.p_part_id),
  i_counted_in: (c, a) => iCounted(c, a.p_count_id),
  start_stock_count: (c, a) => {
    if (!a.p_part_ids?.length) fail("Pick at least one part to count");
    const parts = (a.p_part_ids as number[]).map((id) => partOf(c, id));
    const busy = parts.filter((p) => lockOf(c, p.id)).map((p) => p.code);
    if (busy.length) fail(`Already in another open count: ${busy.join(", ")}`);
    const id = nextId(c.t.stock_counts);
    c.t.stock_counts.push({ id, bin: null, name: text(a.p_name), status: "open", counted_by: c.me.id, created_at: now(), submitted_by: null, submitted_at: null, signed_off_by: null, posted_at: null, cancelled_at: null, return_note: null });
    let line = nextId(c.t.stock_count_lines);
    for (const p of parts)
      c.t.stock_count_lines.push({ id: line++, count_id: id, part_id: p.id, system_qty: p.qty_on_hand, system_unknown: p.qty_unknown, counted_qty: null, variance: null, counted_at: null, counted_by: null, first_qty: null, recounted_at: null, reason: null });
    return id;
  },
  set_count_line: (c, a) => {
    const line = lineOf(c, a.p_line_id);
    typed(c, line, a.p_qty);
    Object.assign(line, { first_qty: null, recounted_at: null });
    c.changed("stock_count_lines", "UPDATE", line);
    return null;
  },
  recount_count_line: (c, a) => {
    const line = lineOf(c, a.p_line_id);
    if (line.counted_qty === null) fail("Count this part once before counting it again");
    const first = line.first_qty ?? line.counted_qty;
    typed(c, line, a.p_qty);
    Object.assign(line, { first_qty: first, recounted_at: now() });
    c.changed("stock_count_lines", "UPDATE", line);
    return null;
  },
  set_count_reason: (c, a) => {
    const line = lineOf(c, a.p_line_id);
    line.reason = text(a.p_reason);
    c.changed("stock_count_lines", "UPDATE", line);
    return null;
  },
  submit_stock_count: (c, a) => {
    const count = countOf(c, a.p_count_id);
    if (count.submitted_at) fail("This count is already waiting for sign-off");
    const lines = linesOf(c, count.id).map((l) => ({ ...l, part: partOf(c, l.part_id) }) as unknown as StockCountLine);
    const left = lines.filter((l) => l.counted_qty === null).length;
    if (left) fail(`${left} part(s) are not counted yet`);
    const unsure = lines.filter((l) => isBig(l) && todo(l)).length;
    if (unsure) fail(`${unsure} part(s) with a big difference need a second count and a reason`);
    Object.assign(count, { submitted_at: now(), submitted_by: c.me.id, return_note: null });
    c.changed("stock_counts", "UPDATE", count);
    return null;
  },
  return_stock_count: (c, a) => {
    const count = countOf(c, a.p_count_id);
    if (!count.submitted_at) fail("This count is not waiting for sign-off");
    Object.assign(count, { submitted_at: null, submitted_by: null, return_note: text(a.p_note) });
    c.changed("stock_counts", "UPDATE", count);
    return null;
  },
  post_stock_count: (c, a) => {
    const count = countOf(c, a.p_count_id);
    if (!count.submitted_at) fail("This count has not been sent for sign-off yet");
    if (iCounted(c, count.id)) fail("You counted in this count, so someone else has to sign it off");
    let n = 0;
    for (const l of linesOf(c, count.id)) {
      const p = partOf(c, l.part_id);
      if (l.counted_qty !== p.qty_on_hand) {
        move(c, { part: p.id, type: "count_adjust", qty: l.counted_qty - p.qty_on_hand, reason: l.reason, note: `Stock count #${count.id}`, posting: true });
        n++;
      }
    }
    Object.assign(count, { status: "posted", posted_at: now(), signed_off_by: c.me.id });
    c.changed("stock_counts", "UPDATE", count);
    return n;
  },
  cancel_stock_count: (c, a) => {
    const count = countOf(c, a.p_count_id);
    Object.assign(count, { status: "cancelled", cancelled_at: now() });
    c.changed("stock_counts", "UPDATE", count);
    return null;
  },
};
