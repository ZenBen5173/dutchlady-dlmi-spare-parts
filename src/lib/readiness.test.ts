import { expect, it } from "vitest";
import { checkServices } from "./readiness";

const need = (id: number, qty: number, qty_on_hand: number, qty_unknown = false) => ({ qty, parts: { id, qty_on_hand, qty_unknown } });

it("gives a shared spare to the earliest service", () => {
  const seen = checkServices([
    { id: 1, planned_on: "2027-02-01", service_plan_parts: [need(7, 1, 1)] },
    { id: 2, planned_on: "2027-01-01", service_plan_parts: [need(7, 1, 1)] },
  ]);
  expect(seen.get(2)).toMatchObject([{ have: 1, short: false }]);
  expect(seen.get(1)).toMatchObject([{ have: 0, short: true }]);
});

it("counts an unknown quantity as short, and an empty list as nothing", () => {
  const seen = checkServices([
    { id: 1, planned_on: "2027-01-01", service_plan_parts: [need(7, 1, 0, true)] },
    { id: 2, planned_on: "2027-01-02", service_plan_parts: [] },
  ]);
  expect(seen.get(1)![0].short).toBe(true);
  expect(seen.get(2)).toEqual([]);
});
