import { shelvesOf } from "./boxes";
import type { Part, StockStatus } from "./types";

// The store room as a 3D drawing. A bin code says rack, bay and place: "C2-10" is rack C, bay 2, place 10.
// Nobody has given us a floor plan, so where the racks stand (two columns, A and B at the back) and how the places
// are counted (five across, from the top row down) are assumptions. Change them here only.

export const ACROSS = 5;
/** What the room holds when no part says otherwise. A code outside it makes the room grow. */
const USUAL = { racks: ["A", "B", "C", "D", "E", "F"], bays: 3, places: 15 };

export interface Spot {
  /** "C2-10" */
  code: string;
  rack: string;
  bay: number;
  place: number;
  /** middle of the bin, in units of one bin width */
  x: number;
  y: number;
  z: number;
}
export interface Room {
  racks: { name: string; x: number; z: number }[];
  bays: number;
  levels: number;
  spots: Spot[];
  width: number;
  depth: number;
}

export const BAY_WIDTH = ACROSS + 0.45;
export const LEVEL_HEIGHT = 1.05;
const AISLE = 3.8;
const ROW_GAP = 7.2;

/** Reads "c2 - 10" as C2-10. Null for anything that is not a place on a rack. */
export function readSpot(code: string) {
  const m = /^([A-Z])(\d)-(\d{1,2})$/.exec(code.replace(/\s+/g, "").toUpperCase());
  if (!m || m[2] === "0" || Number(m[3]) === 0) return null;
  const [rack, bay, place] = [m[1], Number(m[2]), Number(m[3])];
  return { code: `${rack}${bay}-${place}`, rack, bay, place };
}

/** Every place on the map a part lies in. */
export const spotsOf = (bin: string | null) => [...new Set(shelvesOf(bin).flatMap((s) => readSpot(s)?.code ?? []))];

export function buildRoom(codes: Iterable<string> = []): Room {
  const names = new Set(USUAL.racks);
  let { bays, places } = USUAL;
  for (const c of codes) {
    const s = readSpot(c);
    if (!s) continue;
    names.add(s.rack);
    bays = Math.max(bays, s.bay);
    places = Math.max(places, s.place);
  }
  const levels = Math.ceil(places / ACROSS);
  const rackWidth = bays * BAY_WIDTH - 0.45;
  const rows = Math.ceil(names.size / 2);
  const racks = [...names].sort().map((name, i) => ({
    name,
    x: i % 2 ? AISLE / 2 : -AISLE / 2 - rackWidth,
    z: (Math.floor(i / 2) - (rows - 1) / 2) * ROW_GAP,
  }));
  const spots = racks.flatMap((r) =>
    Array.from({ length: bays * levels * ACROSS }, (_, i): Spot => {
      const bay = Math.floor(i / (levels * ACROSS)) + 1;
      const n = i % (levels * ACROSS);
      return {
        code: `${r.name}${bay}-${n + 1}`,
        rack: r.name,
        bay,
        place: n + 1,
        x: r.x + (bay - 1) * BAY_WIDTH + (n % ACROSS) + 0.5,
        y: 0.62 + (levels - 1 - Math.floor(n / ACROSS)) * LEVEL_HEIGHT,
        z: r.z,
      };
    }),
  );
  return { racks, bays, levels, spots, width: rackWidth * 2 + AISLE, depth: (rows - 1) * ROW_GAP };
}

type Stock = Pick<Part, "qty_on_hand" | "qty_unknown" | "threshold" | "stock_status">;
export type Pace = { daily_rate: number; days_of_cover: number | null };

/** Pieces left after some days at the usual pace, if nothing is ordered. Never used often enough to know: it stays. */
export const leftOn = (p: Stock, pace: Pace | undefined, day: number) =>
  day && pace?.days_of_cover != null ? Math.max(0, Math.ceil(p.qty_on_hand - pace.daily_rate * day - 1e-9)) : p.qty_on_hand;

/** The same rule as the stock_status column (migration 0004), for a day ahead. */
export function statusOn(p: Stock, pace: Pace | undefined, day: number): StockStatus {
  if (!day || p.qty_unknown) return p.stock_status;
  const left = leftOn(p, pace, day);
  return left <= 0 ? "out" : left <= Math.max(p.threshold, 1) ? "risk" : "ok";
}

export interface BinLook {
  status: StockStatus;
  /** How much of the bin is high risk, 0 to 1. Most bins hold one such part, so the shade says how many. */
  share: number;
}

/** One look for a bin of several parts: red if anything is out, else amber by how many are high risk. */
export function lookOf(statuses: StockStatus[]): BinLook | null {
  if (!statuses.length) return null;
  const share = statuses.filter((s) => s === "risk" || s === "out").length / statuses.length;
  const status = statuses.includes("out") ? "out" : share ? "risk" : statuses.every((s) => s === "unknown") ? "unknown" : "ok";
  return { status, share };
}
