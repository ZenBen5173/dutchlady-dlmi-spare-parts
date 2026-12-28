import { isOnShelf, splitTake, type Box, type TakePart, type TakeStore } from "./boxes";
import type { Machine, Station } from "./types";

/** The practice take: invented parts, kept in this tab only. It never talks to the database. */

export const SAMPLE_MACHINES: Machine[] = [
  { id: 1, name: "Sample filler", in_use: true },
  { id: 2, name: "Sample straw applicator", in_use: true },
  { id: 3, name: "Sample packer", in_use: true },
];
export const SAMPLE_STATIONS: Station[] = [
  { id: 1, machine_id: 1, name: "Jaw" },
  { id: 2, machine_id: 1, name: "Infeed" },
  { id: 3, machine_id: 3, name: "Conveyor" },
];

/** name, drawing, shelf, machine, then the boxes: [arrived days ago (null = before boxes started), pieces] */
type Seed = [string, string, string, number, [number | null, number][]];
const SEED: Seed[] = [
  ["Ball bearing 25 mm", "bearing", "A1-1", 1, [[null, 3], [41, 5]]],
  ["Ball bearing 40 mm", "bearing", "A1-2", 1, [[63, 2], [12, 4]]],
  ["O-ring 40 x 3", "oring", "A1-3", 1, [[null, 8], [55, 20], [6, 20]]],
  ["O-ring 75 x 5", "oring", "A1-4", 1, [[30, 9]]],
  ["Drive belt 900 mm", "belt", "A2-3", 3, [[90, 1], [20, 3]]],
  ["Air valve 1/4 in", "valve", "B1-1", 1, [[null, 2], [15, 3]]],
  ["Photo sensor", "sensor", "B2-1", 2, [[70, 4], [9, 3]]],
  ["Level sensor", "sensor", "B2-2", 1, []],
  ["Steam filter", "filter", "B2-3", 1, [[33, 6]]],
  ["Drive gear 24 teeth", "gear", "C1-1", 3, [[48, 2], [5, 3]]],
];

export type SampleTakeStore = TakeStore & { allBoxes: () => Box[]; reset: () => void };

const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);

export function createSampleTakeStore(): SampleTakeStore {
  let boxes: Box[] = [];
  const reset = () => {
    // the numbers follow the order the boxes came in, as they do in the database
    boxes = SEED.flatMap(([, , , , list], i) => list.map(([ago, qty]) => ({ part: i + 1, ago, qty })))
      .sort((a, b) => (b.ago ?? 9999) - (a.ago ?? 9999))
      .map((b, i) => ({ id: i + 1, part_id: b.part, received_on: b.ago === null ? null : day(b.ago), qty_in: b.qty, qty_left: b.qty, source: b.ago === null ? "Opening stock" : "Sample order" }));
  };
  reset();

  const part = (id: number): TakePart => {
    const [description, art, bin, machine_id] = SEED[id - 1];
    return {
      id, code: `SAMPLE-${String(id).padStart(3, "0")}`, description, unit: "pcs", bin, machine_id, station_id: null,
      qty_on_hand: boxes.filter((b) => b.part_id === id).reduce((s, b) => s + b.qty_left, 0),
      qty_unknown: false, image_path: `/sample-parts/${art}.svg`, is_critical: false,
    };
  };
  const all = () => SEED.map((_, i) => part(i + 1));

  return {
    reset,
    allBoxes: () => boxes.map((b) => ({ ...b })),
    async search(q) {
      const words = q.toLowerCase().split(/\s+/).filter(Boolean);
      return all().filter((p) => words.every((w) => `${p.code} ${p.description} ${p.bin}`.toLowerCase().includes(w)));
    },
    // there are no real photos to compare with here, so any photo "looks like" the bearings
    identify: async () => {
      await new Promise((r) => setTimeout(r, 900));
      return [part(2), part(1), part(4)];
    },
    part: async (id) => (SEED[id - 1] ? part(id) : null),
    onShelf: async (bin) => all().filter((p) => isOnShelf(p.bin, bin)),
    boxes: async (id) => boxes.filter((b) => b.part_id === id && b.qty_left > 0).map((b) => ({ ...b })),
    box: async (id) => boxes.find((b) => b.id === id) ?? null,
    lockedBy: async () => null,
    async take(t) {
      const have = part(t.part.id).qty_on_hand;
      if (t.qty > have) throw new Error(`Only ${have} in stock for ${t.part.code}`);
      for (const s of splitTake(boxes.filter((b) => b.part_id === t.part.id), t.boxId, t.qty)) boxes.find((b) => b.id === s.box.id)!.qty_left -= s.qty;
    },
    async undo(t) {
      const mine = boxes.filter((b) => b.part_id === t.part.id);
      (mine.find((b) => b.id === t.boxId) ?? mine[mine.length - 1]).qty_left += t.qty;
    },
  };
}
