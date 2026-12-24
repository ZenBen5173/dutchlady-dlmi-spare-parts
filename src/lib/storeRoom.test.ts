import { describe, expect, it } from "vitest";
import { buildRoom, leftOn, lookOf, readSpot, spotsOf, statusOn } from "./storeRoom";

describe("places on the map", () => {
  it("reads bin codes however they are typed", () => {
    expect(readSpot("c2 - 10")).toEqual({ code: "C2-10", rack: "C", bay: 2, place: 10 });
    expect(readSpot("BOX")).toBeNull();
    expect(readSpot("A0-3")).toBeNull();
  });
  it("finds every place of a part", () => {
    expect(spotsOf("A1-3, B2-9")).toEqual(["A1-3", "B2-9"]);
    expect(spotsOf("BOX, A1-3, a1-3")).toEqual(["A1-3"]);
    expect(spotsOf(null)).toEqual([]);
  });
});

describe("the room", () => {
  it("has a place for every usual code, each somewhere else", () => {
    const { spots } = buildRoom();
    expect(spots).toHaveLength(6 * 3 * 15);
    expect(new Set(spots.map((s) => s.code)).size).toBe(270);
    expect(new Set(spots.map((s) => `${s.x},${s.y},${s.z}`)).size).toBe(270);
  });
  it("grows for a code outside it", () => {
    const room = buildRoom(["G4-17"]);
    expect(room.racks).toHaveLength(7);
    expect(room.spots.some((s) => s.code === "G4-17")).toBe(true);
  });
  it("counts five across from the top left", () => {
    const at = (code: string) => buildRoom().spots.find((s) => s.code === code)!;
    expect(at("A1-6").x).toBe(at("A1-1").x);
    expect(at("A1-6").y).toBeLessThan(at("A1-1").y);
    expect(at("A1-2").x).toBeGreaterThan(at("A1-1").x);
  });
});

describe("days ahead", () => {
  const p = { qty_on_hand: 10, qty_unknown: false, threshold: 2, stock_status: "ok" as const };
  const pace = { daily_rate: 0.5, days_of_cover: 20 };
  it("goes from in stock to high risk to out", () => {
    expect([0, 10, 16, 20].map((d) => statusOn(p, pace, d))).toEqual(["ok", "ok", "risk", "out"]);
    expect(leftOn(p, pace, 15)).toBe(3);
  });
  it("leaves parts alone that are not used or not counted", () => {
    expect(statusOn(p, undefined, 60)).toBe("ok");
    expect(statusOn({ ...p, qty_unknown: true, stock_status: "unknown" }, pace, 60)).toBe("unknown");
  });
});

describe("a bin's colour", () => {
  it("follows its worst part, and says how many are high risk", () => {
    expect(lookOf([])).toBeNull();
    expect(lookOf(["ok", "out", "risk", "ok"])).toEqual({ status: "out", share: 0.5 });
    expect(lookOf(["ok", "risk", "unknown", "ok"])).toEqual({ status: "risk", share: 0.25 });
    expect(lookOf(["ok", "unknown"])).toEqual({ status: "ok", share: 0 });
    expect(lookOf(["unknown"])).toEqual({ status: "unknown", share: 0 });
  });
});
