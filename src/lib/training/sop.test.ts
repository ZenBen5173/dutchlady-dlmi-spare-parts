import { PDFDocument, StandardFonts } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { TOPICS } from "./course";
import { complete, rolesOf, SAMPLES, sopsOf, topicFor } from "./sop";
import { plain, sopPdf, wrap } from "./sopPdf";

describe("procedures", () => {
  it("belong to topics and documents that exist", () => {
    const docs = SAMPLES.map((p) => p.doc_no);
    for (const t of TOPICS) for (const d of sopsOf(t.id)) expect(docs).toContain(d);
    for (const d of docs) expect(TOPICS.map((t) => t.id)).toContain(topicFor(d));
  });
  it("get our draft wording only while they are a draft", () => {
    expect(complete(SAMPLES[0]).scope).toBeTruthy();
    expect(complete({ ...SAMPLES[0], status: "approved" }).scope).toBeNull();
    expect(complete({ ...SAMPLES[0], scope: "" }).scope).toBe("");
  });
  it("read roles line by line", () => {
    expect(rolesOf({ ...SAMPLES[0], roles: "Buyer: orders: fast\n\nAdmin" })).toEqual([{ who: "Buyer", does: "orders: fast" }, { who: "Admin", does: "" }]);
  });
});

describe("the PDF", () => {
  it("has a page or more for every procedure", async () => {
    const pdf = await PDFDocument.load(await sopPdf(SAMPLES));
    expect(pdf.getPageCount()).toBe(5);
  });
  it("goes on over pages, with letters the font doesn't have and words that are too long", async () => {
    const p = { ...SAMPLES[0], status: "approved", approved_by: "陈 Aminah", approved_on: "2026-12-26", title: "x".repeat(300), steps: Array.from({ length: 60 }, (_, i) => `${"long word ".repeat(30)}${"y".repeat(200)} ${i} → ✓`) };
    const pdf = await PDFDocument.load(await sopPdf([p]));
    expect(pdf.getPageCount()).toBeGreaterThan(5);
  });
  it("wraps inside the width", async () => {
    const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
    for (const l of wrap(font, `Count the parts and ${"z".repeat(90)} check for damage`, 10, 120)) expect(font.widthOfTextAtSize(l, 10)).toBeLessThanOrEqual(120);
    expect(plain(font, "é 中")).toBe("é ?");
  });
});
