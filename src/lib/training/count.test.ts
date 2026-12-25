import { describe, expect, it } from "vitest";
import { act, allCounted, asking, content, damagedBox, helpWith, makeScenario, need, newRun, nextStep, ready, result, rightReason, strayBox, type Act, type Run, type Scenario } from "./count";
import { bearing } from "./pick";

const gear: Act[] = [{ do: "wear", item: "shoes" }, { do: "wear", item: "vest" }, { do: "wear", item: "gloves" }];
const start: Act[] = [{ do: "readTask" }, ...gear, { do: "enter" }];
type Change = (a: Act, s: Scenario, r: Run) => Act[];
/** Plays a careful person. `change` swaps an action for others, to try one mistake at a time. */
function play(s: Scenario, change: Change = (a) => [a]) {
  let r = newRun(0);
  const seen: string[] = [];
  const go = (a: Act) => {
    for (const x of change(a, s, r)) {
      const id = nextStep(s, r).id;
      if (seen.at(-1) !== id) seen.push(id);
      r = act(s, r, x);
    }
  };
  start.forEach(go);
  for (const l of s.lines) {
    if (asking(s, r)) go({ do: "answer", answer: "wait" });
    go({ do: "scan", bin: l.bin });
    for (const c of s.cases.filter((x) => x.bin === l.bin)) {
      if (c.state === "open") go({ do: "open", box: c.id });
      if (c.state === "damaged") go({ do: "aside", box: c.id });
      if (c.code !== l.code) go({ do: "move", box: c.id });
    }
    if (l.trap === "hidden") go({ do: "pull", bin: l.bin });
    go({ do: "count", bin: l.bin, qty: content(s, r, l.bin) });
    go({ do: "leave" });
  }
  for (const l of s.lines) {
    if (need(s, r, l.bin) === "recount") {
      go({ do: "scan", bin: l.bin });
      go({ do: "recount", bin: l.bin, qty: content(s, r, l.bin) });
    }
    if (need(s, r, l.bin) === "reason") {
      if (l.trap === "taken") go({ do: "slip" });
      go({ do: "reason", bin: l.bin, reason: rightReason(s, r, l.bin) ?? "Not known" });
    }
  }
  go({ do: "send", now: 300_000 });
  return { r, seen };
}
const lost = (s: Scenario, r: Run) => result(s, r).list.filter((m) => !m.ok).map((m) => m.id);

describe("the stock count simulation", () => {
  it("can always be solved for full marks", () => {
    for (let seed = 0; seed < 300; seed++) {
      const s = makeScenario(seed);
      const { r } = play(s);
      expect(r.sent, `seed ${seed}`).toBe(true);
      expect(lost(s, r), `seed ${seed}`).toEqual([]);
      expect(result(s, r)).toMatchObject({ score: 100, passed: true });
    }
  });
  it("gives every bin its own trap and keeps the numbers possible", () => {
    const layouts = new Set<string>();
    for (let seed = 0; seed < 300; seed++) {
      const s = makeScenario(seed);
      layouts.add(s.lines.map((l) => l.bin + l.trap).join());
      expect(new Set(s.lines.map((l) => l.bin)).size).toBe(5);
      expect(new Set(s.lines.map((l) => l.trap)).size).toBe(5);
      expect(new Set(s.cases.map((c) => c.id)).size).toBe(s.cases.length);
      const stray = strayBox(s);
      expect(s.lines.find((l) => l.bin === bearing(stray.code).bin)!.trap).toBe("home");
      const ask = s.lines.find((l) => l.bin === s.ask.bin)!;
      expect(ask.loose).toBeGreaterThanOrEqual(s.ask.qty);
      // the two real differences are always big enough for the app to ask
      const { r } = play(s);
      for (const t of ["taken", "damaged"]) expect(r.counted[s.lines.find((l) => l.trap === t)!.bin]).toMatchObject({ again: true });
    }
    expect(layouts.size).toBeGreaterThan(60);
  });
  it("follows the guide to the end", () => {
    const { seen } = play(makeScenario(0));
    expect(seen).toEqual([
      "task", "ppe", "go:B2-1", "open:B2-1", "count:B2-1", "go:B2-2", "stray:B2-2", "count:B2-2", "go:B2-3", "count:B2-3", "ask", "go:B2-4", "pull:B2-4", "count:B2-4",
      "go:B2-5", "damaged:B2-5", "count:B2-5", "back:B2-1", "again:B2-1", "slip", "reason:B2-1", "back:B2-5", "again:B2-5", "reason:B2-5", "send",
    ]);
  });
  it("takes the mark off for each mistake, and only that one", () => {
    const bad = (want: string[], change: Change) => {
      for (const seed of [0, 3, 8, 21]) {
        const s = makeScenario(seed);
        const { r } = play(s, change);
        expect(r.sent).toBe(true);
        expect(lost(s, r), `seed ${seed}`).toEqual(want);
      }
    };
    bad(["task"], (a) => (a.do === "readTask" ? [] : [a]));
    bad(["ppe"], (a) => (a.do === "readTask" ? [a, { do: "enter" }] : [a]));
    bad(["order"], (a) => (a.do === "count" ? [{ do: "leave" }, a] : [a]));
    bad(["again"], (a) => (a.do === "recount" ? [{ do: "leave" }, a] : [a]));
    bad(["damaged"], (a) => (a.do === "aside" ? [] : [a]));
    bad(["reason"], (a) => (a.do === "reason" ? [{ ...a, reason: "Not known" }] : [a]));
    // reading the label of the opened box gives exactly the system's number, so nothing warns the person
    bad(["taken", "reason"], (a, s) => {
      const l = s.lines.find((x) => x.trap === "taken")!;
      return a.do === "count" && a.bin === l.bin ? [{ ...a, qty: l.system }] : [a];
    });
  });
  it("lets a second count repair a box that was missed", () => {
    const s = makeScenario(0);
    const l = s.lines.find((x) => x.trap === "hidden")!;
    const small = s.cases.find((c) => c.half)!;
    const { r } = play(s, (a) => (a.do === "count" && a.bin === l.bin ? [{ ...a, qty: a.qty - small.inside }] : [a]));
    expect(r.counted[l.bin]).toMatchObject({ first: l.system - small.inside, qty: l.system, again: true });
    expect(result(s, r).score).toBe(100);
  });
  it("needs the wrong box moved, and explains the other bin when it was not", () => {
    const s = makeScenario(0);
    const { r } = play(s, (a) => (a.do === "move" ? [] : [a]));
    expect(lost(s, r)).toEqual(["stray"]);
    expect(r.counted[s.lines.find((l) => l.trap === "home")!.bin].reason).toBe("Found in another bin");
  });
  it("marks stock that left during the count, and the number it spoiled", () => {
    const s = makeScenario(0);
    const { r } = play(s, (a) => (a.do === "answer" ? [{ do: "answer", answer: "take" }] : [a]));
    expect(lost(s, r)).toEqual(["home", "still"]);
  });
  it("fails a number that was made to fit, whatever the score", () => {
    for (const seed of [0, 5, 14]) {
      const s = makeScenario(seed);
      const l = s.lines.find((x) => x.trap === "taken")!;
      const { r } = play(s, (a) => (a.do === "reason" && a.bin === l.bin ? [{ do: "recount", bin: l.bin, qty: l.system }] : [a]));
      expect(r.fitted).toEqual([l.bin]);
      expect(result(s, r).passed).toBe(false);
      expect(result(s, r).failed.map((m) => m.id)).toEqual(["fit"]);
      // putting the true number back makes it honest again
      const back = act(s, { ...r, sent: false }, { do: "recount", bin: l.bin, qty: content(s, r, l.bin) });
      expect(back.fitted).toEqual([]);
    }
  });
  it("does not send before everything is counted, explained and answered", () => {
    const s = makeScenario(0);
    const r = newRun(0);
    expect(ready(s, r)).toBe(false);
    expect(act(s, r, { do: "send", now: 1 }).sent).toBe(false);
    const { r: done } = play(s, (a) => (a.do === "reason" ? [] : [a]));
    expect(allCounted(s, done)).toBe(true);
    expect(done.sent).toBe(false);
  });
  it("helps in the guided run until the number is right", () => {
    const s = makeScenario(0);
    let r = newRun(0);
    for (const l of s.lines) {
      expect(helpWith(s, r, l.bin, 1)).toBeTruthy();
      if (l.trap === "stray") r = act(s, r, { do: "move", box: strayBox(s).id });
      if (l.trap === "damaged") r = act(s, r, { do: "aside", box: damagedBox(s).id });
      expect(helpWith(s, r, l.bin, content(s, r, l.bin))).toBeNull();
    }
  });
});
