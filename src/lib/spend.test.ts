import { describe, expect, it } from "vitest";
import { abc, cheaperSwaps, sameSpec, unitsUsed, type PricedPart } from "./spend";

let id = 0;
const part = (o: Partial<PricedPart>): PricedPart => ({
  id: ++id, code: `P${id}`, description: "Part", category: null, standard: null, size: null, qty_on_hand: 0, qty_unknown: false,
  is_food_contact: false, sourcing: "oem_only", supplier_id: null, unit_price: null, price_estimated: false, ...o,
});

describe("unitsUsed", () => {
  it("takes off what was returned", () => {
    const u = unitsUsed([{ part_id: 1, qty: -5, type: "take" }, { part_id: 1, qty: 2, type: "return" }, { part_id: 2, qty: -1, type: "take" }, { part_id: 2, qty: 1, type: "return" }]);
    expect([...u]).toEqual([[1, 3]]);
  });
});

describe("abc", () => {
  it("splits by share of the money", () => {
    const ps = [10, 80, 6, 4].map((p) => part({ unit_price: p }));
    expect(abc([...ps, part({ unit_price: null })], () => 1).map((r) => [r.value, r.cls])).toEqual([[80, "A"], [10, "B"], [6, "B"], [4, "C"]]);
  });
  it("puts a lone part in A and nothing when no money moved", () => {
    expect(abc([part({ unit_price: 5 })], () => 1)[0].cls).toBe("A");
    expect(abc([part({ unit_price: 5 })], () => 0)).toEqual([]);
  });
});

describe("sameSpec", () => {
  it.each([
    ["Retaining ring - 17.0x1.00mm DIN472", "Retaining ring, 17x1mm DIN472"],
    ["Rod end, KI 8.0mm M8x1.25 - Pos. 680", "Rod end, KI 8.0mm M8x1.25"],
    ["Forming Ring Flange bushing, 8.00x12.00x10.00mm", "Flange bushing, 8.00x12.00x10.00mm"],
    ["O-ring, 5.10x1.60mm NBR-70A", "O-ring, 5.1x1.6mm Buna-70A"],
  ])("matches %s and %s", (a, b) => expect(sameSpec(a, b)).toBe(true));
  it.each([
    ["Rotating seal, 25.00/42.0mm TURCON T78", "Rotating seal, 25.00/42.0mm NBR"],
    ["O-ring, 84.50x3.00mm FKM-75A", "O-ring, 84.50x3.00mm NBR-70A"],
    ["O-ring, 10x2mm NBR", "O-ring, 10x2mm"],
    ['Valve, ARC30 R ½"', 'Valve, GD-30S R ½"'],
    ['Valve, 121 ¼" ISO228', 'Foot valve, Type 12565 w.filter ¼"'],
    ["Rod end, EI 10.0mm M10x1.25", "Clevis rod ends, SG M10x1.25"],
    ["Bracket", null],
  ])("keeps %s and %s apart", (a, b) => expect(sameSpec(a, b)).toBe(false));
});

describe("cheaperSwaps", () => {
  it("finds the cheaper part of the same spec, exact prices first", () => {
    const a = part({ category: "Bearing", size: "25x52", unit_price: 100, sourcing: "equivalent_ok" });
    const guess = part({ category: "Bearing", size: "25X52", unit_price: 20, price_estimated: true });
    const real = part({ category: "Bearing", size: "25x52", unit_price: 60 });
    const [s] = cheaperSwaps([a, guess, real, part({ category: "Seal", size: "25x52", unit_price: 1 })], new Map([[a.id, 3]]));
    expect(s).toMatchObject({ part: a, cheaper: real, perUnit: 40, perYear: 120, exact: true, allowed: true, match: "Same type and size" });
  });
  it("does not compare two typical prices", () => {
    const a = part({ category: "Seal", size: "30x52", unit_price: 300, price_estimated: true });
    expect(cheaperSwaps([a, part({ category: "Seal", size: "30x52", unit_price: 25, price_estimated: true })], new Map())).toEqual([]);
  });
  it("does not swap between standards, and needs approval for food parts", () => {
    const a = part({ category: "Bolt", standard: "DIN912", size: "M8", unit_price: 5, sourcing: "generic_ok", is_food_contact: true });
    expect(cheaperSwaps([a, part({ category: "Bolt", standard: "DIN933", size: "M8", unit_price: 1 })], new Map())).toEqual([]);
    expect(cheaperSwaps([a, part({ standard: "din912", size: "M8", unit_price: 1 })], new Map())[0]).toMatchObject({ allowed: false, match: "Same standard and size" });
  });
});
