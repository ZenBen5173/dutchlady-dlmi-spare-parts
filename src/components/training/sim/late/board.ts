import { CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3, type Object3D } from "three";
import { Batch, box, canvas, texture, turned, type Bag, type Ink } from "../kit";
import { sign } from "../models";
import type { Paint } from "../paint";
import { PEN } from "../props";
import { text } from "./live";
import { CELLS, dateOf, type Scenario } from "@/lib/training/late";

export type PinId = "runsOut" | "arrives";
const [SW, SH] = [1.16, 0.76];
const WEEK = 0.05;
const TOP = 0.115;
const CW = (SW - WEEK) / 7;
const CH = (SH - TOP) / 4;
const SHEET_Y = 0.055;
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The middle of a day on the board. `cell` 0 is the first Monday. */
export const cellAt = (cell: number, z = 0) => new Vector3(-SW / 2 + WEEK + ((cell % 7) + 0.5) * CW, SHEET_Y + SH / 2 - TOP - (Math.floor(cell / 7) + 0.5) * CH, z);

/** The wall planner: a white board in an aluminium frame, a printed four-week sheet, magnets, tape and pens. */
export function boardModel(bag: Bag, paint: Paint, s: Scenario) {
  const board = new Group();
  const alu = paint.steel;
  const [BW, BH] = [1.24, 0.93];
  const b = new Batch(bag);
  b.add(paint.white, box(BW - 0.02, BH - 0.02, 0.012, 0.001), [0, 0, 0.007]);
  for (const k of [-1, 1]) {
    b.add(alu, box(BW, 0.022, 0.02, 0.004), [0, (k * (BH - 0.022)) / 2, 0.01]).add(alu, box(0.022, BH, 0.02, 0.004), [(k * (BW - 0.022)) / 2, 0, 0.01]);
    for (const j of [-1, 1]) b.add(paint.dark, box(0.036, 0.036, 0.024, 0.006), [(k * (BW - 0.03)) / 2, (j * (BH - 0.03)) / 2, 0.0115]).add(paint.steel, new CylinderGeometry(0.0045, 0.0045, 0.002, 14), [(k * (BW - 0.03)) / 2, (j * (BH - 0.03)) / 2, 0.0242], [Math.PI / 2, 0, 0]);
  }
  // the pen tray with pens and a wiper
  b.add(alu, box(0.5, 0.004, 0.06, 0.0015), [0.32, -BH / 2 - 0.002, 0.045]).add(alu, box(0.5, 0.016, 0.004, 0.0015), [0.32, -BH / 2 + 0.006, 0.074]);
  ([[paint.red, 0.14], [paint.blue, 0.29], [paint.black, 0.43]] as const).forEach(([m, x], i) => {
    const y = -BH / 2 + 0.0085;
    b.add(paint.pale, new CylinderGeometry(0.008, 0.008, 0.085, 20), [x, y, 0.05 + i * 0.003], [0, 0.04 * i, Math.PI / 2]).add(m, new CylinderGeometry(0.0088, 0.0088, 0.042, 20), [x + 0.06, y, 0.05 + i * 0.003], [0, 0.04 * i, Math.PI / 2]);
  });
  b.add(paint.dark, box(0.1, 0.028, 0.04, 0.006), [0.53, -BH / 2 + 0.017, 0.044]).add(paint.pale, box(0.1, 0.008, 0.04, 0.002), [0.53, -BH / 2 + 0.004, 0.044]);
  b.into(board);

  const place = (day: number) => s.today + day;
  const notes: Record<number, string[]> = { [place(s.promised)]: ["Bearings", s.order], 9: ["Fire drill", "10 am"], 17: ["Forklift", "check"], 25: ["Store", "count"], 4: ["Clean", "racks"] };
  // a magnet will hang here, so nothing is written under it
  delete notes[place(s.arrives)];
  const cell = (g: Ink, i: number, w: number, h: number, x: number, y: number) => {
    const d = dateOf(s, i - s.today);
    const rest = i % 7 > 4;
    g.fillStyle = rest ? "#e9ecf0" : "#fdfdfc";
    g.fillRect(x, y, w, h);
    g.strokeStyle = "#a9b1ba";
    g.lineWidth = 2;
    g.strokeRect(x, y, w, h);
    text(g, String(d.getDate()), x + w * 0.06, y + h * 0.27, h * 0.25, { bold: 800, color: rest ? "#5a6068" : "#14181c" });
    if (d.getDate() === 1 || i === 0) text(g, MONTHS[d.getMonth()].slice(0, 3), x + w * 0.94, y + h * 0.24, h * 0.15, { bold: 700, align: "right", color: "#5a6068" });
    (notes[i] ?? []).forEach((t, k) => text(g, t, x + w * 0.07, y + h * (0.5 + k * 0.19), h * 0.155, { font: PEN, color: "#1c2f7a", max: w * 0.88 }));
  };
  const sheet = sign(bag, SW, SH, (g, W, H) => {
    const k = W / SW;
    g.fillStyle = "#fdfdfc";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#123a6b";
    g.fillRect(0, 0, W, 0.074 * k);
    const [a, z] = [dateOf(s, -s.today), dateOf(s, CELLS - 1 - s.today)];
    text(g, "MAINTENANCE PLAN", 0.024 * k, 0.05 * k, 0.038 * k, { bold: 800, color: "#fff" });
    text(g, `${MONTHS[a.getMonth()]}${z.getMonth() !== a.getMonth() ? ` / ${MONTHS[z.getMonth()]}` : ""} ${z.getFullYear()}`, W - 0.024 * k, 0.05 * k, 0.034 * k, { bold: 600, color: "#fff", align: "right" });
    g.fillStyle = "#dfe5ec";
    g.fillRect(0, 0.074 * k, W, (TOP - 0.074) * k);
    DAYS.forEach((d, i) => text(g, d, (WEEK + (i + 0.5) * CW) * k, 0.103 * k, 0.022 * k, { bold: 700, align: "center" }));
    for (let i = 0; i < CELLS; i++) cell(g, i, CW * k, CH * k, (WEEK + (i % 7) * CW) * k, (TOP + Math.floor(i / 7) * CH) * k);
    for (let w = 0; w < 4; w++) {
      g.fillStyle = "#dfe5ec";
      g.fillRect(0, (TOP + w * CH) * k, WEEK * k - 1, CH * k - 1);
      g.save();
      g.translate(WEEK * 0.64 * k, (TOP + (w + 0.5) * CH) * k);
      g.rotate(-Math.PI / 2);
      text(g, `Week ${Math.ceil((dateOf(s, w * 7 - s.today).getTime() - new Date(a.getFullYear(), 0, 1).getTime()) / 604_800_000 + 0.6)}`, 0, 0, 0.02 * k, { bold: 700, align: "center", color: "#3b4148" });
      g.restore();
    }
  }, 1500, { roughness: 0.32 });
  sheet.position.set(0, SHEET_Y, 0.0135);
  board.add(sheet);

  // ---- cards held by magnets
  const card = (w: number, h: number, back: string, draw: (g: Ink, W: number, H: number) => void) => {
    const g = new Group();
    const paper = sign(bag, w, h, (c, W, H) => {
      c.fillStyle = back;
      c.fillRect(0, 0, W, H);
      draw(c, W, H);
    }, 3200, { roughness: 0.6 });
    paper.castShadow = true;
    paper.position.z = 0.0012;
    g.add(paper);
    return g;
  };
  const knob = (mat: MeshStandardMaterial, r = 0.0105) => {
    const m = new Mesh(bag.keep(turned([[0, 0], [r, 0], [r, 0.004], [r * 0.86, 0.0055], [r * 0.8, 0.009], [r * 0.62, 0.0104], [0, 0.0106]], 24)), mat);
    m.rotation.x = Math.PI / 2;
    m.position.z = 0.0014;
    m.castShadow = true;
    return m;
  };
  const gloss = (color: string) => bag.keep(new MeshStandardMaterial({ color, roughness: 0.28 }));
  const [red, blue, black] = [gloss("#c4161d"), gloss("#2454b8"), gloss("#1b1e22")];

  const overhaul = card(CW * 0.94, CH * 0.62, "#ffd84a", (g, W, H) => {
    text(g, "A3S OVERHAUL", W * 0.05, H * 0.4, H * 0.19, { bold: 800, max: W * 0.9 });
    text(g, "Bearings needed:", W * 0.05, H * 0.64, H * 0.145, { bold: 600, max: W * 0.9 });
    text(g, `${s.overhaul.needs} x ${s.code}`, W * 0.05, H * 0.89, H * 0.21, { bold: 800, max: W * 0.9 });
  });
  const ok = knob(black, 0.0075);
  ok.position.set(CW * 0.36, CH * 0.235, 0.0014);
  overhaul.add(ok);
  const onDay = (day: number) => cellAt(place(day), 0.0145).add(new Vector3(0, -CH * 0.17, 0));
  overhaul.position.copy(onDay(s.overhaul.day));
  board.add(overhaul);

  const label = (line1: string, line2: string, color: string, mat: MeshStandardMaterial) => {
    const c = card(CW * 0.92, 0.056, color, (g, W, H) => {
      text(g, line1, W * 0.6, H * 0.43, H * 0.33, { bold: 800, align: "center", color: "#fff", max: W * 0.74 });
      text(g, line2, W * 0.6, H * 0.82, H * 0.33, { bold: 800, align: "center", color: "#fff", max: W * 0.74 });
    });
    const k = knob(mat, 0.0125);
    k.position.set(-CW * 0.335, 0, 0.0014);
    c.add(k);
    return c;
  };
  const pins: Record<PinId, Group> = { runsOut: label("STOCK", "RUNS OUT", "#a30f16", red), arrives: label("DELIVERY", "ARRIVES", "#1d4aa8", blue) };
  // at rest: on the white strip under the sheet
  const park: Record<PinId, Vector3> = { runsOut: new Vector3(-0.46, -BH / 2 + 0.057, 0.0145), arrives: new Vector3(-0.29, -BH / 2 + 0.057, 0.0145) };
  for (const id of ["runsOut", "arrives"] as const) {
    pins[id].position.copy(park[id]);
    board.add(pins[id]);
  }
  /** Where a magnet goes on a day. Both fit in one cell. */
  const pinAt = (id: PinId, c: number) => cellAt(c, id === "runsOut" ? 0.0185 : 0.0205).add(new Vector3(0, id === "runsOut" ? -CH * 0.29 : CH * 0.03, 0));

  // ---- tape over the days without stock, or with stock to spare
  const strip = (color: string, words: string) => {
    const mat = bag.keep(new MeshStandardMaterial({ roughness: 0.7, map: texture(bag, canvas(512, 116, (g) => {
      g.fillStyle = color;
      g.fillRect(0, 0, 512, 116);
      g.fillStyle = "rgba(255,255,255,0.14)";
      g.fillRect(0, 0, 512, 9);
      text(g, words, 256, 78, 62, { bold: 800, align: "center", color: "#fff", max: 480 });
    })) }));
    const geo = bag.keep(new PlaneGeometry(CW, 0.036));
    return Array.from({ length: CELLS }, () => {
      const m = new Mesh(geo, mat);
      m.visible = false;
      board.add(m);
      return m;
    });
  };
  const tapes = { gap: strip("#c4161d", "NO STOCK"), spare: strip("#1f7a3d", "STILL IN STOCK") };
  const tapeAt = (c: number) => cellAt(c, 0.0163).add(new Vector3(0, CH * 0.05, 0));

  // ---- a pen stroke through every day that is over, and the frame around today
  const cross = bag.keep(new MeshStandardMaterial({ transparent: true, roughness: 0.6, map: texture(bag, canvas(256, 256, (g) => {
    g.strokeStyle = "rgba(24,28,34,0.82)";
    g.lineCap = "round";
    g.lineWidth = 11;
    g.beginPath();
    g.moveTo(28, 226);
    g.quadraticCurveTo(120, 140, 232, 24);
    g.stroke();
  })) }));
  const strokeShape = bag.keep(new PlaneGeometry(CW * 0.9, CH * 0.9));
  const strokes = Array.from({ length: CELLS }, (_, i) => {
    const m = new Mesh(strokeShape, cross);
    m.position.copy(cellAt(i, 0.0215));
    m.visible = i < s.today;
    board.add(m);
    return m;
  });
  const today = new Group();
  const f = new Batch(bag);
  const t = 0.007;
  for (const k of [-1, 1]) f.add(blue, box(CW + t, t, 0.005, 0.002), [0, (k * CH) / 2, 0]).add(blue, box(t, CH + t, 0.005, 0.002), [(k * CW) / 2, 0, 0]);
  f.into(today);
  const flag = sign(bag, 0.058, 0.02, (g, W, H) => {
    g.fillStyle = "#2454b8";
    g.fillRect(0, 0, W, H);
    text(g, "TODAY", W / 2, H * 0.78, H * 0.74, { bold: 800, align: "center", color: "#fff" });
  }, 5000);
  flag.position.set(CW / 2 - 0.032, CH / 2 - 0.0125, 0.003);
  today.add(flag);
  today.position.copy(cellAt(s.today, 0.018));
  board.add(today);

  // ---- what can be clicked: 28 unseen squares and the two magnets
  const square = bag.keep(new PlaneGeometry(CW * 0.98, CH * 0.98));
  const unseen = bag.keep(new MeshBasicMaterial());
  const cells: Object3D[] = Array.from({ length: CELLS }, (_, i) => {
    const m = new Mesh(square, unseen);
    m.visible = false;
    m.position.copy(cellAt(i, 0.03));
    board.add(m);
    return m;
  });
  return { board, sheet, overhaul, onDay, pins, park, pinAt, tapes, tapeAt, strokes, today, cells, flat: new Quaternion() };
}
