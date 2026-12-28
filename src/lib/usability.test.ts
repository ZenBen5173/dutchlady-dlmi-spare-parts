import { expect, it } from "vitest";
import { readHeard } from "./heard";
import { arrivedText } from "./orders";

it("says early when a delivery came before its date, and late when it came after", () => {
  expect(arrivedText("2026-12-09", "2026-12-07T03:00:00Z")).toBe("Arrived 2 days early");
  expect(arrivedText("2026-12-09", "2026-12-10T03:00:00Z")).toBe("Arrived 1 day late");
  expect(arrivedText("2026-12-09", "2026-12-09T03:00:00Z")).toBe("Arrived on time");
});

it("reads the amount in the app's own example, and leaves other numbers alone", () => {
  const qty = (s: string) => readHeard(s, [], []).qty;
  for (const s of ["2 for the filler, seal is leaking", "took 2, seal is leaking", "2 pcs", "2", "two for the filler"]) expect(qty(s), s).toBe(2);
  for (const s of ["line 2 is leaking", "seal 25x42 is leaking", "2 days ago", "25x42 seal", "10 bar pressure", "6204 bearing", "2nd time this week", "0 left", ""]) expect(qty(s), s).toBeNull();
});
