import { probAtLeast } from "./stockModel";

/**
 * What it costs when a machine stops because a part it can't run without is not on the shelf, and whether paying for a
 * faster delivery is worth it. The chance comes from the stock-out model; what an hour is worth has to come from
 * Dutch Lady, so until someone fills it in every figure rests on the assumed numbers below.
 */

/** Assumed, not measured. Everyone who can open Planning can change them there. */
export const ASSUMED = { rm_per_hour: 2000, hours_per_day: 16, express_days: 3, express_fee: 500 };
export type CostKey = keyof typeof ASSUMED;

/** The database keeps these as key and value; a machine's own cost per hour is under `rm_per_hour:<machine id>`. */
export type CostRow = { key: string; value: number };
export interface Costs {
  hours_per_day: number;
  express_days: number;
  express_fee: number;
  rmPerHour: (machine: number | null) => number;
  /** True while this machine still uses the assumed cost per hour. */
  isAssumed: (machine: number | null) => boolean;
}
export const machineKey = (machine: number) => `rm_per_hour:${machine}`;

export function costsFrom(rows: CostRow[]): Costs {
  const set = new Map(rows.map((r) => [r.key, Number(r.value)]));
  const own = (machine: number | null) => (machine == null ? undefined : set.get(machineKey(machine)));
  return {
    hours_per_day: set.get("hours_per_day") ?? ASSUMED.hours_per_day,
    express_days: set.get("express_days") ?? ASSUMED.express_days,
    express_fee: set.get("express_fee") ?? ASSUMED.express_fee,
    rmPerHour: (m) => own(m) ?? ASSUMED.rm_per_hour,
    isAssumed: (m) => own(m) === undefined,
  };
}

/** How often a part is needed, as the stock-out model learned it (posterior in stockModel.ts). */
export interface Need {
  alpha: number;
  beta: number;
  size: number;
}

/**
 * The machine stops when one more is needed than there are on the shelf. Nobody then waits weeks for a normal delivery:
 * they pay for express, so it stands still for the express days, or until the delivery if that comes sooner.
 * `days` is the stopped days to expect, already weighed by the chance.
 */
export function expectedStop(need: Need, qty: number, deliveryDays: number, expressDays: number) {
  const uses = Math.floor(Math.max(0, qty) / need.size) + 1;
  const by = (day: number) => (day > 0 ? probAtLeast(need.alpha, need.beta, day, uses) : 0);
  let days = 0;
  // Still stopped on day d means it was needed before d but no longer ago than an express delivery takes. Added up over
  // all days, what is left is the last few days before the delivery.
  for (let d = Math.max(0, deliveryDays - expressDays); d < deliveryDays; d++) days += by(d + 0.5);
  return { chance: by(deliveryDays), days };
}

export interface Choice {
  days: number;
  /** How likely the machine stops before the delivery. */
  chance: number;
  /** Paid for sure. */
  fee: number;
  /** What one stop would cost: the lost hours, and an express delivery to end it. */
  ifStopped: number;
  /** The fee plus the loss to expect, weighed by the chance. Choices are compared on this. */
  expected: number;
}
export interface StopRisk {
  wait: Choice;
  /** Null when the normal delivery is just as fast. */
  express: Choice | null;
  best: "wait" | "express";
}

export function stopRisk(need: Need, qty: number, normalDays: number, machine: number | null, costs: Costs): StopRisk {
  const perDay = costs.hours_per_day * costs.rmPerHour(machine);
  const choice = (days: number, fee: number): Choice => {
    const stop = expectedStop(need, qty, days, costs.express_days);
    // a second express delivery only helps when it beats the one that is coming
    const rescue = days > costs.express_days ? costs.express_fee : 0;
    return { days, chance: stop.chance, fee, ifStopped: Math.min(days, costs.express_days) * perDay + rescue, expected: fee + stop.days * perDay + stop.chance * rescue };
  };
  const wait = choice(normalDays, 0);
  const express = costs.express_days < normalDays ? choice(costs.express_days, costs.express_fee) : null;
  return { wait, express, best: express && express.expected < wait.expected ? "express" : "wait" };
}

/** Below this the part is very likely to arrive in time. */
export const WORTH_SHOWING = 0.1;
/** A small chance on a costly machine still counts when express saves this many times its fee. */
const CLEAR_GAIN = 10;

export const worthShowing = ({ wait, express }: StopRisk) => wait.chance >= WORTH_SHOWING || (!!express && wait.expected - express.expected >= CLEAR_GAIN * Math.max(1, express.fee));

/** Two figures at most: these are estimates, and RM 95,712 would look measured. */
export function roughly(n: number) {
  if (n < 100) return Math.round(n / 10) * 10;
  const unit = 10 ** (Math.floor(Math.log10(n)) - 1);
  return Math.round(n / unit) * unit;
}
