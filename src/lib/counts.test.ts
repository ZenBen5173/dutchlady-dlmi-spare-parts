import { beforeEach, describe, expect, it } from "vitest";
import { isBig, isDiff, todo, type StockCountLine } from "./counts";
import { createSampleStore, type SamplePerson } from "./countStore.sample";

const line = (system: number, counted: number | null, price: number | null = 1, extra: Partial<StockCountLine> = {}) =>
  ({ system_qty: system, counted_qty: counted, system_unknown: false, recounted_at: null, reason: null, part: { unit_price: price }, ...extra }) as StockCountLine;

describe("big differences", () => {
  it("needs 2 pieces and 5 percent, or RM 500", () => {
    expect(isBig(line(3, 2))).toBe(false); // one cheap piece
    expect(isBig(line(100, 97))).toBe(false); // 3 percent
    expect(isBig(line(100, 95))).toBe(true); // exactly 5 percent
    expect(isBig(line(0, 2))).toBe(true); // nothing on record
    expect(isBig(line(2, 1, 499))).toBe(false);
    expect(isBig(line(2, 1, 500))).toBe(true); // one costly piece
    expect(isBig(line(2, 1, null))).toBe(false);
  });
  it("never compares with an unknown quantity", () => {
    const l = line(0, 50, 100, { system_unknown: true });
    expect([isDiff(l), isBig(l), todo(l)]).toEqual([false, false, null]);
  });
  it("asks for a second count, then a reason, unless the second count settles it", () => {
    expect(todo(line(10, 5))).toBe("recount");
    expect(todo(line(10, 5, 1, { recounted_at: "x" }))).toBe("reason");
    expect(todo(line(10, 5, 1, { recounted_at: "x", reason: "Not known" }))).toBe(null);
    expect(todo(line(10, 10, 1, { recounted_at: "x" }))).toBe(null);
  });
});

describe("a whole store count in practice", () => {
  let who: SamplePerson;
  beforeEach(() => {
    who = "siti";
  });

  it("goes from start to sign-off by a second person", async () => {
    const s = createSampleStore(() => who);
    await s.post(2); // Farid's count, signed by Siti
    const { parts, locked } = await s.pickable();
    expect(locked.size).toBe(0);
    const id = await s.start("Whole store", parts.map((p) => p.id));
    await expect(s.start("Again", [1])).rejects.toThrow("another open count");
    await expect(s.submit(id)).rejects.toThrow("not counted yet");
    s.fillRest(id);
    await expect(s.submit(id)).rejects.toThrow("second count");

    for (const l of (await s.get(id))!.lines.filter((l) => todo(l) === "recount")) {
      await s.recount(l.id, l.counted_qty!);
      await s.setReason(l.id, "Taken without logging");
    }
    await s.submit(id);
    await expect(s.post(id)).rejects.toThrow("someone else");
    await expect(s.setQty((await s.get(id))!.lines[0].id, 1)).rejects.toThrow("waiting for sign-off");

    who = "farid";
    expect(await s.post(id)).toBeGreaterThan(0);
    for (const p of (await s.pickable()).parts) {
      expect(p.qty_unknown).toBe(false);
      expect((p as unknown as { qty_on_hand: number }).qty_on_hand).toBe(s.onShelf(p.id));
    }
  });
});
