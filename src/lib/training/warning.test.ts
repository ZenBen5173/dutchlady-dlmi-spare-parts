import { describe, expect, it } from "vitest";
import {
  act, badBoxes, CAUSES, chart, enough, goodStock, isReal, makeScenario, mineIn, newRun, nextStep, result, rightAction, sayText, TODAY, type Act, type Cause, type Run, type Scenario, type Source,
} from "./warning";
import { machineWarnings, WATCH, warningText, type WatchMove } from "../machineWatch";

const go = (s: Scenario, acts: Act[], from: Run = newRun(0)) => acts.reduce((r, a) => act(s, r, a), from);
/** Does what the guide says until the end, and hands back everything that was done. */
function guide(s: Scenario) {
  let r = newRun(0);
  const acts: Act[] = [];
  const seen: string[] = [];
  for (let i = 0; i < 60 && !r.closed; i++) {
    const step = nextStep(s, r);
    if (seen.at(-1) !== step.id) seen.push(step.id);
    const a: Act =
      step.id.startsWith("mark-") ? { do: "mark", what: step.id.slice(5) as Source }
      : step.id === "ppe" ? { do: "wear", item: step.at as "shoes" }
      : step.id === "old" ? { do: "look", old: s.old[r.seen.length].id }
      : step.id === "cards" ? { do: "page", page: r.pages.length }
      : step.id === "count" ? { do: "count", n: s.real }
      : step.id === "cause" ? { do: "cause", cause: s.cause }
      : step.id === "action" ? { do: "action", action: rightAction[s.cause] }
      : step.id === "say" ? { do: "say", say: "facts" }
      : step.id === "tag" ? { do: "tag", box: badBoxes(s).find((b) => !r.carry.includes(b.id))!.id }
      : step.id === "stock" ? { do: "order", order: goodStock(s) < s.low }
      : step.id === "close" ? { do: "close", now: 300_000 }
      : ({ do: step.id } as Act);
    acts.push(a);
    r = act(s, r, a);
  }
  return { r, acts, seen };
}
const seeds = Array.from({ length: 300 }, (_, i) => i);
const of = (c: Cause) => seeds.map(makeScenario).find((s) => s.cause === c)!;
const every = Object.keys(CAUSES) as Cause[];

describe("the machine warning simulation", () => {
  it("can always be solved by following the guide, for 100 points", () => {
    for (const seed of seeds) {
      const s = makeScenario(seed);
      expect(result(s, guide(s).r), `run ${seed}`).toMatchObject({ score: 100, passed: true });
    }
  });
  it("draws every cause, and both kinds of warning", () => {
    const all = seeds.map(makeScenario);
    expect(new Set(all.map((s) => s.cause)).size).toBe(6);
    expect(new Set(all.map((s) => s.warning.kind)).size).toBe(2);
    expect(new Set(all.map((s) => s.machine)).size).toBe(3);
  });
  it("shows a warning the app itself would give", () => {
    expect(warningText(makeScenario(0).warning)).toBe("5 used in 30 days, normally 1");
    for (const s of seeds.map(makeScenario)) {
      expect(s.warning.used).toBe(s.takes.reduce((n, t) => n + t.qty, 0));
      const c = chart(s.warning);
      if (s.warning.kind === "often") {
        expect(s.warning.used).toBeGreaterThanOrEqual(WATCH.minUsed);
        expect(Math.round(s.warning.normal)).toBe(1);
        expect(c.bars[11]).toBe(s.warning.used);
      } else {
        expect(s.warning.lasted!).toBeLessThan(WATCH.earlyShare * s.warning.usual!);
        expect(c.bars.at(-1)).toBe(s.warning.lasted);
        expect(s.old.at(-1)!.lasted).toBe(s.warning.lasted);
      }
    }
  });
  it("would give no warning if the record were right, when the record is the cause", () => {
    for (const s of seeds.map(makeScenario).filter((x) => x.cause === "record")) {
      const past = s.warning.uses.slice(0, -s.takes.length);
      const moves = [...past, ...s.changes].map((u, i): WatchMove => ({ id: i, part_id: 1, machine_id: 1, type: "take", qty: -u.qty, created_at: u.at }));
      expect(machineWarnings(moves, [], TODAY)).toEqual([]);
    }
  });
  it("keeps the evidence honest", () => {
    for (const s of seeds.map(makeScenario)) {
      expect(s.old).toHaveLength(s.changes.reduce((n, c) => n + c.qty, 0));
      expect(s.old.length).toBeLessThanOrEqual(6);
      const hurt = s.old.filter((o) => o.look !== "even");
      const from = new Set(hurt.map((o) => o.batch.no));
      expect(hurt.length > 0).toBe(isReal(s.cause));
      expect(new Set(hurt.map((o) => o.look)).size).toBeLessThanOrEqual(1);
      if (s.cause === "batch") expect([...from]).toEqual([s.bad!.no]);
      // the same damage from different batches can't be the supplier's fault
      else if (hurt.length > 1) expect(from.size).toBeGreaterThan(1);
      expect(s.real - s.app > 0).toBe(s.cause === "record");
      expect(new Set(s.boxes.map((b) => b.id)).size).toBe(s.boxes.length);
      expect(mineIn(s).every((b) => b.pcs > 0)).toBe(true);
      expect(new Set(mineIn(s).map((b) => b.batch.no)).size).toBe(s.bad ? 2 : 3);
      expect(goodStock(s)).not.toBe(s.low);
      // batches arrived before they were used
      for (const o of s.old) expect(o.batch.received < o.at).toBe(true);
    }
  });
  it("leads the first run past the hold shelf and the order", () => {
    expect(guide(makeScenario(0)).seen).toEqual(["read", "ppe", "old", "closer", "mark-old", "keep", "cards", "boxes", "mark-boxes", "count", "cause", "action", "say", "tag", "hold", "stock", "close"]);
  });
  it("takes marks off for each mistake", () => {
    for (const c of every) {
      const s = of(c);
      const { acts } = guide(s);
      const lost = (list: Act[]) => result(s, go(s, list)).list.filter((m) => !m.ok).map((m) => m.id);
      const without = (what: Act["do"]) => acts.filter((a) => a.do !== what);
      const swap = (what: Act["do"], x: Act) => acts.map((a) => (a.do === what ? x : a));
      expect(lost([{ do: "enter" }, ...acts])).toEqual(["ppe"]);
      expect(lost([{ do: "look", old: "1" }, ...acts])).toEqual(["ppe"]);
      expect(lost(without("closer"))).toEqual(["old"]);
      expect(lost(acts.filter((a) => a.do !== "look" || Number(a.old) < enough(s)))).toEqual(["old"]);
      expect(lost(acts.filter((a) => a.do !== "page" || a.page))).toEqual(["cards"]);
      expect(lost(without("boxes"))).toEqual(["boxes"]);
      expect(lost(swap("count", { do: "count", n: s.real + 1 }))).toContain("count");
      expect(lost([{ do: "cause", cause: every.find((x) => x !== c)! }, ...acts])).toEqual(["cause"]);
      expect(lost(without("mark"))).toEqual(["evidence"]);
      expect(lost([...(["old", "cards", "boxes", "record"] as const).filter((x) => !acts.some((a) => a.do === "mark" && a.what === x)).map((what): Act => ({ do: "mark", what })), ...acts])).toEqual(["evidence"]);
      expect(lost(swap("say", { do: "say", say: "vague" }))).toEqual(["say"]);
      expect(lost(without("keep"))).toEqual(["keep"]);
      expect(lost(swap("order", { do: "order", order: goodStock(s) >= s.low }))).toEqual(["stock"]);
      const good = mineIn(s).find((b) => b.batch.no !== s.bad?.no)!.id;
      expect(lost([{ do: "tag", box: good }, { do: "hold" }, ...acts])).toEqual(expect.arrayContaining(["hold"]));
    }
    const s = of("batch");
    expect(result(s, go(s, guide(s).acts.filter((a) => a.do !== "hold"))).list.filter((m) => !m.ok).map((m) => m.id)).toEqual(["hold"]);
  });
  it("fails the run when a real problem is ignored or the evidence is thrown away", () => {
    for (const c of every) {
      const s = of(c);
      const { acts } = guide(s);
      const ignore = result(s, go(s, acts.map((a) => (a.do === "action" ? { do: "action", action: "nothing" } : a))));
      expect(ignore.failed.map((m) => m.id)).toEqual(isReal(c) ? ["action"] : []);
      const closed = result(s, go(s, [{ do: "close", now: 1 }]));
      expect(closed.failed.length > 0).toBe(isReal(c));
      const waste = result(s, go(s, acts.map((a) => (a.do === "keep" ? { do: "waste" } : a))));
      expect(waste.failed.map((m) => m.id)).toEqual(["keep"]);
      expect(waste.passed).toBe(false);
    }
  });
  it("has three different messages for every action", () => {
    for (const s of seeds.slice(0, 60).map(makeScenario))
      for (const a of ["maintenance", "supplier", "record", "nothing"] as const) expect(new Set(s.says.map((x) => sayText(s, a, x))).size).toBe(3);
  });
});
