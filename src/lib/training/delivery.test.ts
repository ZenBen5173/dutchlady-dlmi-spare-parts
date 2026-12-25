import { describe, expect, it } from "vitest";
import { act, isBad, labelsOf, lookalikes, makeScenario, newRun, nextStep, objection, remarksOf, result, truth, type Act, type Run, type Scenario } from "./delivery";
import { bearing } from "./pick";
import { PASS } from "./sim";

const run = (s: Scenario, acts: Act[], from: Run = newRun(0)) => acts.reduce((r, a) => act(s, r, a), from);
const ours = (s: Scenario) => s.cartons.filter((c) => c.line !== null);
function perfect(s: Scenario): Act[] {
  const list: Act[] = [
    { do: "wear", item: "shoes" }, { do: "wear", item: "vest" }, { do: "wear", item: "gloves" }, { do: "readNote" }, { do: "order", id: s.order.id },
    ...s.cartons.flatMap((c) => [0, 1, 2, 3].map((side): Act => ({ do: "look", carton: c.id, side }))),
    ...remarksOf(s).map((id): Act => ({ do: "remark", id })), { do: "sign", now: 60_000 },
  ];
  for (const c of ours(s)) {
    const { missing, wrong, damaged } = truth(s, c.line!);
    list.push({ do: "take", carton: c.id }, { do: "place" }, { do: "cut" });
    list.push(...c.packets.filter((p) => isBad(s, c, p)).map((p): Act => ({ do: "hold", packet: p.id })));
    list.push({ do: "count", line: c.line!, count: { missing, wrong, damaged } }, { do: "pack" });
  }
  s.order.lines.forEach((l, line) => !ours(s).some((c) => c.line === line) && list.push({ do: "count", line, count: { missing: l.qty, wrong: 0, damaged: 0 } }));
  list.push({ do: "receive" });
  if (ours(s).some((c) => c.packets.some((p) => isBad(s, c, p)))) list.push({ do: "liftTray" }, { do: "cage" });
  list.push({ do: "print" }, { do: "takeLabels" }, ...ours(s).map((c): Act => ({ do: "stick", carton: c.id, line: c.line! })), { do: "carry" });
  list.push(...ours(s).map((c): Act => ({ do: "shelve", carton: c.id, bin: bearing(s.order.lines[c.line!].code).bin, behind: true })), { do: "finish", now: 300_000 });
  return list;
}

describe("the delivery simulation", () => {
  const seeds = Array.from({ length: 300 }, (_, i) => i);
  it("can always be solved with full marks, and the guide never objects to it", () => {
    for (const seed of seeds) {
      const s = makeScenario(seed);
      let r = newRun(0);
      for (const a of perfect(s)) {
        expect(objection(s, r, a), `${seed} ${a.do}`).toBeNull();
        r = act(s, r, a);
      }
      const m = result(s, r);
      expect(m.list.reduce((n, x) => n + x.points, 0)).toBe(100);
      expect(m, String(seed)).toMatchObject({ score: 100, passed: true });
    }
  });
  it("guides every seed to the end, one step at a time", () => {
    const word: Record<string, string> = { wear: "ppe", readNote: "note", look: "outside", remark: "remarks", hold: "check", liftTray: "tray", takeLabels: "labels" };
    for (const seed of seeds) {
      const s = makeScenario(seed);
      let r = newRun(0);
      for (const a of perfect(s)) {
        expect(nextStep(s, r).id, `${seed} ${a.do}`).toBe(word[a.do] ?? a.do);
        r = act(s, r, a);
      }
    }
  });
  it("draws deliveries that differ, and that make sense", () => {
    const seen = { extra: 0, missing: 0, crushed: 0, wrong: 0, short: 0, crushedButGood: 0, calm: 0 };
    for (const seed of seeds) {
      const s = makeScenario(seed);
      const t = s.order.lines.map((_, i) => truth(s, i));
      const boxes = ours(s);
      if (remarksOf(s).includes("extra")) seen.extra++;
      if (remarksOf(s).includes("missing")) seen.missing++;
      if (!remarksOf(s).length) seen.calm++;
      const c = boxes.find((x) => x.crushed);
      if (c) seen.crushed++;
      if (c && !c.packets.some((p) => p.damaged)) seen.crushedButGood++;
      if (t.some((x) => x.wrong)) seen.wrong++;
      if (boxes.some((x) => truth(s, x.line!).missing)) seen.short++;
      for (const x of boxes) expect(truth(s, x.line!).good).toBeGreaterThanOrEqual(2);
      // a wrong code is close to the right one, and never another line of this order
      for (const x of boxes) for (const p of x.packets) if (p.code !== s.order.lines[x.line!].code) {
        expect(lookalikes(s.order.lines[x.line!].code)).toContain(p.code);
        expect(s.order.lines.map((l) => l.code)).not.toContain(p.code);
      }
      expect(new Set(s.orders.map((o) => o.id)).size).toBe(3);
      expect(new Set([...s.stock.map((b) => b.id), ...s.ids]).size).toBe(s.stock.length + 3);
      expect(s.stock.every((b) => b.received < s.today)).toBe(true);
      expect(s.cartons.length).toBeGreaterThanOrEqual(2);
    }
    for (const [k, n] of Object.entries(seen)) expect(n, k).toBeGreaterThan(8);
    expect(seen.wrong).toBeLessThan(seeds.length);
    expect(makeScenario(5)).toEqual(makeScenario(5));
  });

  const s = makeScenario(0);
  const strange = s.cartons.find((c) => c.line === null)!;
  const mark = (acts: Act[], id: string) => result(s, run(s, acts)).list.find((m) => m.id === id)!;
  const drop = (test: (a: Act) => boolean) => perfect(s).filter((a) => !test(a));
  const swap = (change: (a: Act) => Act) => perfect(s).map(change);
  it("has one of everything in the guided run", () => {
    expect(s.cartons).toHaveLength(4);
    expect(s.order.lines.map((_, i) => truth(s, i))).toEqual([
      { good: 5, missing: 0, wrong: 1, damaged: 0 }, { good: 4, missing: 1, wrong: 0, damaged: 0 }, { good: 4, missing: 0, wrong: 0, damaged: 2 },
    ]);
    expect(remarksOf(s)).toEqual(["damaged:c3", "extra"]);
  });
  it("takes a mark off for each mistake", () => {
    const lost: [string, Act[]][] = [
      ["ppe", [{ do: "look", carton: "c1", side: 0 }, ...perfect(s)]],
      ["order", [{ do: "order", id: s.orders.find((o) => o.id !== s.order.id)!.id }, ...perfect(s)]],
      ["outside", drop((a) => a.do === "look" && a.carton === "c2" && a.side === 2)],
      ["remarks", drop((a) => a.do === "remark" && a.id === "extra")],
      ["ours", drop((a) => a.do === "remark" && a.id === "extra").flatMap((a): Act[] => (a.do === "receive" ? [{ do: "take", carton: strange.id }, { do: "place" }, { do: "cut" }, { do: "sendBack" }, a] : [a]))],
      ["hold", drop((a) => a.do === "cage")],
      ["count", swap((a) => (a.do === "count" ? { ...a, count: { missing: 0, wrong: 0, damaged: 0 } } : a))],
      ["label", swap((a) => (a.do === "stick" ? { ...a, line: (a.line + 1) % 3 } : a))],
      ["bin", swap((a) => (a.do === "shelve" ? { ...a, bin: "B2-9" } : a))],
      ["behind", swap((a) => (a.do === "shelve" ? { ...a, behind: false } : a))],
    ];
    for (const [id, acts] of lost) {
      const m = mark(acts, id);
      expect(m.ok, id).toBe(false);
      expect(m.points, id).toBeGreaterThan(0);
      expect(result(s, run(s, acts)).score, id).toBeLessThan(100);
    }
  });
  it("fails the run for a clean signature, bad parts in stock, the wrong order and boxes left behind", () => {
    const fails = (acts: Act[], id: string) => {
      const m = result(s, run(s, acts));
      expect(m.failed.map((x) => x.id), id).toContain(id);
      expect(m.passed).toBe(false);
    };
    fails(drop((a) => a.do === "remark" && a.id === "damaged:c3"), "remarks");
    fails(drop((a) => a.do === "hold"), "hold");
    fails(swap((a) => (a.do === "order" ? { ...a, id: s.orders.find((o) => o.id !== s.order.id)!.id } : a)), "count");
    fails(drop((a) => a.do === "shelve"), "done");
    // one critical mistake is enough, even with a good score
    expect(result(s, run(s, drop((a) => a.do === "remark" && a.id === "damaged:c3"))).score).toBeGreaterThanOrEqual(PASS);
  });
  it("lets the worst run reach its end", () => {
    const r = run(s, [{ do: "order", id: s.order.id }, { do: "receive" }, { do: "finish", now: 9 }]);
    expect(r.endedAt).toBe(9);
    expect(result(s, r).passed).toBe(false);
    expect(labelsOf(s, r).map((l) => l.pcs)).toEqual([6, 5, 6]);
  });
  it("objects in the guided run before a mistake counts", () => {
    const ready = run(s, [{ do: "wear", item: "shoes" }, { do: "wear", item: "vest" }, { do: "wear", item: "gloves" }]);
    expect(objection(s, newRun(0), { do: "look", carton: "c1", side: 0 })).toBeTruthy();
    expect(objection(s, ready, { do: "sign", now: 1 })).toBeTruthy();
    expect(objection(s, ready, { do: "remark", id: "missing" })).toBeTruthy();
    expect(objection(s, ready, { do: "take", carton: strange.id })).toBeTruthy();
    expect(objection(s, ready, { do: "shelve", carton: "c1", bin: "B2-2", behind: false })).toBeTruthy();
  });
});
