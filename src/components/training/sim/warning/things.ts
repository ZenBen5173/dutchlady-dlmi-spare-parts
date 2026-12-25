import { BoxGeometry, CatmullRomCurve3, CylinderGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, RingGeometry, SphereGeometry, TorusGeometry, TubeGeometry, Vector3, type BufferGeometry, type Material } from "three";
import { bars, Batch, box, canvas, plate, texture, turned, type Bag, type Ink, type Vec } from "../kit";
import { BOX, sign } from "../models";
import type { Paint } from "../paint";
import { drawForm, PEN } from "../props";
import { bearing } from "@/lib/training/pick";
import type { Batch as Lot, Change, Look, OldPart } from "@/lib/training/warning";
import { seeded } from "@/lib/training/sim";

// What this topic puts in the room: the magnifier lamp, the tray with the old bearings and their tags, job cards that
// turn over, used boxes, yellow evidence markers, and the shelf for stock on hold.

const SANS = "Arial, Helvetica, sans-serif";
const LAY: Vec = [-Math.PI / 2, 0, 0];
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** A round bar from one point to another. */
function rod(a: Vec, b: Vec, r: number, seg = 12) {
  const [p, q] = [new Vector3(...a), new Vector3(...b)];
  const along = q.clone().sub(p);
  const g = new CylinderGeometry(r, r, along.length(), seg);
  return g.applyMatrix4(new Matrix4().compose(p.add(q).multiplyScalar(0.5), new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), along.normalize()), new Vector3(1, 1, 1)));
}
const tube = (pts: Vec[], r: number, steps = 40, seg = 8) => new TubeGeometry(new CatmullRomCurve3(pts.map((p) => new Vector3(...p))), steps, r, seg);
/** A steel spring from one point to another. */
function spring(a: Vec, b: Vec, r: number, turns: number) {
  const [p, q] = [new Vector3(...a), new Vector3(...b)];
  const along = q.clone().sub(p).normalize();
  const side = new Vector3(0, 0, 1).cross(along).normalize();
  const other = along.clone().cross(side);
  const pts: Vec[] = [];
  for (let i = 0; i <= turns * 8; i++) {
    const t = i / (turns * 8);
    const c = p.clone().lerp(q, t).addScaledVector(side, Math.cos(i * 0.785) * r).addScaledVector(other, Math.sin(i * 0.785) * r);
    pts.push([c.x, c.y, c.z]);
  }
  return tube(pts, 0.0009, turns * 9, 5);
}

/** Middle of the lens, seen from the bench's own middle: right, up, towards the person. */
export const LENS: Vec = [0.1, 0.235, 0.02];
/** A bench magnifier on a sprung arm: a wide lens with a ring of light around it. */
export function lampModel(bag: Bag, paint: Paint) {
  const g = new Group();
  const head = new Group();
  const [lx, ly, lz] = LENS;
  const foot: Vec = [0.19, 0, -0.24];
  const hip: Vec = [foot[0], 0.075, foot[2]];
  const elbow: Vec = [0.4, 0.4, -0.27];
  const neck: Vec = [lx + 0.02, ly + 0.075, lz - 0.13];
  const b = new Batch(bag);
  b.add(paint.white, turned([[0, 0], [0.082, 0], [0.086, 0.004], [0.086, 0.014], [0.08, 0.02], [0.024, 0.024], [0.02, 0.03], [0, 0.03]], 40), foot);
  b.add(paint.black, turned([[0.0865, 0.001], [0.0875, 0.004], [0.0865, 0.007]], 40), foot);
  b.add(paint.steel, rod([foot[0], 0.026, foot[2]], hip, 0.009, 16));
  const joint = (p: Vec, r: number) => b.add(paint.dark, new CylinderGeometry(r, r, 0.034, 24), p, [Math.PI / 2, 0, 0]).add(paint.steel, new CylinderGeometry(r * 0.45, r * 0.45, 0.042, 6), p, [Math.PI / 2, 0, 0]);
  joint(hip, 0.017);
  joint(elbow, 0.018);
  joint(neck, 0.014);
  // two bars side by side for each arm, with a spring that carries the weight
  for (const k of [-1, 1]) {
    const o = k * 0.011;
    const shift = (p: Vec): Vec => [p[0], p[1], p[2] + o];
    b.add(paint.white, rod(shift(hip), shift(elbow), 0.0055)).add(paint.white, rod(shift(elbow), shift(neck), 0.0055));
  }
  const between = (p: Vec, q: Vec, t: number): Vec => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
  b.add(paint.steel, spring(between(hip, elbow, 0.1), between(hip, elbow, 0.45), 0.0062, 18)).add(paint.steel, spring(between(elbow, neck, 0.12), between(elbow, neck, 0.42), 0.0062, 16));
  b.add(paint.black, tube([[foot[0] + 0.03, 0.02, foot[2] - 0.05], [foot[0] + 0.12, 0.1, foot[2] - 0.05], between(hip, elbow, 0.75), [elbow[0] + 0.03, elbow[1] + 0.02, elbow[2] - 0.02], between(elbow, neck, 0.4), [neck[0], neck[1] + 0.012, neck[2] - 0.01]], 0.0028));
  b.into(g);

  const h = new Batch(bag);
  h.add(paint.white, turned([[0.0635, -0.013], [0.0905, -0.013], [0.0935, -0.009], [0.0935, 0.007], [0.0885, 0.0135], [0.069, 0.0145], [0.0635, 0.011], [0.0635, -0.013]], 64), LENS);
  h.add(paint.black, turned([[0.0633, 0.003], [0.0622, 0.005], [0.0622, 0.011], [0.0642, 0.0118]].reverse() as [number, number][], 64), LENS);
  // the yoke that holds the head, its knob, and the switch
  h.add(paint.dark, tube([[lx - 0.05, ly, lz - 0.082], [lx - 0.03, ly + 0.03, lz - 0.112], neck, [lx + 0.06, ly + 0.03, lz - 0.108], [lx + 0.07, ly, lz - 0.07]], 0.0045, 30));
  h.add(paint.black, box(0.022, 0.006, 0.011, 0.002), [lx + 0.052, ly + 0.0145, lz + 0.056], [0, 0.78, 0]).add(paint.binRed, box(0.008, 0.003, 0.006, 0.001), [lx + 0.054, ly + 0.0185, lz + 0.054], [0, 0.78, 0]);
  h.add(paint.black, new SphereGeometry(0.011, 16, 10), [lx, ly - 0.001, lz + 0.1], [0, 0, 0], [1.7, 0.8, 1]);
  h.into(head);
  const light = bag.keep(new MeshStandardMaterial({ color: "#ffffff", emissive: "#eef5ff", emissiveIntensity: 1.6 }));
  const led = new Mesh(bag.keep(new RingGeometry(0.067, 0.087, 64, 1).rotateX(Math.PI / 2)), light);
  led.position.set(lx, ly - 0.0134, lz);
  const lens = new Mesh(bag.keep(new SphereGeometry(0.25, 40, 8, 0, Math.PI * 2, 0, 0.253).translate(0, -0.242, 0)), bag.keep(new MeshStandardMaterial({ color: "#05080a", transparent: true, opacity: 0.07, roughness: 0.03 })));
  lens.position.set(lx, ly + 0.002, lz);
  head.add(led, lens);
  // white paper under the lens, so small things are easy to see
  const paper = sign(bag, 0.3, 0.27, (k, W, H) => {
    k.fillStyle = "#e9e9e6";
    k.fillRect(0, 0, W, H);
    const r = seeded(6);
    for (let i = 0; i < 900; i++) {
      k.fillStyle = `rgba(${r() < 0.5 ? "255,255,255" : "150,150,146"},${r() * 0.14})`;
      k.fillRect(r() * W, r() * H, 2 + r() * 14, 1);
    }
    for (let i = 0; i < 26; i++) {
      k.fillStyle = `rgba(96,72,40,${r() * 0.2})`;
      k.beginPath();
      k.arc(W * (0.2 + r() * 0.6), H * (0.2 + r() * 0.6), 1 + r() * 5, 0, 7);
      k.fill();
    }
  }, 2600, { roughness: 0.95 });
  paper.rotation.set(LAY[0], 0, 0.03);
  paper.position.set(lx, 0.0052, lz + 0.01);
  g.add(paper);
  head.traverse((o) => (o.receiveShadow = true));
  g.add(head);
  return {
    group: g,
    /** While someone looks through it, the head throws no shadow on what lies under it. */
    use(on: boolean) {
      head.traverse((o) => (o.castShadow = !on && o !== lens && o !== led));
      g.children.forEach((o) => o instanceof Mesh && (o.castShadow = !on));
      light.emissiveIntensity = on ? 4 : 1.6;
    },
  };
}

export const CELL = { w: 0.092, d: 0.118 };
/** Where the nth old bearing lies in its tray, and its tag in front of it. */
export const cellAt = (n: number, all: number): Vec => {
  const cols = all > 3 ? 3 : all;
  const rows = all > 3 ? 2 : 1;
  return [((n % cols) - (cols - 1) / 2) * CELL.w, 0.0068, (Math.floor(n / cols) - (rows - 1) / 2) * CELL.d - 0.0195];
};
const STAIN: Record<Look, string> = { rust: "150,82,30", burnt: "30,20,12", dents: "150,112,44", fake: "78,74,68", even: "160,122,50" };
/** A divided tray lined with paper that has soaked up what ran out of each bearing. Every place has its tag. */
export function oldTray(bag: Bag, paint: Paint, old: OldPart[]) {
  const g = new Group();
  const cols = old.length > 3 ? 3 : old.length;
  const rows = old.length > 3 ? 2 : 1;
  const [W, D] = [cols * CELL.w, rows * CELL.d];
  const b = new Batch(bag).add(paint.blue, box(W + 0.012, 0.005, D + 0.012, 0.002), [0, 0.0025, 0]);
  for (const k of [-1, 1]) {
    b.add(paint.blue, box(W + 0.014, 0.03, 0.004, 0.0015), [0, 0.015, k * (D / 2 + 0.004)]).add(paint.blue, box(0.004, 0.03, D + 0.012, 0.0015), [k * (W / 2 + 0.004), 0.015, 0]);
    b.add(paint.blue, box(W + 0.02, 0.004, 0.008, 0.0018), [0, 0.03, k * (D / 2 + 0.005)]).add(paint.blue, box(0.008, 0.004, D + 0.018, 0.0018), [k * (W / 2 + 0.005), 0.03, 0]);
  }
  for (let i = 1; i < cols; i++) b.add(paint.blue, box(0.0025, 0.012, D, 0.001), [(i - cols / 2) * CELL.w, 0.008, 0]);
  if (rows > 1) b.add(paint.blue, box(W, 0.012, 0.0025, 0.001), [0, 0.008, 0]);
  b.into(g);
  const r = seeded(old.length * 7);
  const px = 4200;
  const paper = sign(bag, W, D, (k, w, h) => {
    k.fillStyle = "#dedbd2";
    k.fillRect(0, 0, w, h);
    for (let i = 0; i < 5200; i++) {
      k.fillStyle = `rgba(${r() < 0.5 ? "255,255,255" : "120,116,106"},${r() * 0.16})`;
      k.fillRect(r() * w, r() * h, 1 + r() * 9, 1);
    }
    old.forEach((o, n) => {
      const [x, , z] = cellAt(n, old.length);
      const [cx, cy] = [(x / W + 0.5) * w, (z / D + 0.5) * h];
      const R = bearing("6204-2RS").outer * 0.0005 * px;
      for (let i = 0; i < 9; i++) {
        const [a, q] = [r() * 6.3, R * (0.35 + r() * 0.75)];
        const [sx, sy, sr] = [cx + Math.cos(a) * q, cy + Math.sin(a) * q, R * (0.25 + r() * 0.42)];
        const s = k.createRadialGradient(sx, sy, 0, sx, sy, sr);
        s.addColorStop(0, `rgba(${STAIN[o.look]},0.4)`);
        s.addColorStop(0.8, `rgba(${STAIN[o.look]},0.24)`);
        s.addColorStop(0.93, `rgba(${STAIN[o.look]},0.42)`);
        s.addColorStop(1, `rgba(${STAIN[o.look]},0)`);
        k.fillStyle = s;
        k.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
      }
    });
  }, px, { roughness: 0.95 });
  paper.rotation.x = LAY[0];
  paper.position.y = 0.0054;
  g.add(paper);
  old.forEach((o, n) => {
    const tag = sign(bag, 0.074, 0.03, (k, w, h) => {
      k.fillStyle = "#e3c88f";
      k.fillRect(0, 0, w, h);
      for (let i = 0; i < 500; i++) {
        k.fillStyle = `rgba(${r() < 0.5 ? "255,240,205" : "140,105,55"},${r() * 0.2})`;
        k.fillRect(r() * w, r() * h, 2 + r() * 12, 1.2);
      }
      // the eyelet
      k.fillStyle = "#b0482a";
      k.beginPath();
      k.arc(h * 0.22, h / 2, h * 0.13, 0, 7);
      k.fill();
      k.fillStyle = "#3a3630";
      k.beginPath();
      k.arc(h * 0.22, h / 2, h * 0.065, 0, 7);
      k.fill();
      k.fillStyle = "#1c2f7a";
      k.font = `700 ${h * 0.4}px ${PEN}`;
      k.fillText(`${n + 1}.  ${day(o.at).slice(0, -5)}`, h * 0.48, h * 0.45, w * 0.76);
      k.font = `700 ${h * 0.3}px ${PEN}`;
      k.fillText(`ran ${o.lasted} days`, h * 0.48, h * 0.86, w * 0.76);
    }, 7000, { roughness: 0.9 });
    const [x, , z] = cellAt(n, old.length);
    tag.rotation.set(LAY[0], 0, (r() - 0.5) * 0.09);
    tag.position.set(x, 0.0063, z + CELL.d / 2 - 0.001);
    g.add(tag);
  });
  return { group: g, w: W, d: D };
}

/** Job cards on one clip. `turn` lifts the top card over. */
export function jobCards(bag: Bag, paint: Paint, list: Change[], machine: string) {
  const board = new Group();
  new Batch(bag)
    .add(paint.wood, box(0.235, 0.004, 0.325, 0.002))
    .add(paint.steel, box(0.11, 0.004, 0.032, 0.0015), [0, 0.008, -0.148])
    .add(paint.steel, new CylinderGeometry(0.006, 0.006, 0.1, 16), [0, 0.014, -0.155], [0, 0, Math.PI / 2])
    .add(paint.steel, box(0.05, 0.003, 0.028, 0.001), [0, 0.017, -0.168], [0.5, 0, 0])
    .into(board);
  const back = bag.keep(new MeshStandardMaterial({ color: "#f0efe9", roughness: 0.92 }));
  const pages = list.map((c, i) => {
    const planned = c.reason === "Planned maintenance";
    const sheet = sign(bag, 0.21, 0.29, (g, W, H) => {
      drawForm(g, W, H, {
        band: { text: c.reason.toUpperCase(), color: planned ? "#1b5fa8" : c.reason === "Breakdown repair" ? "#b5161d" : "#4d565e" },
        title: "Job card",
        rows: [
          { label: "Job number", value: `${c.job}   ${day(c.at)}`, y: 0.205, typed: true },
          { label: "Machine", value: `${machine}, ${c.shift}`, y: 0.297, typed: true },
          { label: "Bearings changed", value: `${c.qty} pcs`, y: 0.389 },
          { label: "What we found", value: c.found[0], y: 0.481 },
          { label: "", value: c.found[1], y: 0.553 },
          { label: "Our guess", value: c.guess || "none", y: 0.68 },
        ],
        foot: `Card ${i + 1} of ${list.length}`,
      });
      // a thumb with grease on it has held this
      const r = seeded(i + 90);
      for (let n = 0; n < 5; n++) {
        const [x, y, s] = [W * (0.5 + r() * 0.42), H * (0.78 + r() * 0.12), W * (0.02 + r() * 0.035)];
        for (let k = 0; k < 7; k++) {
          g.strokeStyle = `rgba(60,48,34,${0.05 + r() * 0.09})`;
          g.lineWidth = s * 0.09;
          g.beginPath();
          g.ellipse(x, y, (s * (k + 1)) / 7, (s * 1.4 * (k + 1)) / 7, 0.4, 0, 7);
          g.stroke();
        }
      }
    }, 4200, { roughness: 0.92 });
    const pivot = new Group();
    pivot.position.set(0, 0.0026 + (list.length - i) * 0.0006, -0.137);
    sheet.rotation.x = LAY[0];
    sheet.position.set((i % 2 ? 1 : -1) * 0.0015, 0, 0.145);
    const blank = new Mesh(sheet.geometry, back);
    blank.rotation.x = Math.PI / 2;
    blank.position.copy(sheet.position).setY(-0.0002);
    pivot.add(sheet, blank);
    board.add(pivot);
    return pivot;
  });
  return { board, pages };
}

const TINT = ["#0d5a8a", "#8c2f2b", "#2c6e49"];
export const tintOf = (supplier: string) => TINT[supplier.charCodeAt(0) % 3];
/** The small printed box one bearing came in, opened at one end. */
export function usedBox(bag: Bag, code: string, lot: Lot) {
  const b = bearing(code);
  const s = (b.outer + 4) * 0.001;
  const h = (b.width + 4) * 0.001;
  const face = (side: boolean) => {
    const H = side ? 170 : 640;
    return bag.keep(new MeshStandardMaterial({
      roughness: 0.5,
      map: texture(bag, canvas(640, H, (k) => {
        k.fillStyle = "#f3f3ef";
        k.fillRect(0, 0, 640, H);
        k.fillStyle = tintOf(lot.supplier);
        k.fillRect(0, 0, 640, side ? 44 : 128);
        k.fillStyle = "#fff";
        k.font = `800 ${side ? 30 : 58}px ${SANS}`;
        k.fillText(side ? "BALL BEARING" : lot.supplier, 30, side ? 33 : 86, 580);
        k.fillStyle = "#14181c";
        if (side) {
          k.font = `800 74px ${SANS}`;
          k.fillText(code, 30, 128);
          return;
        }
        k.font = `800 92px ${SANS}`;
        k.fillText(code, 30, 236);
        k.font = `600 38px ${SANS}`;
        k.fillText("BATCH", 30, 304);
        k.font = `800 108px ${SANS}`;
        k.fillText(lot.no, 30, 404);
        bars(k, 30, 436, 400, 66, lot.no.charCodeAt(3) * 7 + lot.no.charCodeAt(2));
        k.font = `700 50px ${PEN}`;
        k.fillStyle = "#1c2f7a";
        k.fillText(`in ${day(lot.received)}`, 30, 590);
        // scuffed corners
        k.fillStyle = "rgba(150,132,104,0.55)";
        for (const [x, y] of [[0, 0], [640, 0], [0, 640], [640, 640]]) {
          k.beginPath();
          k.arc(x, y, 17, 0, 7);
          k.fill();
        }
      })),
    }));
  };
  const g = new Group();
  const [t, e] = [face(false), face(true)];
  const inside = bag.keep(new MeshStandardMaterial({ color: "#6f675a", roughness: 0.95 }));
  const card = bag.keep(new MeshStandardMaterial({ color: "#d8d2c4", roughness: 0.9 }));
  // the right end is open: a dark inside and its flaps hanging out
  const body = new Mesh(bag.keep(new BoxGeometry(s, h, s)), [inside, e, t, card, e, e]);
  const flap = (w: number, d: number, at: Vec, turn: Vec) => {
    const m = new Mesh(bag.keep(box(w, 0.0005, d, 0.0002)), card);
    m.position.set(...at);
    m.rotation.set(...turn);
    g.add(m);
  };
  flap(h * 0.92, s * 0.96, [s / 2 + h * 0.36, h * 0.5 - h * 0.28, 0], [0, 0, -0.68]);
  flap(h * 0.8, h * 0.9, [s / 2 + h * 0.36, 0, s / 2 - 0.001], [Math.PI / 2, 0.3, 0]);
  g.add(body);
  g.traverse((o) => (o.castShadow = o.receiveShadow = true));
  return { group: g, h, s };
}

/** The sticker with the batch number, on a delivery box in a bin. */
export function batchSticker(bag: Bag, lot: Lot) {
  const m = sign(bag, 0.054, 0.0205, (k, W, H) => {
    k.fillStyle = "#fbfbf9";
    k.fillRect(0, 0, W, H);
    k.fillStyle = tintOf(lot.supplier);
    k.fillRect(0, 0, W, H * 0.3);
    k.fillStyle = "#fff";
    k.font = `800 ${H * 0.21}px ${SANS}`;
    k.fillText(lot.supplier, W * 0.04, H * 0.225);
    k.fillStyle = "#14181c";
    k.font = `700 ${H * 0.2}px ${SANS}`;
    k.fillText("BATCH", W * 0.04, H * 0.76);
    k.font = `800 ${H * 0.56}px ${SANS}`;
    k.fillText(lot.no, W * 0.32, H * 0.88, W * 0.64);
  }, 11000);
  m.rotation.x = LAY[0];
  m.position.set(0, BOX.h / 2 + 0.0004, BOX.d / 2 - 0.0125);
  return m;
}

const stripes = (k: Ink, x: number, y: number, W: number, H: number, wide: number, a = "#f2c200", b = "#17181a") => {
  k.save();
  k.beginPath();
  k.rect(x, y, W, H);
  k.clip();
  k.fillStyle = a;
  k.fillRect(x, y, W, H);
  k.fillStyle = b;
  for (let i = -H; i < W + H; i += wide * 2) {
    k.beginPath();
    k.moveTo(x + i, y + H);
    k.lineTo(x + i + H, y);
    k.lineTo(x + i + H + wide, y);
    k.lineTo(x + i + wide, y + H);
    k.fill();
  }
  k.restore();
};
/** The tag that keeps a box out of use: over its top and down its front. */
export function holdTag(bag: Bag, no: string) {
  const g = new Group();
  const draw = (low: boolean) => (k: Ink, W: number, H: number) => {
    k.fillStyle = "#c4161d";
    k.fillRect(0, 0, W, H);
    stripes(k, 0, low ? H * 0.8 : 0, W, H * 0.2, W * 0.05);
    k.fillStyle = "#fff";
    k.textAlign = "center";
    k.font = `800 ${H * 0.36}px ${SANS}`;
    k.fillText("ON HOLD", W / 2, H * (low ? 0.4 : 0.58), W * 0.94);
    k.font = `700 ${H * 0.19}px ${SANS}`;
    k.fillText(low ? "Do not use" : `Batch ${no}`, W / 2, H * (low ? 0.68 : 0.86), W * 0.9);
  };
  const top = sign(bag, 0.056, 0.034, draw(false), 9000);
  top.rotation.x = LAY[0];
  top.position.set(0, BOX.h / 2 + 0.0009, -0.02);
  const front = sign(bag, 0.056, 0.034, draw(true), 9000);
  front.position.set(0, 0.006, BOX.d / 2 + 0.0008);
  g.add(top, front);
  return g;
}

/** The place for stock nobody may use: shelves with a red and yellow edge, a board above, and boxes already waiting. */
export function holdShelf(bag: Bag, paint: Paint) {
  const g = new Group();
  const [W, D] = [0.92, 0.42];
  const b = new Batch(bag);
  for (const x of [-W / 2, W / 2]) for (const z of [0.02, D]) b.add(paint.yellow, box(0.035, 1.62, 0.035, 0.004), [x, 0.81, z]).add(paint.black, box(0.05, 0.012, 0.05, 0.003), [x, 0.006, z]);
  const LV = [0.28, 0.66, 1.04];
  for (const y of LV) {
    b.add(paint.rack, box(W - 0.03, 0.005, D, 0.001), [0, y, D / 2 + 0.01]).add(paint.rack, box(W - 0.03, 0.034, 0.003, 0.001), [0, y - 0.016, D + 0.012]).add(paint.rack, box(W - 0.03, 0.034, 0.003, 0.001), [0, y - 0.016, 0.012]);
    for (const x of [-W / 2 + 0.02, W / 2 - 0.02]) b.add(paint.zinc, new CylinderGeometry(0.0065, 0.0065, 0.006, 6), [x, y - 0.014, D + 0.016], [Math.PI / 2, 0, 0]);
  }
  // wire mesh at the back and the sides, so nothing falls behind it
  for (let x = -W / 2 + 0.06; x < W / 2; x += 0.06) b.add(paint.zinc, box(0.0025, 1.3, 0.0025, 0.0008), [x, 0.95, 0.018]);
  for (let y = 0.34; y < 1.6; y += 0.06) b.add(paint.zinc, box(W, 0.0025, 0.0025, 0.0008), [0, y, 0.02]);
  for (const s of [-1, 1]) for (let y = 0.34; y < 1.6; y += 0.12) b.add(paint.zinc, box(0.0025, 0.0025, D, 0.0008), [s * (W / 2), y, D / 2]);
  // what waits there already: two cartons and a belt in its sleeve
  b.add(paint.cardboard, box(0.27, 0.19, 0.24, 0.003), [-0.25, LV[1] + 0.098, 0.2], [0, 0.12, 0]).add(paint.cardboard, box(0.34, 0.24, 0.28, 0.003), [0.2, LV[0] + 0.123, 0.21], [0, -0.08, 0]);
  b.add(paint.rubber, new TorusGeometry(0.085, 0.011, 10, 40), [0.2, LV[1] + 0.014, 0.22], [Math.PI / 2, 0, 0], [1.25, 0.9, 1]).add(paint.rubber, new TorusGeometry(0.078, 0.011, 10, 40), [0.205, LV[1] + 0.034, 0.215], [Math.PI / 2, 0, 0.4], [1.25, 0.9, 1]);
  b.into(g);
  const edge = bag.keep(new MeshStandardMaterial({ roughness: 0.6, map: texture(bag, canvas(1024, 36, (k) => stripes(k, 0, 0, 1024, 36, 22, "#f2c200", "#c4161d"))) }));
  for (const y of LV) {
    const m = new Mesh(bag.keep(new PlaneGeometry(W - 0.035, 0.03)), edge);
    m.position.set(0, y - 0.016, D + 0.0142);
    g.add(m);
  }
  const board = sign(bag, W - 0.02, 0.27, (k, w, h) => {
    k.fillStyle = "#c4161d";
    k.fillRect(0, 0, w, h);
    stripes(k, 0, 0, w, h * 0.13, h * 0.1);
    stripes(k, 0, h * 0.87, w, h * 0.13, h * 0.1);
    k.fillStyle = "#fff";
    k.textAlign = "center";
    k.font = `800 ${h * 0.38}px ${SANS}`;
    k.fillText("ON HOLD", w / 2, h * 0.5);
    k.font = `700 ${h * 0.17}px ${SANS}`;
    k.fillText("Do not use. Ask first.", w / 2, h * 0.74);
  }, 1300);
  board.position.set(0, 1.66, D + 0.02);
  const plateBack = new Mesh(bag.keep(plate([[-W / 2, -0.14], [W / 2, -0.14], [W / 2, 0.14], [-W / 2, 0.14]], 0.004, [], 0.0006)), paint.rack);
  plateBack.position.set(0, 1.66, D + 0.0165);
  g.add(board, plateBack);
  const old = (x: number, y: number, z: number, turn: number, text: string) => {
    const m = sign(bag, 0.13, 0.078, (k, w, h) => {
      k.fillStyle = "#c4161d";
      k.fillRect(0, 0, w, h);
      stripes(k, 0, 0, w, h * 0.16, w * 0.045);
      k.fillStyle = "#fff";
      k.textAlign = "center";
      k.font = `800 ${h * 0.33}px ${SANS}`;
      k.fillText("ON HOLD", w / 2, h * 0.52);
      k.font = `700 ${h * 0.17}px ${SANS}`;
      k.fillText(text, w / 2, h * 0.8, w * 0.92);
    }, 3600);
    m.position.set(x, y, z);
    m.rotation.y = turn;
    g.add(m);
  };
  old(-0.235, LV[1] + 0.1, 0.323, 0.12, "Wrong size sent");
  old(0.19, LV[0] + 0.12, 0.3535, -0.08, "Waiting for supplier");
  return { group: g, top: LV[2] + 0.003, depth: D };
}

/** A yellow folded marker with a number, as used to point at evidence. */
export function evidenceMarker(bag: Bag, n: number) {
  const g = new Group();
  const draw = (k: Ink, W: number, H: number) => {
    k.fillStyle = "#f4c400";
    k.fillRect(0, 0, W, H);
    k.fillStyle = "#14181c";
    k.textAlign = "center";
    k.font = `800 ${H * 0.72}px ${SANS}`;
    k.fillText(String(n), W / 2, H * 0.7);
    k.font = `800 ${H * 0.15}px ${SANS}`;
    k.fillText("EVIDENCE", W / 2, H * 0.92);
  };
  const skin = bag.keep(new MeshStandardMaterial({ color: "#e0b300", roughness: 0.5 }));
  for (const s of [1, -1]) {
    const face = sign(bag, 0.042, 0.05, draw, 5000);
    const back = new Mesh(bag.keep(box(0.042, 0.05, 0.0009, 0.0003)), skin);
    face.position.z = 0.0006;
    const leaf = new Group();
    leaf.add(back, face);
    leaf.position.set(0, 0.0235, s * 0.0085);
    leaf.rotation.set(-0.34, 0, 0);
    if (s < 0) leaf.rotation.set(0.34, Math.PI, 0, "XYZ");
    g.add(leaf);
  }
  g.traverse((o) => (o.castShadow = o.receiveShadow = true));
  return g;
}

/** The tag that saves the old bearings from the waste bin. It lies over the edge of the tray. */
export function keepTag(bag: Bag, job: string) {
  return sign(bag, 0.15, 0.07, (k, W, H) => {
    k.fillStyle = "#fdf6d8";
    k.fillRect(0, 0, W, H);
    stripes(k, 0, 0, W, H * 0.16, W * 0.03, "#1f8a4c", "#fdf6d8");
    k.fillStyle = "#146c39";
    k.font = `800 ${H * 0.3}px ${SANS}`;
    k.fillText("KEEP", W * 0.05, H * 0.52, W * 0.4);
    k.fillStyle = "#14181c";
    k.font = `700 ${H * 0.15}px ${SANS}`;
    k.fillText("Do not throw away", W * 0.49, H * 0.37, W * 0.47);
    k.fillText("Needed as evidence", W * 0.49, H * 0.55, W * 0.47);
    k.fillStyle = "#1c2f7a";
    k.font = `700 ${H * 0.2}px ${PEN}`;
    k.fillText(`Ask the store. Last job ${job}`, W * 0.05, H * 0.86, W * 0.9);
  }, 5200, { roughness: 0.85 });
}

/** A bag and some rubbish in the room's waste bin, and a sign on it, so it can be seen and used. */
export function wasteTop(bag: Bag, paint: Paint) {
  const g = new Group();
  const b = new Batch(bag);
  const liner: Material = paint.black;
  b.add(liner, turned([[0.2015, 0.5], [0.2035, 0.558], [0.2, 0.569], [0.19, 0.566], [0.178, 0.5], [0.15, 0.3]], 40));
  const ball: BufferGeometry = new SphereGeometry(0.05, 9, 7);
  const p = ball.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const k = 0.82 + 0.3 * Math.abs(Math.sin(p.getX(i) * 190 + p.getY(i) * 130 + p.getZ(i) * 170));
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  const loose = ball.toNonIndexed();
  loose.computeVertexNormals();
  const r = seeded(12);
  for (let i = 0; i < 9; i++) b.add(i % 3 ? paint.pale : paint.cardboard, loose, [Math.cos(i * 2.4) * 0.09 * (i ? 1 : 0), 0.33 + (i % 3) * 0.03, Math.sin(i * 2.4) * 0.09 * (i ? 1 : 0)], [r() * 6, r() * 6, r() * 6], 0.8 + r() * 0.5);
  b.into(g);
  const label = sign(bag, 0.17, 0.11, (k, W, H) => {
    k.fillStyle = "#fff";
    k.fillRect(0, 0, W, H);
    k.fillStyle = "#33383e";
    k.fillRect(0, 0, W, H * 0.45);
    k.fillStyle = "#fff";
    k.textAlign = "center";
    k.font = `800 ${H * 0.3}px ${SANS}`;
    k.fillText("WASTE", W / 2, H * 0.34);
    k.fillStyle = "#14181c";
    k.font = `700 ${H * 0.17}px ${SANS}`;
    k.fillText("Paper, tape,", W / 2, H * 0.67);
    k.fillText("wrapping", W / 2, H * 0.87);
  }, 3600);
  label.position.set(-0.1395, 0.36, -0.1255);
  label.rotation.set(0, -2.3, 0);
  g.add(label);
  return g;
}
