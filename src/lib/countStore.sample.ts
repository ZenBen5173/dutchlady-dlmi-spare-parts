import { byShelf, isBig, todo, type CountStore, type CountSummary, type StockCount, type StockCountLine } from "./counts";
import type { Machine, Part } from "./types";

/**
 * The practice stock count. Invented parts and people, kept in this browser only. It follows the same rules as the
 * database (migration 0018) but never talks to it, so nothing here can touch real stock.
 */

export const SAMPLE_PEOPLE = [
  { id: "siti", name: "Siti", job: "Storekeeper" },
  { id: "farid", name: "Farid", job: "Shift lead" },
] as const;
export type SamplePerson = (typeof SAMPLE_PEOPLE)[number]["id"];
const nameOf = (id: string | null) => (id ? { full_name: SAMPLE_PEOPLE.find((p) => p.id === id)?.name ?? id } : null);

export const SAMPLE_MACHINES: Machine[] = [
  { id: 1, name: "Sample filler", in_use: true },
  { id: 2, name: "Sample straw applicator", in_use: true },
  { id: 3, name: "Sample packer", in_use: true },
];

/** name, drawing, bin, machine, stock in the system (null = unknown), really on the shelf, price in RM */
type Seed = [string, string, string, number | null, number | null, number, number];
const SEED: Seed[] = [
  ["Ball bearing 25 mm", "bearing", "A1-1", 1, 8, 8, 24],
  ["Ball bearing 40 mm", "bearing", "A1-2", 1, 6, 5, 58],
  ["O-ring 40 x 3", "oring", "A1-3", 1, 60, 52, 2],
  ["O-ring 12 x 2", "oring", "A1-3", 2, 45, 45, 1],
  ["O-ring 75 x 5", "oring", "A1-4", 1, null, 9, 4],
  ["Hex bolt M8 x 30", "bolt", "A2-1", null, 120, 121, 1],
  ["Hex bolt M10 x 40", "bolt", "A2-1", null, 80, 80, 1],
  ["Hex bolt M12 x 60", "bolt", "A2-2", 3, 24, 24, 3],
  ["Drive belt 900 mm", "belt", "A2-3", 3, 4, 4, 140],
  ["Drive belt 1200 mm", "belt", "A2-4", 2, 3, 3, 165],
  ["Air valve 1/4 in", "valve", "B1-1", 1, 5, 5, 210],
  ["Air valve 1/2 in", "valve", "B1-2", 1, 2, 2, 280],
  ["Air cylinder 32 x 50", "cylinder", "B1-3", 2, 4, 3, 320],
  ["Air cylinder 50 x 100", "cylinder", "B1-4", 3, 2, 2, 410],
  ["Photo sensor", "sensor", "B2-1", 2, 7, 7, 185],
  ["Level sensor", "sensor", "B2-2", 1, 3, 3, 460],
  ["Steam filter", "filter", "B2-3", 1, 10, 6, 75],
  ["Air filter", "filter", "B2-4", 1, null, 12, 48],
  ["Drive gear 24 teeth", "gear", "C1-1", 3, 5, 5, 230],
  ["Drive gear 36 teeth", "gear", "C1-2", 3, 2, 2, 295],
  ["Servo drive 1.5 kW", "drive", "C1-3", 1, 2, 1, 3200],
  ["Servo drive 0.7 kW", "drive", "C1-4", 2, 1, 1, 2400],
];

interface Data {
  parts: { qty: number; unknown: boolean; shelf: number }[];
  counts: StockCount[];
  lines: (Omit<StockCountLine, "part"> & { by: string[] })[];
}

const KEY = "dlmi-practice-count-v1";
const now = () => new Date().toISOString();
const ago = (hours: number) => new Date(Date.now() - hours * 3600_000).toISOString();

function blankLine(id: number, count_id: number, part_id: number, system_qty: number, system_unknown: boolean): Data["lines"][number] {
  return { id, count_id, part_id, system_qty, system_unknown, counted_qty: null, variance: null, counted_at: null, first_qty: null, recounted_at: null, reason: null, by: [] };
}
function blankCount(id: number, name: string, by: string, created_at: string): StockCount {
  return {
    id, name, counted_by: by, submitted_by: null, signed_off_by: null, status: "open", created_at,
    submitted_at: null, posted_at: null, cancelled_at: null, return_note: null,
  };
}

/** Starts with one finished count, and one that Farid counted and Siti can sign off. */
function seed(): Data {
  const parts = SEED.map(([, , , , system, shelf]) => ({ qty: system ?? 0, unknown: system === null, shelf }));
  const counted = (id: number, count: number, part: number, system: number, qty: number, extra: Partial<Data["lines"][number]> = {}) => ({
    ...blankLine(id, count, part, system, false), counted_qty: qty, variance: qty - system, counted_at: ago(3), by: ["farid"], ...extra,
  });
  return {
    parts,
    counts: [
      { ...blankCount(1, "Shelf C1", "siti", ago(190)), submitted_by: "siti", submitted_at: ago(189), signed_off_by: "farid", posted_at: ago(188), status: "posted" },
      { ...blankCount(2, "Shelf B2", "farid", ago(4)), submitted_by: "farid", submitted_at: ago(2) },
    ],
    lines: [
      counted(1, 1, 19, 5, 5, { by: ["siti"] }),
      counted(2, 1, 20, 3, 2, { by: ["siti"] }),
      counted(3, 1, 21, 2, 2, { by: ["siti"] }),
      counted(4, 1, 22, 1, 1, { by: ["siti"] }),
      counted(5, 2, 15, 7, 7),
      counted(6, 2, 16, 3, 3),
      counted(7, 2, 17, 10, 6, { first_qty: 5, recounted_at: ago(2), reason: "Taken without logging" }),
      { ...counted(8, 2, 18, 0, 12), system_unknown: true },
    ],
  };
}

const partOf = (id: number, d: Data): Part => {
  const [description, art, bin, machine_id, , , unit_price] = SEED[id - 1];
  const s = d.parts[id - 1];
  return {
    id, code: `SAMPLE-${String(id).padStart(3, "0")}`, alt_codes: "", description, category: null, brand: null, standard: null, size: null,
    qty_on_hand: s.qty, qty_unknown: s.unknown, unit: "pcs", bin, machine_id, station_id: null, image_path: `/sample-parts/${art}.svg`,
    supplier_id: null, is_critical: false, is_food_contact: false, sourcing: "generic_ok", threshold: 1, restock_qty: 1, reorder_point: null,
    lead_time_days: null, unit_price, warranty_months: null, shelf_life_months: null, stock_status: s.unknown ? "unknown" : "ok", updated_at: now(),
  };
};

export type SampleStore = CountStore & { onShelf: (partId: number) => number; fillRest: (countId: number) => void; reset: () => void };

/** `who` is asked on every change, so the practice can switch between people. */
export function createSampleStore(who: () => SamplePerson): SampleStore {
  let data: Data | null = null;
  const watchers = new Set<() => void>();

  // read on first use, in the browser: the server has no storage
  const d = () => {
    if (data) return data;
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) data = JSON.parse(raw) as Data;
    } catch {
      // storage blocked or broken: start fresh, and keep it in memory
    }
    return (data ??= seed());
  };
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(d()));
    } catch {
      // still works until the page closes
    }
  };

  const openCount = (id: number) => {
    const c = d().counts.find((x) => x.id === id);
    if (!c) throw new Error("Count not found");
    if (c.status !== "open") throw new Error("This count is already closed");
    return c;
  };
  const openLine = (id: number) => {
    const l = d().lines.find((x) => x.id === id);
    if (!l) throw new Error("Count not found");
    if (openCount(l.count_id).submitted_at) throw new Error("This count is waiting for sign-off. Send it back first to change a number.");
    return l;
  };
  const type = (l: Data["lines"][number], qty: number) => {
    l.counted_qty = qty;
    l.variance = qty - l.system_qty;
    l.counted_at = now();
    l.reason = null;
    if (!l.by.includes(who())) l.by.push(who());
  };
  const linesOf = (id: number) => d().lines.filter((l) => l.count_id === id);
  const typedIn = (id: number) => linesOf(id).some((l) => l.by.includes(who()));
  const withNames = (c: StockCount): StockCount => ({ ...c, starter: nameOf(c.counted_by), submitter: nameOf(c.submitted_by), signer: nameOf(c.signed_off_by) });
  const full = (l: Data["lines"][number]): StockCountLine => ({ ...l, part: partOf(l.part_id, d()) });

  return {
    async list() {
      return d()
        .counts.map((c): CountSummary => ({ ...withNames(c), lines: linesOf(c.id) }))
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    },
    async pickable() {
      const open = new Set(d().counts.filter((c) => c.status === "open").map((c) => c.id));
      return {
        parts: SEED.map((_, i) => partOf(i + 1, d())).sort(byShelf),
        locked: new Set(d().lines.filter((l) => open.has(l.count_id)).map((l) => l.part_id)),
      };
    },
    async get(id) {
      const c = d().counts.find((x) => x.id === id);
      if (!c) return null;
      return { count: withNames(c), lines: linesOf(id).map(full).sort((a, b) => byShelf(a.part, b.part)), iCounted: typedIn(id) };
    },
    async start(name, partIds) {
      const { locked } = await this.pickable();
      if (partIds.some((p) => locked.has(p))) throw new Error("Some of these parts are already in another open count");
      const id = Math.max(0, ...d().counts.map((c) => c.id)) + 1;
      let line = Math.max(0, ...d().lines.map((l) => l.id));
      d().counts.push(blankCount(id, name, who(), now()));
      for (const p of partIds) {
        const s = d().parts[p - 1];
        d().lines.push(blankLine(++line, id, p, s.qty, s.unknown));
      }
      save();
      return id;
    },
    async setQty(lineId, qty) {
      const l = openLine(lineId);
      type(l, qty);
      l.first_qty = null;
      l.recounted_at = null;
      save();
    },
    async recount(lineId, qty) {
      const l = openLine(lineId);
      l.first_qty ??= l.counted_qty;
      type(l, qty);
      l.recounted_at = now();
      save();
    },
    async setReason(lineId, reason) {
      openLine(lineId).reason = reason;
      save();
    },
    async submit(id) {
      const c = openCount(id);
      const lines = linesOf(id).map(full);
      if (lines.some((l) => l.counted_qty === null)) throw new Error("Some parts are not counted yet");
      if (lines.some((l) => isBig(l) && todo(l))) throw new Error("Big differences need a second count and a reason");
      Object.assign(c, { submitted_at: now(), submitted_by: who(), return_note: null });
      save();
    },
    async sendBack(id, note) {
      Object.assign(openCount(id), { submitted_at: null, submitted_by: null, return_note: note });
      save();
    },
    async post(id) {
      const c = openCount(id);
      if (!c.submitted_at) throw new Error("This count has not been sent for sign-off yet");
      if (typedIn(id)) throw new Error("You counted in this count, so someone else has to sign it off");
      let n = 0;
      for (const l of linesOf(id)) {
        const s = d().parts[l.part_id - 1];
        if (s.qty !== l.counted_qty) n++;
        s.qty = l.counted_qty!;
        s.unknown = false;
      }
      Object.assign(c, { status: "posted", posted_at: now(), signed_off_by: who() });
      save();
      return n;
    },
    async cancel(id) {
      Object.assign(openCount(id), { status: "cancelled", cancelled_at: now() });
      save();
    },
    watch(_id, _onLine, onCount) {
      watchers.add(onCount);
      return () => watchers.delete(onCount);
    },

    onShelf: (partId) => d().parts[partId - 1].shelf,
    fillRest(id) {
      for (const l of linesOf(id)) if (l.counted_qty === null) type(l, d().parts[l.part_id - 1].shelf);
      save();
      watchers.forEach((w) => w());
    },
    reset() {
      data = seed();
      save();
    },
  };
}
