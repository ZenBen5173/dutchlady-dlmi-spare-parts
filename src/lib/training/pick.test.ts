import { describe, expect, it } from "vitest";
import { act, BEARINGS, bearing, bestBox, findParts, makeScenario, newRun, nextStep, PASS, result, type Act, type Run, type Scenario } from "./pick";
import { drawQuiz, QUIZ_LENGTH, TOPICS } from "./course";
import { seeded } from "./pick";

const run = (s: Scenario, acts: Act[], from: Run = newRun(0)) => acts.reduce((r, a) => act(s, r, a), from);
const gear: Act[] = [{ do: "wear", item: "shoes" }, { do: "wear", item: "vest" }, { do: "wear", item: "gloves" }];
const perfect = (s: Scenario): Act[] => [
  { do: "readJob" }, ...gear, { do: "enter" }, { do: "measure", dim: "bore" }, { do: "measure", dim: "outer" },
  { do: "choose", code: s.code }, { do: "scanShelf", bin: bearing(s.code).bin },
  { do: "aside", box: s.boxes.find((b) => b.code === s.code && b.damaged)!.id },
  { do: "take", box: bestBox(s, s.code).id, qty: s.need },
  { do: "log", qty: s.need, machine: s.machine, reason: "Breakdown repair" }, { do: "hand", now: 240_000 },
];

describe("the right part simulation", () => {
  it("can always be solved, and the damaged box is always the oldest", () => {
    for (let seed = 0; seed < 300; seed++) {
      const s = makeScenario(seed);
      const mine = s.boxes.filter((b) => b.code === s.code).sort((a, b) => a.received.localeCompare(b.received));
      expect(mine[0].damaged).toBe(true);
      expect(bestBox(s, s.code).pcs).toBeGreaterThanOrEqual(s.need);
      expect(new Set(s.boxes.map((b) => b.id)).size).toBe(s.boxes.length);
      expect(result(s, run(s, perfect(s)))).toMatchObject({ score: 100, passed: true });
    }
  });
  it("follows the guide to the end", () => {
    const s = makeScenario(0);
    let r = newRun(0);
    const seen: string[] = [];
    for (const a of perfect(s)) {
      const id = nextStep(s, r).id;
      if (seen.at(-1) !== id) seen.push(id);
      r = act(s, r, a);
    }
    expect(seen).toEqual(["job", "ppe", "size", "part", "shelf", "damaged", "take", "log", "hand"]);
  });
  it("fails a wrong or unrecorded part whatever the score", () => {
    const s = makeScenario(0);
    const noLog = result(s, run(s, perfect(s).filter((a) => a.do !== "log")));
    expect(noLog.score).toBeGreaterThanOrEqual(PASS);
    expect(noLog.passed).toBe(false);
    const other = s.boxes.find((b) => b.code === "6204-ZZ")!;
    const wrong = result(s, run(s, perfect(s).map((a) => (a.do === "take" ? { ...a, box: other.id } : a))));
    expect(wrong.failed.map((m) => m.id)).toContain("handed");
  });
  it("takes marks off for going in without safety gear, a guess and a wrong scan", () => {
    const s = makeScenario(0);
    const bad = (id: string, acts: Act[]) => expect(result(s, run(s, acts)).list.find((m) => m.id === id)!.ok, id).toBe(false);
    bad("ppe", [{ do: "enter" }, ...perfect(s)]);
    bad("size", perfect(s).filter((a) => !(a.do === "measure" && a.dim === "outer")));
    bad("part", [{ do: "choose", code: "6004-2RS" }, ...perfect(s)]);
    bad("shelf", perfect(s).flatMap((a) => (a.do === "scanShelf" ? [{ do: "scanShelf", bin: "B2-9" } as Act, a] : [a])));
    bad("damaged", perfect(s).filter((a) => a.do !== "aside"));
  });
  it("finds parts by code, size or machine, and never gives the answer from the machine alone", () => {
    const codes = (q: string) => findParts(q).list.map((b) => b.code);
    expect(codes("20 47")).toEqual(["6204-2RS", "6204-ZZ"]);
    expect(codes("20x47x14 mm")).toEqual(["6204-2RS", "6204-ZZ"]);
    expect(codes("6204-zz")).toEqual(["6204-ZZ"]);
    expect(codes("bearing")).toHaveLength(BEARINGS.length);
    expect(codes("wr-2804")).toEqual([]);
    for (const q of ["a3s", "A3S Filler", "filler bearing", "straw", "packer"]) {
      expect(findParts(q).machine, q).not.toBeNull();
      for (let seed = 0; seed < 20; seed++) expect(codes(q)).toContain(makeScenario(seed).code);
      expect(codes(q).length, q).toBe(8);
    }
    expect(codes("a3s 20 47")).toEqual(["6204-2RS", "6204-ZZ"]);
  });
  it("gives every bearing its own shelf and size", () => {
    expect(new Set(BEARINGS.map((b) => b.bin)).size).toBe(BEARINGS.length);
    // the last two digits times five are the hole
    for (const b of BEARINGS) expect(Number(b.code.slice(2, 4)) * 5).toBe(b.bore);
  });
});

describe("the quiz", () => {
  it("mixes the answers and still knows the right one", () => {
    for (const t of TOPICS.filter((x) => !x.soon))
      for (let n = 0; n < 50; n++) {
        const paper = drawQuiz(t, seeded(n));
        expect(paper).toHaveLength(QUIZ_LENGTH);
        for (const q of paper) {
          expect(q.options[q.right]).toBe(t.questions.find((x) => x.id === q.id)!.options[0]);
          expect(new Set(q.options).size).toBe(4);
          expect(t.lessons.some((l) => l.id === q.lesson)).toBe(true);
        }
      }
  });
});
