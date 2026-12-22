import type { Machine, Part } from "./types";

type Person = { full_name: string } | null;

/** A stock count session: a batch of parts locked from movements until it is signed off or cancelled. */
export interface StockCount {
  id: number;
  name: string | null;
  counted_by: string | null;
  submitted_by: string | null;
  signed_off_by: string | null;
  status: "open" | "posted" | "cancelled";
  created_at: string;
  /** Set while the count waits for a second person. The status stays "open", so the parts stay locked. */
  submitted_at: string | null;
  posted_at: string | null;
  cancelled_at: string | null;
  /** Why it was sent back, until it is sent for sign-off again. */
  return_note: string | null;
  starter?: Person;
  submitter?: Person;
  signer?: Person;
}

export interface StockCountLine {
  id: number;
  count_id: number;
  part_id: number;
  /** The stock when the count started. The part is locked, so it stays the stock until sign-off. */
  system_qty: number;
  /** The stock was unknown when the count started, so there is nothing to compare with. */
  system_unknown: boolean;
  /** Null until counted. */
  counted_qty: number | null;
  variance: number | null;
  counted_at: string | null;
  /** The number before the part was counted again. */
  first_qty: number | null;
  recounted_at: string | null;
  reason: string | null;
  part: Part;
}

export type CountSummary = StockCount & { lines: Pick<StockCountLine, "counted_qty" | "variance" | "system_unknown">[] };
export type PickPart = Pick<Part, "id" | "code" | "description" | "bin" | "machine_id" | "qty_unknown" | "image_path" | "unit">;

/** Where counts are read and saved: the database, or sample data in the browser for practice. Methods throw on failure. */
export interface CountStore {
  list(): Promise<CountSummary[]>;
  /** Every part that could be counted, and the ones locked by another open count. */
  pickable(): Promise<{ parts: PickPart[]; locked: Set<number> }>;
  /** `iCounted`: the person looking typed a number in this count, so they can't sign it off. */
  get(id: number): Promise<{ count: StockCount; lines: StockCountLine[]; iCounted: boolean } | null>;
  start(name: string, partIds: number[]): Promise<number>;
  setQty(lineId: number, qty: number): Promise<void>;
  recount(lineId: number, qty: number): Promise<void>;
  setReason(lineId: number, reason: string): Promise<void>;
  submit(id: number): Promise<void>;
  sendBack(id: number, note: string | null): Promise<void>;
  /** Signs the count off and returns how many parts changed. */
  post(id: number): Promise<number>;
  cancel(id: number): Promise<void>;
  watch(id: number, onLine: (line: StockCountLine) => void, onCount: () => void): () => void;
}

export interface CountEnv {
  /** Where the count pages live, e.g. "/count". */
  base: string;
  me: string;
  machines: Machine[];
  machineName: (id: number | null) => string;
  store: CountStore;
  /** Practice only. */
  practice?: {
    /** How many pieces really lie on the practice shelf. */
    onShelf: (partId: number) => number;
    /** Counts every part still open, so nobody has to type them all to see the next step. */
    fillRest: (countId: number) => void;
  };
}

/** Limits of a "big" difference. Migration 0018 (count_is_big) checks the same ones: change both together. */
export const BIG_DIFF = { pieces: 2, percent: 5, value: 500 };

type Compared = Pick<StockCountLine, "system_qty" | "system_unknown" | "counted_qty">;

export const isDiff = (l: Compared) => l.counted_qty !== null && !l.system_unknown && l.counted_qty !== l.system_qty;

export function isBig(l: Compared & { part: Pick<Part, "unit_price"> }) {
  if (l.counted_qty === null || l.system_unknown) return false;
  const off = Math.abs(l.counted_qty - l.system_qty);
  return (off >= BIG_DIFF.pieces && off * 100 >= BIG_DIFF.percent * l.system_qty) || off * (l.part.unit_price ?? 0) >= BIG_DIFF.value;
}

/** What a counted part still needs before the count can be sent for sign-off. */
export function todo(l: StockCountLine): "recount" | "reason" | null {
  if (!isBig(l)) return null;
  if (!l.recounted_at) return "recount";
  return l.reason ? null : "reason";
}

export const REASONS = [
  "Taken without logging",
  "Received without logging",
  "Found in another bin",
  "Damaged or thrown away",
  "The old number was wrong",
  "Not known",
];

/** Shelf order: rack, then level, then slot (A1-3 before A1-10), parts with no bin last. */
const collator = new Intl.Collator("en", { numeric: true });
export const byShelf = (a: { bin: string | null; code: string }, b: { bin: string | null; code: string }) =>
  Number(!a.bin) - Number(!b.bin) || collator.compare(a.bin ?? "", b.bin ?? "") || collator.compare(a.code, b.code);

/** "A1-3" → rack "A", shelf "A1". Bins that don't follow the pattern are their own shelf. */
export function shelfOf(bin: string | null) {
  if (!bin) return { rack: "No bin", shelf: "No bin" };
  const m = /^([A-Za-z]+)(\d+)/.exec(bin.trim());
  if (!m) return { rack: "Other", shelf: bin.trim() };
  return { rack: m[1].toUpperCase(), shelf: `${m[1].toUpperCase()}${m[2]}` };
}

export const countTitle = (c: Pick<StockCount, "id" | "name">) => c.name || `Count #${c.id}`;
export const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
