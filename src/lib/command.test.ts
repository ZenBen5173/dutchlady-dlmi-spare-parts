import { describe, expect, it } from "vitest";
import { parseCommand, partsHref } from "./command";
import { callName, dayPart, pickGreeting } from "./greeting";

const machines = [
  { id: 1, name: "A3S Filler" },
  { id: 2, name: "SA30" },
];
const p = (t: string) => parseCommand(t, machines);

describe("parseCommand", () => {
  it("hands takes and returns to Quick log with the words as typed", () => {
    for (const t of ["took 2 bearing 6204 for A3S breakdown", "I used 1 seal kit", "Returned 1 unused proximity sensor", "2 o-ring took for SA30", "ambil 2 seal"])
      expect(p(t)).toEqual({ kind: "log", text: t });
  });
  it("starts an order", () => {
    expect(p("order 5 bearing 6204")).toEqual({ kind: "order", lines: [{ query: "bearing 6204", qty: 5 }] });
    expect(p("please restock bearing 6204")).toEqual({ kind: "order", lines: [{ query: "bearing 6204", qty: null }] });
    expect(p("order 2 seals and 1 bearing")).toEqual({ kind: "order", lines: [{ query: "seals", qty: 2 }, { query: "bearing", qty: 1 }] });
  });
  it("opens pages", () => {
    const go = (t: string) => {
      const c = p(t);
      return c?.kind === "go" ? c.href : c;
    };
    expect(go("open suppliers")).toBe("/admin/suppliers");
    expect(go("go to the parts page")).toBe("/parts");
    expect(go("orders")).toBe("/purchasing/orders");
    expect(go("show me late deliveries")).toBe("/purchasing/orders?show=late");
    expect(go("what should I order?")).toBe("/planning");
    expect(go("who took the bearing")).toBe("/history");
    expect(go("show my unfinished logs")).toBe("/history?tab=mine");
    expect(go("what will run out next")).toBe("/reports#run-out");
    expect(go("show savings")).toBe("/reports?tab=savings");
    expect(go("show the most used parts")).toBe("/reports");
    expect(go("take me to history")).toBe("/history");
    expect(go("take a stock count")).toBe("/count");
    expect(go("take stock")).toBe("/take");
    expect(go("open the store room")).toBe("/store");
    expect(go("supplier scorecard")).toBe("/admin/suppliers?tab=scorecard");
    expect(go("What did we use this week?")).toBe("/history");
    expect(go("print labels")).toBe("/labels");
  });
  it("filters the parts list", () => {
    expect(p("which parts are out of stock?")).toMatchObject({ kind: "list", href: "/parts?status=out" });
    expect(p("how many parts are out of stock")).toMatchObject({ kind: "list", href: "/parts?status=out" });
    expect(p("what is running low for A3S")).toMatchObject({ kind: "list", href: "/parts?status=risk&machine=1" });
    expect(p("low stock seals")).toMatchObject({ kind: "list", href: "/parts?status=risk&q=seals" });
    expect(p("show parts for SA30")).toMatchObject({ kind: "list", href: "/parts?machine=2", label: "Parts for SA30" });
  });
  it("looks parts up", () => {
    expect(p("how many bearing 6204 left?")).toEqual({ kind: "find", query: "bearing 6204" });
    expect(p("is bearing 6204 out of stock")).toEqual({ kind: "find", query: "bearing 6204" });
    expect(p("where is the proximity sensor")).toEqual({ kind: "find", query: "proximity sensor" });
    expect(p("o-ring 85mm")).toEqual({ kind: "find", query: "o-ring 85mm" });
    expect(p("  ")).toBeNull();
  });
  it("builds parts links", () => expect(partsHref({})).toBe("/parts"));
});

describe("greeting", () => {
  it("uses the nickname, then the first name", () => {
    expect(callName({ full_name: "Ben Teo", username: "ben", nickname: "Benny" })).toBe("Benny");
    expect(callName({ full_name: "Ben Teo", username: "ben", nickname: " " })).toBe("Ben");
    expect(callName({ full_name: "", username: "tech1" })).toBe("tech1");
  });
  it("follows the clock", () => {
    expect([4, 5, 11, 12, 17, 18, 21, 22].map(dayPart)).toEqual(["night", "morning", "morning", "afternoon", "afternoon", "evening", "evening", "night"]);
    expect(pickGreeting(9, "Siti", () => 0)).toBe("Good morning, Siti");
    expect(pickGreeting(9, "Siti", () => 0.99)).toBe("Good to see you, Siti");
  });
});
