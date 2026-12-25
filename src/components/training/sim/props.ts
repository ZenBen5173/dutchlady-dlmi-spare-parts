import { CylinderGeometry, Group, Vector3, type Material } from "three";
import { Batch, box, type Bag, type Ink } from "./kit";
import { sign } from "./models";
import type { Paint } from "./paint";

// Things more than one topic puts on a table: a clipboard with a printed form, and an open tray.

const SANS = "Arial, Helvetica, sans-serif";
export const PEN = '"Segoe Print", "Bradley Hand", cursive';

export type Row = { label: string; value: string; y: number; typed?: boolean };
/** Fills a form: a heading, a coloured band, and rows of a printed label with a handwritten or typed value. */
export function drawForm(g: Ink, W: number, H: number, f: { band?: { text: string; color: string }; title: string; rows: Row[]; foot?: string }) {
  const x = W * 0.07;
  g.fillStyle = "#fdfdfb";
  g.fillRect(0, 0, W, H);
  if (f.band) {
    g.fillStyle = f.band.color;
    g.fillRect(0, 0, W, H * 0.085);
    g.fillStyle = "#fff";
    g.font = `800 ${H * 0.036}px ${SANS}`;
    g.fillText(f.band.text, x, H * 0.057);
  }
  g.fillStyle = "#14181c";
  g.font = `800 ${H * 0.05}px ${SANS}`;
  g.fillText(f.title, x, H * 0.155);
  for (const r of f.rows) {
    if (r.label) {
      g.fillStyle = "#5a6068";
      g.font = `600 ${H * 0.022}px ${SANS}`;
      g.fillText(r.label, x, H * r.y);
    }
    g.fillStyle = r.typed ? "#14181c" : "#1c2f7a";
    g.font = r.typed ? `700 ${H * 0.034}px ${SANS}` : `600 ${H * 0.041}px ${PEN}`;
    g.fillText(r.value, x, H * (r.y + 0.047), W * 0.88);
    if (r.label) {
      g.fillStyle = "#c5c9ce";
      g.fillRect(x, H * (r.y + 0.062), W * 0.86, 2);
    }
  }
  if (f.foot) {
    g.fillStyle = "#5a6068";
    g.font = `600 ${H * 0.022}px ${SANS}`;
    g.fillText(f.foot, x, H * 0.92);
  }
}

/** A clipboard lying flat, its top away from the reader. `paper` is the sheet, so its picture can be changed later. */
export function clipboardModel(bag: Bag, paint: Paint, draw: (g: Ink, W: number, H: number) => void) {
  const board = new Group();
  new Batch(bag)
    .add(paint.wood, box(0.235, 0.004, 0.325, 0.002))
    .add(paint.steel, box(0.11, 0.004, 0.032, 0.0015), [0, 0.005, -0.148])
    .add(paint.steel, new CylinderGeometry(0.006, 0.006, 0.1, 16), [0, 0.011, -0.155], [0, 0, Math.PI / 2])
    .add(paint.steel, box(0.05, 0.003, 0.028, 0.001), [0, 0.014, -0.168], [0.5, 0, 0])
    .into(board);
  const paper = sign(bag, 0.21, 0.29, draw, 4200, { roughness: 0.9 });
  paper.rotation.x = -Math.PI / 2;
  paper.position.set(0, 0.0032, 0.008);
  board.add(paper);
  return { board, paper };
}

/** An open tray, 44 x 31 cm, with a label on its front. */
export function trayModel(bag: Bag, mat: Material, label: string) {
  const tray = new Group();
  const b = new Batch(bag).add(mat, box(0.44, 0.006, 0.31, 0.002), [0, 0.003, 0]);
  for (const k of [-1, 1]) b.add(mat, box(0.44, 0.055, 0.006, 0.002), [0, 0.028, k * 0.155], [k * 0.12, 0, 0]).add(mat, box(0.006, 0.055, 0.31, 0.002), [k * 0.22, 0.028, 0], [0, 0, -k * 0.12]);
  b.into(tray);
  const plate = sign(bag, 0.2, 0.034, (g, W, H) => {
    g.fillStyle = "#fff";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#14181c";
    g.font = `800 ${H * 0.5}px ${SANS}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(label, W / 2, H * 0.55, W * 0.92);
  }, 3000);
  plate.position.copy(new Vector3(0, 0.031, 0.1645));
  plate.rotation.x = 0.12;
  tray.add(plate);
  return tray;
}
