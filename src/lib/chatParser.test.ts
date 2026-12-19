import { describe, expect, it } from "vitest";
import { parseChat } from "./chatParser";

const machines = [
  { id: 4, name: "A3S Filler" },
  { id: 1, name: "SA30" },
  { id: 7, name: "TS 30" },
];
const stations = [
  { id: 10, name: "Jaw system", machine_id: 4 },
  { id: 11, name: "Infeed", machine_id: 1 },
];

describe("parseChat", () => {
  it("reads quantity, part words, machine and reason", () => {
    const d = parseChat("took 2 bearing 6204 for A3S Filler breakdown", machines, stations);
    expect(d).toMatchObject({ type: "take", qty: 2, machineId: 4, reason: "Breakdown repair" });
    expect(d.query).toBe("bearing 6204");
  });

  it("does not mistake part numbers for quantities", () => {
    const d = parseChat("used 6204 bearing", machines);
    expect(d.qty).toBe(1);
    expect(d.query).toBe("6204 bearing");
  });

  it("understands units like pcs and x", () => {
    expect(parseChat("o-ring 3 pcs").qty).toBe(3);
    expect(parseChat("2x seal kit").qty).toBe(2);
    expect(parseChat("seal kit x4").qty).toBe(4);
  });

  it("detects returns and drops the reason", () => {
    const d = parseChat("returned 1 unused sensor to store");
    expect(d.type).toBe("return");
    expect(d.reason).toBeNull();
    expect(d.query).toContain("sensor");
  });

  it("matches a short machine name and a station", () => {
    const d = parseChat("ambil 2 biji o-ring a3s jaw system rosak", machines, stations);
    expect(d).toMatchObject({ qty: 2, machineId: 4, stationId: 10, reason: "Breakdown repair" });
    expect(d.query).toBe("o-ring");
  });

  it("keeps full part codes intact", () => {
    const d = parseChat("took 1 x 90480-0157 on SA30 planned maintenance", machines);
    expect(d).toMatchObject({ qty: 1, machineId: 1, reason: "Planned maintenance" });
    expect(d.query).toBe("90480-0157");
  });

  it("spots early failures", () => {
    expect(parseChat("belt failed early again, took one").reason).toBe("Failed early");
    expect(parseChat("belt failed early again, took one").qty).toBe(1);
  });

  it("defaults sensibly", () => {
    expect(parseChat("filter element")).toEqual({ type: "take", qty: 1, query: "filter element", machineId: null, stationId: null, reason: null });
  });
});

import { parseChatMulti, parseFollowUp } from "./chatParser";

describe("parseChatMulti", () => {
  it("splits several parts and shares the machine and reason", () => {
    const d = parseChatMulti("took 2 bearing 6204 and 1 o-ring for A3S breakdown", machines, stations);
    expect(d).toHaveLength(2);
    expect(d[0]).toMatchObject({ type: "take", qty: 2, query: "bearing 6204", machineId: 4, reason: "Breakdown repair" });
    expect(d[1]).toMatchObject({ type: "take", qty: 1, query: "o-ring", machineId: 4, reason: "Breakdown repair" });
  });

  it("keeps names with 'and' in them as one part", () => {
    const d = parseChatMulti("took 2 nut and bolt set for SA30", machines);
    expect(d).toHaveLength(1);
    expect(d[0].query).toBe("nut bolt set");
  });

  it("mixes takes and returns", () => {
    const d = parseChatMulti("took 2 seals, returned 1 proximity sensor", machines);
    expect(d.map((x) => [x.type, x.qty, x.query])).toEqual([
      ["take", 2, "seals"],
      ["return", 1, "proximity sensor"],
    ]);
  });

  it("does not split off a trailing quantity", () => {
    const d = parseChatMulti("o-ring 85, 3 pcs");
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ qty: 3, query: "o-ring 85" });
  });
});

describe("parseFollowUp", () => {
  it("reads short replies", () => {
    expect(parseFollowUp("yes")).toEqual({ kind: "confirm" });
    expect(parseFollowUp("ok both")).toEqual({ kind: "confirm" });
    expect(parseFollowUp("cancel")).toEqual({ kind: "cancel" });
    expect(parseFollowUp("no, make it 3")).toEqual({ kind: "qty", qty: 3 });
    expect(parseFollowUp("actually two")).toEqual({ kind: "qty", qty: 2 });
    expect(parseFollowUp("it was a return")).toEqual({ kind: "type", type: "return" });
  });

  it("leaves new logs alone", () => {
    expect(parseFollowUp("took 2 bearing 6204")).toBeNull();
    expect(parseFollowUp("o-ring")).toBeNull();
  });
});
