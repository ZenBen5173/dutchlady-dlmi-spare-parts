// Draws procedures as formal A4 SOPs. pdf-lib is large, so import this file only when someone asks for a PDF.
import { degrees, PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import { complete, rolesOf, type Procedure } from "./sop";

const [W, H] = [595.28, 841.89];
const M = 48;
const IN = W - M * 2;
const TOP = H - 138;
const BOTTOM = 66;
const ink = rgb(0.1, 0.12, 0.16);
const grey = rgb(0.4, 0.44, 0.5);
const rule = rgb(0.72, 0.75, 0.8);
const soft = rgb(0.945, 0.955, 0.97);
const blue = rgb(0.16, 0.29, 0.62);
const amber = rgb(0.68, 0.36, 0);
const green = rgb(0.05, 0.42, 0.25);

const day = (d: string | Date | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "");

/** The letters the PDF's own fonts have. Anything else would stop the whole file, so it becomes a "?". */
export function plain(font: PDFFont, s: string) {
  const known = new Set(font.getCharacterSet());
  return Array.from(s.replace(/[→➔]/g, ">").replace(/\s+/g, " ")).map((c) => (known.has(c.codePointAt(0)!) ? c : "?")).join("");
}
/** Breaks a text into lines that fit. A word too long for a line is cut. */
export function wrap(font: PDFFont, text: string, size: number, wide: number) {
  const lines: string[] = [];
  let line = "";
  const fits = (s: string) => font.widthOfTextAtSize(s, size) <= wide;
  for (let word of plain(font, text).trim().split(" ")) {
    if (fits(line ? `${line} ${word}` : word)) {
      line = line ? `${line} ${word}` : word;
      continue;
    }
    if (line) lines.push(line);
    while (!fits(word) && word.length > 1) {
      let n = word.length - 1;
      while (n > 1 && !fits(word.slice(0, n))) n--;
      lines.push(word.slice(0, n));
      word = word.slice(n);
    }
    line = word;
  }
  return line ? [...lines, line] : lines;
}

/** One PDF with one procedure after another, each with its own page numbers. */
export async function sopPdf(rows: Procedure[], now = new Date()): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const [body, bold] = [await pdf.embedFont(StandardFonts.Helvetica), await pdf.embedFont(StandardFonts.HelveticaBold)];
  pdf.setTitle(rows.length === 1 ? `${rows[0].doc_no} ${rows[0].title}` : "Spare parts procedures");
  pdf.setSubject("Standard operating procedure");
  pdf.setCreator("DLMI Spare Parts");

  for (const p of rows.map(complete)) {
    const approved = p.status === "approved";
    const pages: PDFPage[] = [];
    let page!: PDFPage;
    let y = 0;
    const put = (s: string, x: number, at: number, size = 10, font = body, color = ink) => page.drawText(plain(font, s), { x, y: at, size, font, color });
    const line = (x1: number, y1: number, x2: number, y2: number, thickness = 0.7) => page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness, color: rule });

    const newPage = () => {
      page = pdf.addPage([W, H]);
      pages.push(page);
      if (!approved) page.drawText("DRAFT", { x: 128, y: 250, size: 130, font: bold, color: rgb(0.93, 0.94, 0.955), rotate: degrees(45) });
      // the head: whose, what, and which version
      const [hy, hh] = [H - 119, 79];
      page.drawRectangle({ x: M, y: hy, width: IN, height: hh, borderColor: rule, borderWidth: 0.9 });
      page.drawRectangle({ x: M, y: hy, width: 5, height: hh, color: blue });
      const right = W - M - 158;
      line(right, hy, right, hy + hh);
      put("DLMI SPARE PARTS STORE", M + 18, hy + hh - 19, 8, bold, blue);
      put("Standard operating procedure", M + 18, hy + hh - 32, 9, body, grey);
      wrap(bold, p.title, 15, right - M - 34).slice(0, 2).forEach((l, i, all) => put(l, M + 18, hy + (all.length > 1 ? 27 : 17) - i * 17, 15, bold));
      const facts: [string, string][] = [["Document", p.doc_no], ["Version", p.version], ["Status", approved ? "Approved" : "Draft"]];
      facts.forEach(([k, v], i) => {
        const at = hy + hh - 15 - i * 19;
        if (i) line(right, at + 11.5, W - M, at + 11.5);
        put(k, right + 10, at, 8.5, body, grey);
        put(v, right + 66, at, 9, bold, k === "Status" ? (approved ? green : amber) : ink);
      });
      line(right, hy + hh - 15 - 3 * 19 + 11.5, W - M, hy + hh - 15 - 3 * 19 + 11.5);
      put("Page", right + 10, hy + 7, 8.5, body, grey);
      y = TOP;
    };
    /** Starts a new page when this much does not fit any more. */
    const need = (h: number) => {
      if (y - h < BOTTOM) newPage();
    };
    let n = 0;
    const head = (title: string, room = 40) => {
      need(room + 26);
      y -= 14;
      put(`${++n}.`, M, y, 11.5, bold, blue);
      put(title, M + 22, y, 11.5, bold);
      y -= 18;
    };
    const text = (s: string) => {
      for (const l of wrap(body, s, 10, IN - 22)) {
        need(14);
        put(l, M + 22, y);
        y -= 14;
      }
      y -= 4;
    };
    /** A row of a table: the left cell in bold, the right one wrapped. */
    const row = (a: string, b: string, first: number) => {
      const x = M + 22;
      const left = wrap(bold, a, 10, first - 16);
      const lines = wrap(body, b, 10, IN - 22 - first - 18);
      const h = Math.max(left.length, lines.length, 1) * 13.5 + 11;
      need(h);
      page.drawRectangle({ x, y: y - h, width: first, height: h, color: soft });
      line(x, y, W - M, y);
      left.forEach((l, i) => put(l, x + 8, y - 15 - i * 13.5, 10, bold));
      lines.forEach((l, i) => put(l, x + first + 10, y - 15 - i * 13.5));
      for (const at of [x, x + first, W - M]) line(at, y, at, y - h);
      y -= h;
      line(x, y, W - M, y);
    };

    newPage();
    if (p.purpose) {
      head("Purpose");
      text(p.purpose);
    }
    if (p.scope) {
      head("Scope");
      text(p.scope);
    }
    const roles = rolesOf(p);
    if (roles.length) {
      head("Responsibilities");
      roles.forEach((r) => row(r.who, r.does, 108));
      y -= 14;
    }
    head("Procedure");
    p.steps.forEach((s, i) => row(String(i + 1), s, 30));
    y -= 14;
    if (p.records) {
      head("Records");
      text(p.records);
    }
    head("Approval", 96);
    const x = M + 22;
    const cols = [0, 92, 250, 372];
    const cells = [
      ["", "Name", "Signature", "Date"],
      ["Prepared by", "", "", ""],
      ["Approved by", approved ? (p.approved_by ?? "") : "", "", approved ? day(p.approved_on) : ""],
    ];
    cells.forEach((c, i) => {
      const h = i ? 28 : 18;
      if (!i) {
        page.drawRectangle({ x, y: y - h, width: W - M - x, height: h, color: soft });
        line(x, y, W - M, y);
      }
      c.forEach((s, k) => {
        const wide = (cols[k + 1] ?? W - M - x) - cols[k] - 14;
        put(wrap(k && i ? body : bold, s, 9.5, wide)[0] ?? "", x + cols[k] + 8, y - (i ? 18 : 12.5), 9.5, k && i ? body : bold, i ? ink : grey);
      });
      for (const at of [...cols.map((v) => x + v), W - M]) line(at, y, at, y - h);
      y -= h;
      line(x, y, W - M, y);
    });

    pages.forEach((pg, i) => {
      page = pg;
      put(`${i + 1} of ${pages.length}`, W - M - 158 + 66, H - 119 + 7, 9, bold);
      line(M, 48, W - M, 48);
      put(approved ? "A printed copy may be out of date. The app has the current version." : "Draft for review. Not approved for use.", M, 35, 8, approved ? body : bold, approved ? grey : amber);
      const made = `Printed ${day(now)}`;
      put(made, W - M - body.widthOfTextAtSize(made, 8), 35, 8, body, grey);
    });
  }
  return pdf.save();
}
