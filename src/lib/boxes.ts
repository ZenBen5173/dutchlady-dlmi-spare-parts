import type { Machine, Part, Station } from "./types";

// Boxes: every delivery of a part is one box with its own QR label, so the oldest is used first (migration 0020).

export interface Box {
  id: number;
  part_id: number;
  /** null: it was already here when boxes started, so it counts as the oldest */
  received_on: string | null;
  qty_in: number;
  qty_left: number;
  /** where it came from, e.g. PO-0007 */
  source: string | null;
}

export type TakePart = Pick<
  Part,
  "id" | "code" | "description" | "qty_on_hand" | "qty_unknown" | "unit" | "bin" | "machine_id" | "station_id" | "image_path" | "is_critical"
>;

export interface Take {
  part: TakePart;
  /** null when this part has no boxes recorded */
  boxId: number | null;
  qty: number;
  machineId: number | null;
  stationId: number | null;
  reason: string;
  note: string;
}

/** Where the take screens read and write: the database, or the practice's sample parts. */
export interface TakeStore {
  search(q: string): Promise<TakePart[]>;
  /** The parts that look most like the photo, best first. */
  identify(photo: Blob, onProgress: (done: number, total: number) => void): Promise<TakePart[]>;
  part(id: number): Promise<TakePart | null>;
  onShelf(bin: string): Promise<TakePart[]>;
  /** The boxes with pieces left, oldest first. null: the database has no boxes yet. */
  boxes(partId: number): Promise<Box[] | null>;
  box(id: number): Promise<Box | null>;
  /** The open stock count that locks this part, if any. */
  lockedBy(partId: number): Promise<number | null>;
  take(t: Take): Promise<void>;
  /** Puts back what was just taken by mistake. */
  undo(t: Take): Promise<void>;
}

export interface TakeEnv {
  base: string;
  store: TakeStore;
  machines: Machine[];
  stations: Station[];
  practice: boolean;
}

export const boxRef = (id: number) => `BX-${String(id).padStart(4, "0")}`;

/** A part can lie on more than one shelf: "A1-3, B2-9". */
export const shelvesOf = (bin: string | null) => (bin ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const same = (a: string, b: string) => a.replace(/\s+/g, "").toUpperCase() === b.replace(/\s+/g, "").toUpperCase();
export const isOnShelf = (bin: string | null, shelf: string) => shelvesOf(bin).some((s) => same(s, shelf));

export const oldestFirst = (boxes: Box[]) =>
  boxes
    .filter((b) => b.qty_left > 0)
    .sort((a, b) => (a.received_on ?? "").localeCompare(b.received_on ?? "") || a.id - b.id);

/** What comes out of which box: the scanned one first, then the oldest. The database does the same (move_boxes). */
export function splitTake(boxes: Box[], firstId: number | null, qty: number) {
  const list = oldestFirst(boxes);
  const order = [...list.filter((b) => b.id === firstId), ...list.filter((b) => b.id !== firstId)];
  const out: { box: Box; qty: number }[] = [];
  let left = qty;
  for (const box of order) {
    if (left <= 0) break;
    const n = Math.min(box.qty_left, left);
    out.push({ box, qty: n });
    left -= n;
  }
  return out;
}

// The labels hold a web address, so the phone's own camera opens the right page too.
export const boxUrl = (origin: string, id: number) => `${origin}/take?box=${boxRef(id)}`;
export const shelfUrl = (origin: string, bin: string) => `${origin}/take?shelf=${encodeURIComponent(bin)}`;

export type Scan = { kind: "box"; id: number } | { kind: "shelf"; bin: string } | { kind: "other"; text: string };

/** Reads a label, or the same code typed by hand. */
export function readScan(raw: string): Scan {
  let text = raw.trim();
  try {
    const p = new URL(text).searchParams;
    const shelf = (p.get("shelf") ?? p.get("bin"))?.trim();
    if (shelf) return { kind: "shelf", bin: shelf };
    text = p.get("box")?.trim() ?? text;
  } catch {
    // not an address: a typed code
  }
  const box = text.match(/^BX[-\s]?0*(\d{1,9})$/i);
  if (box) return { kind: "box", id: Number(box[1]) };
  if (/^[A-Z]{1,2}\d{1,3}\s*-\s*\d{1,3}$/i.test(text)) return { kind: "shelf", bin: text.replace(/\s+/g, "").toUpperCase() };
  return { kind: "other", text };
}
