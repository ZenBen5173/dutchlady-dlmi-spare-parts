import { describe, expect, it } from "vitest";
import { boxRef, boxUrl, isOnShelf, oldestFirst, readScan, shelfUrl, splitTake, type Box } from "./boxes";
import { readHeard } from "./heard";
import { createSampleTakeStore } from "./takeStore.sample";

const box = (id: number, received_on: string | null, qty_left: number): Box => ({ id, part_id: 1, received_on, qty_in: 10, qty_left, source: null });
const BOXES = [box(3, "2026-11-02", 5), box(2, "2026-09-10", 2), box(4, "2026-09-01", 0), box(5, null, 1)];

describe("first in, first out", () => {
  it("puts undated stock first, then by date, and drops empty boxes", () => {
    expect(oldestFirst(BOXES).map((b) => b.id)).toEqual([5, 2, 3]);
  });
  it("uses the scanned box first, then the oldest", () => {
    const split = (first: number | null, qty: number) => splitTake(BOXES, first, qty).map((s) => [s.box.id, s.qty]);
    expect(split(5, 1)).toEqual([[5, 1]]);
    expect(split(5, 4)).toEqual([[5, 1], [2, 2], [3, 1]]);
    expect(split(3, 6)).toEqual([[3, 5], [5, 1]]);
    expect(split(null, 2)).toEqual([[5, 1], [2, 1]]);
  });
});

describe("labels", () => {
  it("reads its own labels back", () => {
    expect(readScan(boxUrl("https://x.test", 12))).toEqual({ kind: "box", id: 12 });
    expect(readScan(shelfUrl("https://x.test", "A1-3"))).toEqual({ kind: "shelf", bin: "A1-3" });
    expect(readScan("https://x.test/parts?bin=A1-3")).toEqual({ kind: "shelf", bin: "A1-3" });
  });
  it("reads typed codes", () => {
    expect(readScan(" bx 12 ")).toEqual({ kind: "box", id: 12 });
    expect(readScan(boxRef(123456))).toEqual({ kind: "box", id: 123456 });
    expect(readScan("a1 - 3")).toEqual({ kind: "shelf", bin: "A1-3" });
    expect(readScan("12345-0678")).toEqual({ kind: "other", text: "12345-0678" });
    expect(readScan("https://example.com/")).toMatchObject({ kind: "other" });
  });
  it("knows a part with two shelves, and A1-1 is not A1-14", () => {
    expect(isOnShelf("A1-3, B2-9", "b2-9")).toBe(true);
    expect(isOnShelf("A1-14", "A1-1")).toBe(false);
    expect(isOnShelf(null, "A1-1")).toBe(false);
  });
});

describe("spoken details", () => {
  const machines = [{ id: 7, name: "A3S Filler" }];
  it("fills in only what was said", () => {
    expect(readHeard("took two for A3S because the seal is leaking", machines, [])).toMatchObject({ qty: 2, machineId: 7, reason: "Wear replacement" });
    expect(readHeard("breakdown on the A3S", machines, [])).toMatchObject({ qty: null, machineId: 7, reason: "Breakdown repair" });
    expect(readHeard("line 2 breakdown", machines, [])).toMatchObject({ qty: null });
    expect(readHeard("just one, planned maintenance", machines, [])).toMatchObject({ qty: 1, reason: "Planned maintenance" });
  });
});

describe("practice", () => {
  it("empties the oldest box first and refuses too many", async () => {
    const s = createSampleTakeStore();
    const part = (await s.part(1))!;
    const [first, second] = oldestFirst((await s.boxes(1))!);
    await s.take({ part, boxId: first.id, qty: 4, machineId: null, stationId: null, reason: "Other", note: "" });
    expect((await s.boxes(1))!.map((b) => [b.id, b.qty_left])).toEqual([[second.id, 4]]);
    await expect(s.take({ part, boxId: second.id, qty: 5, machineId: null, stationId: null, reason: "Other", note: "" })).rejects.toThrow("Only 4");
  });

  it("puts everything back with Undo", async () => {
    const s = createSampleTakeStore();
    const part = (await s.part(1))!;
    const t = { part, boxId: oldestFirst((await s.boxes(1))!)[0].id, qty: 2, machineId: null, stationId: null, reason: "Other", note: "" };
    await s.take(t);
    expect((await s.part(1))!.qty_on_hand).toBe(part.qty_on_hand - 2);
    await s.undo(t);
    expect((await s.part(1))!.qty_on_hand).toBe(part.qty_on_hand);
  });
});
