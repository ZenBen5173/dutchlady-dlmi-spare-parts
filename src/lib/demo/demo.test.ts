import { beforeEach, describe, expect, it } from "vitest";
import { answer, type Backend } from "./backend";
import { fillGaps } from "./fill";
import type { Row } from "./query";
import type { Tables } from "./views";

const me = { id: "me", username: "me", full_name: "Me", role: "admin", active: true };
const KINDS = ["Seal", "Sensor/Instrument", "Belt", "Fastener/Key", "Shaft", "Valve", "Bearing/Rod end", "Bracket/Structure"];

function real(): Tables {
  const empty = ["restock_tasks", "notifications", "stock_counts", "stock_count_lines", "purchase_orders", "purchase_order_lines", "part_prices", "part_documents", "calendar_events", "kits", "kit_parts", "service_plans", "service_plan_parts", "warranty_claims", "procedures", "app_settings", "part_boxes", "part_codes", "machine_checks", "downtime_settings"];
  const parts = Array.from({ length: 1200 }, (_, i): Row => ({
    id: i + 1, code: `P-${i + 1}`, alt_codes: "", description: `Part ${i + 1}`, category: KINDS[i % KINDS.length], qty_on_hand: i % 200 === 0 ? 0 : 1 + (i % 7), qty_unknown: false, unit: "pcs",
    bin: `${"ABCDEFGH"[Math.floor(i / 8) % 8]}${1 + (Math.floor(i / 64) % 19)}-${1 + (i % 8)}`, machine_id: i % 3 ? 1 + (i % 2) : null, station_id: null, supplier_id: i % 9 ? 1 : 2, is_critical: false, is_food_contact: false, sourcing: "oem_only",
    threshold: 1, restock_qty: 1, reorder_point: null, lead_time_days: null, unit_price: 10 + i, warranty_months: null, shelf_life_months: null, active: true, stock_status: "ok", image_path: null,
  }));
  return {
    ...Object.fromEntries(empty.map((t) => [t, []])),
    parts,
    machines: [{ id: 1, name: "Filler", in_use: true }, { id: 2, name: "Packer", in_use: true }],
    stations: [],
    suppliers: [{ id: 1, name: "Maker", is_oem: true, lead_time_days: 21, shipping_cost: 0, phone: "real" }, { id: 2, name: "Shop", is_oem: false, lead_time_days: 7, shipping_cost: 0, phone: null }],
    profiles: [{ ...me }],
    stock_movements: [{ id: 5, part_id: 3, type: "take", qty: -1, balance_after: 3, machine_id: 1, created_at: "2026-04-01T01:00:00Z", is_simulated: false, status: "complete" }],
  };
}

let b: Backend;
beforeEach(() => {
  const t = real();
  fillGaps(t, t.profiles[0]);
  b = { t, me: t.profiles[0] };
});
const get = async (path: string, query = "", headers: Record<string, string> = {}) => answer(b, "GET", path, new URLSearchParams(query), new Headers(headers), undefined);
const rows = async (path: string, query = "") => (await get(path, query)).json() as Promise<Row[]>;
const rpc = async (name: string, body: Row) => {
  const res = await answer(b, "POST", `rpc/${name}`, new URLSearchParams(), new Headers(), body);
  const text = await res.text();
  return { ok: res.ok, data: text ? JSON.parse(text) : null };
};

describe("sample data", () => {
  it("keeps real values and real records", () => {
    const before = real();
    before.parts.forEach((p, i) => expect(b.t.parts[i]).toMatchObject({ code: p.code, qty_on_hand: p.qty_on_hand, unit_price: p.unit_price, bin: p.bin }));
    expect(b.t.parts[1].machine_id).toBe(before.parts[1].machine_id);
    expect(b.t.suppliers[0].phone).toBe("real");
    expect(b.t.stock_movements.filter((m) => m.part_id === 3)).toEqual(before.stock_movements);
  });

  it("fills every list, and marks invented records", () => {
    for (const [name, list] of Object.entries(b.t)) if (!["procedures", "app_settings", "part_codes", "machine_checks", "downtime_settings"].includes(name)) expect(list.length, name).toBeGreaterThan(0);
    expect(b.t.stock_movements.filter((m) => m.id !== 5).every((m) => m.is_simulated)).toBe(true);
  });

  it("has balances that add up to the stock on the shelf", () => {
    for (const p of b.t.parts) {
      const moves = b.t.stock_movements.filter((m) => m.part_id === p.id && m.is_simulated);
      moves.forEach((m, i) => {
        expect(m.balance_after).toBeGreaterThanOrEqual(0);
        if (i) expect(m.balance_after - m.qty).toBe(moves[i - 1].balance_after);
      });
      if (moves.length) expect(moves.at(-1)!.balance_after).toBe(p.qty_on_hand);
      expect(b.t.part_boxes.filter((x) => x.part_id === p.id).reduce((s, x) => s + x.qty_left, 0)).toBe(p.qty_on_hand);
    }
    expect(b.t.stock_movements.every((m) => Date.parse(m.created_at) <= Date.now())).toBe(true);
  });

  it("gives every planning page something to show", async () => {
    for (const v of ["part_wear_cycles", "part_pairs", "warranty_candidates", "supplier_quality", "usage_by_part"]) expect((await rows(v)).length, v).toBeGreaterThan(0);
    expect(new Set((await rows("purchase_orders")).map((o) => o.status))).toEqual(new Set(["quotation", "ordered", "arrived", "shelved", "cancelled"]));
  });
});

describe("queries", () => {
  it("joins, filters and counts like the database", async () => {
    const orders = await rows("purchase_orders", "select=*,purchase_order_lines(*,parts(id,code))&status=in.(ordered,arrived)&order=created_at.desc&limit=2");
    expect(orders).toHaveLength(2);
    expect(orders[0].purchase_order_lines[0].parts.code).toMatch(/^P-/);
    const found = await rows("stock_movements", "select=*,parts!inner(code)&parts.code=ilike.%25P-3");
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((m) => m.parts.code.endsWith("P-3"))).toBe(true);
    const locked = await rows("stock_count_lines", "select=part_id,count:stock_counts!inner(status)&count.status=eq.open");
    expect(locked.length).toBeGreaterThan(0);
    const people = await rows("stock_counts", "select=name,starter:profiles!stock_counts_counted_by_fkey(full_name)");
    expect(people[0].starter.full_name).toBe("Aisyah");
    const page = await get("parts", "select=id&order=id.desc&offset=10&limit=5", { prefer: "count=exact" });
    expect(page.headers.get("content-range")).toBe("10-14/1200");
    expect(((await page.json()) as Row[])[0].id).toBe(1190);
    expect(await rows("dead_stock", "select=*&or=(days_idle.gt.90,days_idle.is.null)&limit=3")).toHaveLength(3);
  });
});

describe("changes", () => {
  const free = () => b.t.parts.find((p) => p.qty_on_hand >= 3 && !b.t.stock_count_lines.some((l) => l.part_id === p.id))!;

  it("takes a part from the demo stock and its boxes", async () => {
    const p = free();
    const had = p.qty_on_hand;
    expect((await rpc("record_movement", { p_part_id: p.id, p_type: "take", p_qty: 2 })).data).toMatchObject({ balance_after: had - 2, is_simulated: true });
    expect((await rows("parts", `id=eq.${p.id}`))[0].qty_on_hand).toBe(had - 2);
    expect(b.t.part_boxes.filter((x) => x.part_id === p.id).reduce((s, x) => s + x.qty_left, 0)).toBe(had - 2);
    expect((await rpc("record_movement", { p_part_id: p.id, p_type: "take", p_qty: 999 })).ok).toBe(false);
  });

  it("warns once when a machine suddenly uses too many, and again after it was checked", async () => {
    const locked = new Set(b.t.stock_count_lines.map((l) => l.part_id));
    const old = Date.now() - 40 * 86_400_000;
    const p = b.t.parts.find((x) => {
      const takes = b.t.stock_movements.filter((m) => m.part_id === x.id && m.type === "take");
      return x.qty_on_hand >= 6 && !locked.has(x.id) && takes.length >= 2 && takes.length <= 4 && takes.every((m) => m.qty === -1 && Date.parse(m.created_at) < old);
    })!;
    const alerts = () => b.t.notifications.filter((n) => n.kind === "machine_check").length;
    const take = (n: number) => rpc("record_movement", { p_part_id: p.id, p_type: "take", p_qty: n });
    await take(1);
    expect(alerts()).toBe(0);
    await take(3);
    expect(alerts()).toBe(1);
    await take(1);
    expect(alerts()).toBe(1);
    const checked_at = new Date().toISOString();
    await answer(b, "POST", "machine_checks", new URLSearchParams("on_conflict=machine_id,part_id"), new Headers({ prefer: "resolution=merge-duplicates" }), { machine_id: p.machine_id, part_id: p.id, checked_at });
    await new Promise((r) => setTimeout(r, 5));
    await take(1);
    expect(alerts()).toBe(2);
  });

  it("moves an order from quotation to the shelves", async () => {
    const p = b.t.parts.find((x) => !b.t.purchase_order_lines.some((l) => l.part_id === x.id) && !b.t.stock_count_lines.some((l) => l.part_id === x.id))!;
    const had = p.qty_on_hand;
    const { data } = await rpc("create_purchase_order", { p_supplier_id: 1, p_lines: [{ part_id: p.id, qty: 4 }] });
    for (const s of ["ordered", "arrived", "shelved"]) expect((await rpc("advance_purchase_order", { p_order_id: data.id, p_status: s })).ok).toBe(true);
    expect(p.qty_on_hand).toBe(had + 4);
  });

  describe("a delivery that comes short", () => {
    const placed = async (qty: number[]) => {
      const busy = new Set([...b.t.purchase_order_lines, ...b.t.stock_count_lines].map((l) => l.part_id));
      const parts = b.t.parts.filter((x) => x.qty_on_hand > 0 && !busy.has(x.id) && !b.t.restock_tasks.some((k) => k.part_id === x.id)).slice(0, qty.length);
      const { data } = await rpc("create_purchase_order", { p_supplier_id: 1, p_lines: parts.map((p, i) => ({ part_id: p.id, qty: qty[i] })) });
      await rpc("advance_purchase_order", { p_order_id: data.id, p_status: "ordered", p_expected_on: "2026-12-01" });
      return { id: data.id as number, parts, lines: b.t.purchase_order_lines.filter((l) => l.order_id === data.id) };
    };
    const receive = (id: number, lines: Row[], qty: number[], rest?: string) =>
      rpc("advance_purchase_order", { p_order_id: id, p_status: "arrived", p_received: lines.map((l, i) => ({ line_id: l.id, qty: qty[i] })), p_rest_on: rest });
    const open = (part: number) => b.t.restock_tasks.filter((k) => k.part_id === part && ["alerted", "ordered"].includes(k.status));

    it("keeps the rest on an order of its own", async () => {
      const { id, parts, lines } = await placed([10, 3]);
      const had = parts[0].qty_on_hand;
      await receive(id, lines, [4, 3], "2027-01-15");
      const rest = b.t.purchase_orders.at(-1)!;
      expect(rest).toMatchObject({ status: "ordered", expected_on: "2027-01-15", notes: `Rest of PO-${String(id).padStart(4, "0")}`, arrived_at: null });
      expect(b.t.purchase_order_lines.filter((l) => l.order_id === rest.id)).toMatchObject([{ part_id: parts[0].id, qty: 6, received_qty: null }]);
      expect(b.t.purchase_orders.find((o) => o.id === id)).toMatchObject({ status: "arrived", expected_on: "2026-12-01" });
      expect(open(parts[0].id)).toMatchObject([{ status: "ordered", order_id: rest.id }]);
      expect(open(parts[1].id)).toEqual([]);
      await receive(rest.id, b.t.purchase_order_lines.filter((l) => l.order_id === rest.id), [6]);
      expect(parts[0].qty_on_hand).toBe(had + 10);
      expect(open(parts[0].id)).toEqual([]);
      expect(b.t.purchase_orders.at(-1)).toBe(rest);
    });

    it("closes the order when nothing more will come", async () => {
      const { id, parts, lines } = await placed([2, 2]);
      const count = b.t.purchase_orders.length;
      await rpc("record_movement", { p_part_id: parts[0].id, p_type: "take", p_qty: parts[0].qty_on_hand });
      // running out while it is on its way does not ask for a second order
      expect(open(parts[0].id)).toMatchObject([{ status: "ordered", order_id: id }]);
      await receive(id, lines, [0, 2]);
      expect(b.t.purchase_orders).toHaveLength(count);
      expect(open(parts[0].id)).toMatchObject([{ status: "alerted", order_id: null }]);
    });
  });

  it("signs off a waiting count", async () => {
    const waiting = b.t.stock_counts.find((c) => c.submitted_at && c.status === "open")!;
    expect((await rpc("post_stock_count", { p_count_id: waiting.id })).data).toBe(1);
  });

  it("adds and removes rows, and refuses real accounts and unknown requests", async () => {
    const send = (method: string, table: string, query: string, body?: Row) => answer(b, method, table, new URLSearchParams(query), new Headers(), body);
    expect((await send("POST", "calendar_events", "", { title: "x", starts_on: "2027-05-01", ends_on: "2027-05-01" })).status).toBe(201);
    expect((await send("DELETE", "kits", "id=eq.1")).status).toBe(204);
    expect(b.t.kit_parts.some((k) => k.kit_id === 1)).toBe(false);
    expect((await send("DELETE", "kits", "")).ok).toBe(false);
    expect((await send("PATCH", "profiles", "id=eq.me", { active: false })).ok).toBe(false);
    expect((await rpc("admin_set_password", {})).ok).toBe(false);
    expect((await rpc("something_new", {})).ok).toBe(false);
  });
});
