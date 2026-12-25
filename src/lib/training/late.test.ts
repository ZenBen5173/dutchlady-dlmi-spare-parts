import { describe, expect, it } from "vitest";
import { act, bestPlan, due, inSystem, lasts, makeScenario, marks, mine, newRun, nextStep, NOTHING, result, safe, sensible, simulate, spent, usable, type Act, type Kind, type Run, type Scenario } from "./late";
import { PASS } from "./sim";

const run = (s: Scenario, acts: Act[], from: Run = newRun(0)) => acts.reduce((r, a) => act(s, r, a), from);
const seeds = Array.from({ length: 120 }, (_, i) => i);
const all = seeds.map(makeScenario);
const perfect = (s: Scenario): Act[] => {
  const p = bestPlan(s);
  return [
    { do: "answer" }, { do: "readMail" }, { do: "sawPart" },
    { do: "wear", item: "shoes" }, { do: "wear", item: "vest" }, { do: "wear", item: "gloves" }, { do: "enter" },
    ...mine(s).map((b): Act => ({ do: "open", box: b.id })), { do: "count", pcs: usable(s) },
    { do: "pin", what: "runsOut", day: lasts(s).day }, { do: "pin", what: "arrives", day: s.arrives },
    { do: "tell", who: "maintenance" }, ...(p.moved ? [{ do: "askMove" } as Act, { do: "move", yes: true } as Act] : []),
    ...(p.express || p.second ? [{ do: "plan", change: { express: p.express, second: p.second } } as Act] : safe(s, NOTHING) ? [{ do: "wait" } as Act] : []),
    { do: "tell", who: "production" }, { do: "record", how: "kept" }, { do: "followUp", day: 1 }, { do: "start", now: 300_000 },
  ];
};
const find = (kind: Kind) => all.find((s) => s.kind === kind)!;
const lost = (s: Scenario, acts: Act[]) => result(s, run(s, acts)).list.filter((m) => !m.ok).map((m) => m.id);

describe("the late supplier simulation", () => {
  it("can always be solved with full marks", () => {
    for (const seed of seeds) {
      const s = all[seed];
      expect(result(s, run(s, perfect(s))), `${seed} ${s.kind}`).toMatchObject({ score: 100, passed: true });
      expect(marks(s, newRun(0)).reduce((n, m) => n + m.points, 0)).toBe(100);
    }
  });
  it("the simple sum gives the day the machine really stops", () => {
    for (const seed of seeds) {
      const s = all[seed];
      const { stop } = simulate(s, NOTHING);
      if (s.kind === "wait") expect(stop).toBeNull();
      else {
        expect(stop!.day).toBe(lasts(s).day);
        // whoever trusts the system would see no gap
        expect(lasts(s, inSystem(s)).day).toBeGreaterThanOrEqual(s.arrives);
      }
      expect(usable(s)).toBeLessThan(inSystem(s));
    }
  });
  it("draws every kind, and each one has its own best answer", () => {
    const kinds = all.map((s) => s.kind);
    for (const k of ["cover", "move", "wait", "express", "mix"]) expect(kinds.filter((x) => x === k).length, k).toBeGreaterThan(5);
    expect(bestPlan(find("move"))).toMatchObject({ moved: true, second: 0, express: false });
    expect(bestPlan(find("wait"))).toEqual(NOTHING);
    expect(bestPlan(find("express"))).toMatchObject({ express: true });
    const mix = bestPlan(find("mix"));
    expect(mix.moved && mix.second > 0).toBe(true);
    for (const seed of seeds) {
      const s = all[seed];
      // express always covers, and is only a waste when something free was enough
      expect(safe(s, { ...NOTHING, express: true })).toBe(true);
      expect(sensible(s, { ...NOTHING, express: true }), s.kind).toBe(!["wait", "move"].includes(s.kind));
      if (s.kind === "wait") continue;
      for (const p of [{ cheap: 5 }, { borrow: true }, { zz: 5 }]) expect(safe(s, { ...NOTHING, ...p }), `${seed} ${JSON.stringify(p)}`).toBe(false);
    }
  });
  it("follows the guide to the end for every kind", () => {
    for (const seed of seeds.slice(0, 60)) {
      const s = all[seed];
      let r = newRun(0);
      const seen: string[] = [];
      for (const a of perfect(s)) {
        const id = nextStep(s, r).id;
        if (seen.at(-1) !== id) seen.push(id);
        r = act(s, r, a);
      }
      const want = ["phone", "mail", "part", "ppe", "count", "save", "runout", "arrives", "maintenance", s.overhaul.movable && s.kind !== "wait" && "move", s.kind !== "move" && "cover", "production", "record", "follow", "go"].filter(Boolean);
      expect(seen, s.kind).toEqual(want);
    }
  });
  it("stops the machine when nothing is done, whatever else was right", () => {
    const s = makeScenario(0);
    const r = result(s, run(s, perfect(s).filter((a) => a.do !== "plan")));
    expect(r.failed.map((m) => m.id)).toEqual(["running"]);
    expect(r.passed).toBe(false);
    // three days of 16 hours at RM 2,000, and an express delivery to end it
    expect(simulate(s, NOTHING).stop).toMatchObject({ days: 3, hours: 48, lost: 96_000, cost: 96_500 });
  });
  it("fails the look-alike part even when the machine keeps running", () => {
    const s = makeScenario(0);
    const p = perfect(s).map((a): Act => (a.do === "plan" ? { do: "plan", change: { second: bestPlan(s).second, zz: 2 } } : a));
    const r = result(s, run(s, p));
    expect(r.failed.map((m) => m.id)).toEqual(["part"]);
    expect(simulate(s, { ...NOTHING, zz: 3 }).stop).toMatchObject({ why: "seal", day: lasts(s).day + 1 });
  });
  it("takes the right mark off for each mistake", () => {
    const s = makeScenario(0);
    const acts = perfect(s);
    const without = (f: (a: Act) => boolean) => acts.filter((a) => !f(a));
    const swap = (d: Act["do"], to: Act) => acts.map((a) => (a.do === d ? to : a));
    expect(lost(s, [{ do: "enter" }, ...acts])).toEqual(["ppe"]);
    expect(lost(s, without((a) => a.do === "readMail"))).toEqual(["mail"]);
    expect(lost(s, swap("count", { do: "count", pcs: inSystem(s) }))).toEqual(["count"]);
    expect(lost(s, without((a) => a.do === "open" && a.box === mine(s)[0].id))).toEqual(["count"]);
    expect(lost(s, without((a) => a.do === "pin" && a.what === "runsOut"))).toEqual(["runout"]);
    expect(lost(s, without((a) => a.do === "pin" && a.what === "arrives"))).toEqual(["arrives"]);
    expect(lost(s, without((a) => a.do === "tell" && a.who === "production"))).toEqual(["tell"]);
    expect(lost(s, swap("record", { do: "record", how: "changed" }))).toEqual(["record"]);
    expect(lost(s, swap("followUp", { do: "followUp", day: due(s, bestPlan(s)) }))).toEqual(["follow"]);
    expect(lost(s, swap("plan", { do: "plan", change: { second: 10 } }))).toEqual(["cost"]);
  });
  it("calls express a waste when the stock lasts", () => {
    const s = find("wait");
    const r = result(s, run(s, perfect(s).map((a): Act => (a.do === "wait" ? { do: "plan", change: { express: true } } : a))));
    expect(r.list.filter((m) => !m.ok).map((m) => m.id)).toEqual(["cost"]);
    expect(r.passed).toBe(true);
    expect(spent(s, { ...NOTHING, express: true })).toBe(500);
  });
  it("a run with only guesses does not pass", () => {
    const s = makeScenario(0);
    expect(result(s, run(s, [{ do: "answer" }, { do: "plan", change: { cheap: 4 } }, { do: "start", now: 1 }])).score).toBeLessThan(PASS);
  });
});
