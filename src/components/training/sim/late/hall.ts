import {
  BoxGeometry, CylinderGeometry, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, TorusGeometry, Vector3, type Material, type Object3D,
} from "three";
import { bars, Batch, box, canvas, texture, turned, type Bag, type Ink } from "../kit";
import { sign } from "../models";
import type { Paint } from "../paint";
import { live, text, type Draw } from "./live";

// The right-hand wall by the board: a window into the filling hall, the line's status display above it, a signal tower,
// a wall clock, and the shelf under the window with the hatch to the line. Everything is built facing +z here and turned
// onto the wall as one piece: x runs to the right along the wall, z comes out of it.

export type Light = "green" | "red" | "off";

/** A signal tower: foot, pole and three ribbed lenses. */
export function towerModel(bag: Bag, paint: Paint, size = 1) {
  const g = new Group();
  const b = new Batch(bag);
  b.add(paint.dark, turned([[0, 0], [0.036, 0], [0.036, 0.008], [0.02, 0.012], [0.014, 0.03], [0, 0.03]], 24)).add(paint.steel, new CylinderGeometry(0.009, 0.009, 0.12, 14), [0, 0.085, 0]);
  b.add(paint.black, turned([[0, 0.14], [0.029, 0.14], [0.03, 0.144], [0.03, 0.158], [0, 0.158]], 24));
  const seg = 0.064;
  const top = 0.158 + seg * 3;
  for (const k of [1, 2]) b.add(paint.black, new CylinderGeometry(0.0295, 0.0295, 0.004, 24), [0, 0.158 + seg * k, 0]);
  b.add(paint.black, turned([[0, top], [0.03, top], [0.03, top + 0.01], [0.022, top + 0.02], [0, top + 0.022]], 24));
  b.into(g);
  const ribs: [number, number][] = [];
  for (let i = 0; i <= 12; i++) ribs.push([i % 2 ? 0.0284 : 0.0262, 0.003 + (i / 12) * (seg - 0.006)]);
  const lens = bag.keep(turned(ribs, 24));
  const make = (color: string, glow: string, n: number) => {
    const m = bag.keep(new MeshStandardMaterial({ color, roughness: 0.25, emissive: glow, emissiveIntensity: 0 }));
    const o = new Mesh(lens, m);
    o.position.y = 0.158 + seg * n;
    g.add(o);
    return m;
  };
  const [green, , red] = [make("#0d5a30", "#12ff62", 0), make("#7a5208", "#ffb000", 1), make("#6d0d12", "#ff1512", 2)];
  g.scale.setScalar(size);
  return {
    group: g,
    set(l: Light, k = 1) {
      green.emissiveIntensity = l === "green" ? 1.6 * k : 0;
      red.emissiveIntensity = l === "red" ? 3.4 * k : 0;
    },
  };
}

const [W, H] = [1.25, 0.86];
const MID = 1.57;
const BELT = 0.92;
const STEP = 0.155;
const PACKS = 40;

export function hallModel(bag: Bag, paint: Paint) {
  const wall = new Group();

  // ---- the hall behind the wall. It is drawn first; then an unseen sheet in the window keeps the wall from covering it.
  const hall = new Group();
  wall.add(hall);
  const own: { m: MeshStandardMaterial; r: number; g: number; b: number }[] = [];
  const keep = (m: MeshStandardMaterial) => {
    bag.keep(m);
    own.push({ m, r: m.color.r, g: m.color.g, b: m.color.b });
    return m;
  };
  const copy = (m: Material) => {
    const c = keep((m as MeshStandardMaterial).clone());
    c.userData = { ...m.userData };
    return c;
  };
  const mat = (color: string, roughness: number, metalness = 0) => keep(new MeshStandardMaterial({ color, roughness, metalness }));
  const [steel, white, dark, black, floor, blue, glassy] = [copy(paint.steel), copy(paint.wall), copy(paint.dark), mat("#17191c", 0.5), copy(paint.floor), copy(paint.blue), mat("#33434e", 0.1, 0.2)];
  steel.roughness = 0.36;
  floor.color.set("#7f9a8c");
  Object.assign(own.find((o) => o.m === floor)!, { r: floor.color.r, g: floor.color.g, b: floor.color.b });
  const lamps = keep(new MeshStandardMaterial({ color: "#ffffff", emissive: "#f3f8ff", emissiveIntensity: 3 }));
  const h = new Batch(bag);
  h.add(floor, new PlaneGeometry(16, 5), [0, 0, -2.5], [-Math.PI / 2, 0, 0]).add(white, new PlaneGeometry(16, 4.2), [0, 2.1, -5]).add(white, new PlaneGeometry(16, 5), [0, 4.2, -2.5], [Math.PI / 2, 0, 0]);
  for (let x = -7.2; x < 8; x += 1.2) h.add(dark, box(0.008, 4.2, 0.008, 0.001), [x, 2.1, -4.995]);
  h.add(blue, box(16, 0.22, 0.02, 0.004), [0, 0.11, -4.98]);
  for (const z of [-1.5, -3.4]) for (const x of [-4.4, -2.2, 0, 2.2, 4.4]) h.add(lamps, box(1.3, 0.02, 0.14, 0.006), [x, 4.05, z]).add(white, box(1.36, 0.06, 0.2, 0.01), [x, 4.1, z]);
  // pipes along the back wall, with their clamps and valves
  for (let i = 0; i < 4; i++) {
    const y = 2.3 + i * 0.17;
    h.add(steel, new CylinderGeometry(0.032 + (i % 2) * 0.012, 0.032 + (i % 2) * 0.012, 16, 16), [0, y, -4.85], [0, 0, Math.PI / 2]);
    for (let x = -5; x < 6; x += 1.7) h.add(dark, box(0.03, 0.12, 0.1, 0.004), [x + i * 0.1, y, -4.92]);
    h.add(steel, new CylinderGeometry(0.06, 0.06, 0.05, 20), [-0.9 + i * 0.75, y, -4.85], [0, 0, Math.PI / 2]).add(i % 2 ? black : blue, box(0.02, 0.05, 0.16, 0.006), [-0.9 + i * 0.75, y, -4.74]);
  }

  // the filler: a stainless cabinet with glass doors, a paper reel, a screen on an arm, pipes going up
  const [fx, fz] = [-0.5, -2.95];
  h.add(steel, box(1.7, 1.42, 1.1, 0.012), [fx, 0.98, fz]).add(dark, box(1.62, 0.18, 1.0, 0.006), [fx, 0.16, fz]);
  for (const x of [-0.75, 0.75]) for (const z of [-0.42, 0.42]) h.add(steel, new CylinderGeometry(0.025, 0.04, 0.09, 14), [fx + x, 0.045, fz + z]);
  h.add(steel, box(1.74, 0.05, 1.14, 0.01), [fx, 1.71, fz]).add(steel, box(0.8, 0.3, 0.7, 0.012), [fx + 0.25, 1.88, fz - 0.05]);
  const front = fz + 0.55;
  for (const [x, w] of [[-0.47, 0.62], [0.2, 0.62]]) {
    h.add(black, box(w + 0.03, 0.98, 0.012, 0.006), [fx + x, 1.14, front + 0.004]).add(glassy, box(w - 0.05, 0.9, 0.006, 0.002), [fx + x, 1.14, front + 0.012]);
    for (const k of [-1, 1]) h.add(steel, box(0.028, 1.0, 0.024, 0.004), [fx + x + (k * w) / 2, 1.14, front + 0.012]).add(steel, box(w, 0.028, 0.024, 0.004), [fx + x, 1.14 + k * 0.486, front + 0.012]);
    h.add(black, box(0.018, 0.22, 0.03, 0.006), [fx + x + w / 2 - 0.05, 1.12, front + 0.04]);
    for (const y of [0.78, 1.5]) h.add(steel, new CylinderGeometry(0.011, 0.011, 0.07, 12), [fx + x - w / 2 - 0.004, y, front + 0.03]);
  }
  // behind the doors: the paper tube running down over its rollers
  const paperArt = keep(new MeshStandardMaterial({ roughness: 0.45, map: texture(bag, canvas(256, 512, (g) => {
    for (let i = 0; i < 4; i++) milk(g, 0, i * 128, 256, 128);
  }), { repeat: [1, 1] }) }));
  h.add(paperArt, new CylinderGeometry(0.036, 0.036, 0.84, 18), [fx - 0.55, 1.14, front + 0.05]);
  for (let i = 0; i < 4; i++) h.add(steel, new CylinderGeometry(0.02, 0.02, 0.2, 14), [fx - 0.42, 0.8 + i * 0.22, front + 0.05], [0, 0, Math.PI / 2]).add(steel, new TorusGeometry(0.044, 0.008, 8, 20), [fx - 0.55, 0.84 + i * 0.2, front + 0.05], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 5; i++) h.add(i % 2 ? steel : dark, box(0.07, 0.1, 0.05, 0.008), [fx + 0.02 + (i % 3) * 0.16, 0.86 + i * 0.13, front + 0.045]);
  // a lit strip inside each door, and the tank and pipes behind the second one
  for (const x of [-0.47, 0.2]) h.add(lamps, box(0.5, 0.018, 0.012, 0.004), [fx + x, 1.57, front + 0.02]);
  h.add(steel, new CylinderGeometry(0.1, 0.1, 0.34, 24), [fx + 0.3, 1.3, front - 0.05]).add(steel, new CylinderGeometry(0.016, 0.016, 0.5, 12), [fx + 0.3, 0.95, front + 0.03]).add(steel, new CylinderGeometry(0.012, 0.012, 0.7, 12), [fx + 0.06, 1.15, front + 0.03]);
  // the reel with its side plates
  const rings = keep(new MeshStandardMaterial({ roughness: 0.8, map: texture(bag, canvas(512, 512, (g) => {
    g.fillStyle = "#ece6da";
    g.fillRect(0, 0, 512, 512);
    for (let r = 40; r < 256; r += 3) {
      g.strokeStyle = `rgba(120,104,80,${0.12 + ((r * 7) % 11) / 45})`;
      g.lineWidth = r % 9 ? 1 : 2;
      g.beginPath();
      g.arc(256, 256, r, 0, 7);
      g.stroke();
    }
  })) }));
  h.add(rings, new CylinderGeometry(0.36, 0.36, 0.3, 40), [fx - 0.52, 2.02, fz + 0.05], [Math.PI / 2, 0, 0]).add(dark, new CylinderGeometry(0.06, 0.06, 0.36, 20), [fx - 0.52, 2.02, fz + 0.05], [Math.PI / 2, 0, 0]);
  for (const k of [-1, 1]) h.add(steel, box(0.05, 0.36, 0.02, 0.004), [fx - 0.52, 1.88, fz + 0.05 + k * 0.175]);
  for (const x of [0.1, 0.32, 0.5]) h.add(steel, new CylinderGeometry(0.026, 0.026, 2.4, 14), [fx + x, 3.2, fz - 0.1]).add(steel, new CylinderGeometry(0.042, 0.042, 0.02, 18), [fx + x, 2.12, fz - 0.1]);
  // the control screen on its arm
  h.add(steel, box(0.03, 0.03, 0.34, 0.006), [fx + 0.72, 1.5, front + 0.16]).add(black, box(0.3, 0.22, 0.035, 0.008), [fx + 0.72, 1.42, front + 0.34]);

  // the straw applicator, further down the same belt
  const ax = 1.02;
  h.add(steel, box(0.62, 0.5, 0.62, 0.012), [ax, 1.42, -1.8]).add(steel, box(0.6, 0.78, 0.1, 0.008), [ax, 0.78, -2.1]).add(glassy, box(0.46, 0.26, 0.006, 0.002), [ax, 1.44, -1.486]).add(black, box(0.5, 0.3, 0.01, 0.004), [ax, 1.44, -1.489]);
  for (const x of [-0.29, 0.29]) h.add(steel, box(0.04, 0.24, 0.04, 0.004), [ax + x, 1.06, -1.52]);
  h.add(steel, new CylinderGeometry(0.15, 0.15, 0.14, 28), [ax, 1.79, -1.85], [Math.PI / 2, 0, 0]);

  // the belt: rails, chain, legs, guide rods, sensors
  const bz = -1.8;
  for (const k of [-1, 1]) {
    h.add(steel, box(12, 0.075, 0.012, 0.003), [0, BELT - 0.03, bz + k * 0.075]);
    for (const y of [0.055, 0.12]) h.add(steel, new CylinderGeometry(0.005, 0.005, 12, 8), [0, BELT + y, bz + k * 0.062], [0, 0, Math.PI / 2]);
    for (let x = -5.7; x < 6; x += 0.62) h.add(steel, box(0.014, 0.17, 0.006, 0.002), [x, BELT + 0.06, bz + k * 0.085]).add(black, box(0.024, 0.02, 0.022, 0.004), [x, BELT + 0.12, bz + k * 0.075]);
  }
  for (let x = -5.4; x < 6; x += 1.2) {
    for (const k of [-1, 1]) h.add(steel, box(0.035, BELT - 0.07, 0.035, 0.004), [x, (BELT - 0.07) / 2, bz + k * 0.075]).add(black, new CylinderGeometry(0.024, 0.03, 0.025, 14), [x, 0.0125, bz + k * 0.075]);
    h.add(steel, box(0.03, 0.03, 0.15, 0.003), [x, 0.3, bz]);
  }
  for (const x of [-0.95, 0.45, 1.6]) h.add(black, box(0.03, 0.055, 0.03, 0.006), [x, BELT + 0.13, bz + 0.13]).add(dark, box(0.012, 0.16, 0.012, 0.002), [x, BELT + 0.05, bz + 0.13]);
  h.add(blue, box(0.24, 0.17, 0.2, 0.02), [1.85, BELT - 0.2, bz + 0.12]).add(black, new CylinderGeometry(0.085, 0.085, 0.14, 24), [1.85, BELT - 0.2, bz + 0.28], [Math.PI / 2, 0, 0]);
  h.into(hall, false);

  const chainMap = texture(bag, canvas(64, 64, (g) => {
    g.fillStyle = "#8f979d";
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = "#4a5056";
    g.fillRect(0, 0, 5, 64);
    g.fillStyle = "#b9c0c5";
    g.fillRect(5, 0, 5, 64);
  }), { repeat: [12 / 0.05, 1] });
  const chain = new Mesh(bag.keep(new PlaneGeometry(12, 0.14)), keep(new MeshStandardMaterial({ map: chainMap, roughness: 0.4, metalness: 0.5 })));
  chain.rotation.x = -Math.PI / 2;
  chain.position.set(0, BELT, bz);
  hall.add(chain);

  // the packs
  const packShape = bag.keep(new BoxGeometry(0.092, 0.17, 0.064));
  const uv = packShape.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) if (Math.floor(i / 4) === 2 || Math.floor(i / 4) === 3) uv.setXY(i, 0.02, 0.98);
  const packs = new InstancedMesh(packShape, keep(new MeshStandardMaterial({ roughness: 0.4, map: texture(bag, canvas(256, 440, (g) => milk(g, 0, 0, 256, 440))) })), PACKS);
  packs.instanceMatrix.setUsage(DynamicDrawUsage);
  packs.frustumCulled = false;
  hall.add(packs);
  const at = new Matrix4();
  let run = 0;
  const lay = () => {
    for (let i = 0; i < PACKS; i++) {
      const x = -3.1 + ((((i * STEP + run) % (PACKS * STEP)) + PACKS * STEP) % (PACKS * STEP));
      packs.setMatrixAt(i, at.makeTranslation(x, BELT + 0.086, bz));
    }
    packs.instanceMatrix.needsUpdate = true;
    chainMap.offset.x = -(run / 0.05) % 1;
  };
  lay();

  const name = (t: string, w: number, x: number, y: number, z: number) => {
    const m = sign(bag, w, 0.085, (g, w2, h2) => {
      g.fillStyle = "#123a6b";
      g.fillRect(0, 0, w2, h2);
      text(g, t, w2 / 2, h2 * 0.72, h2 * 0.6, { bold: 800, align: "center", color: "#fff", max: w2 * 0.92 });
    }, 1500);
    own.push({ m: m.material as MeshStandardMaterial, r: 1, g: 1, b: 1 });
    m.position.set(x, y, z);
    hall.add(m);
  };
  name("A3S FILLER", 0.52, fx + 0.05, 1.79, fz + 0.576);
  name("STRAW APPLICATOR", 0.54, ax, 1.24, -1.486);
  const panel = live(bag, 0.27, 0.19, () => {}, 900, { glow: 0.9, roughness: 0.2 });
  panel.mesh.position.set(fx + 0.72, 1.42, front + 0.359);
  hall.add(panel.mesh);
  const inTower = towerModel(bag, paint, 0.95);
  inTower.group.position.set(fx + 0.68, 1.735, fz + 0.4);
  const second = towerModel(bag, paint, 0.8);
  second.group.position.set(ax + 0.22, 1.67, -1.62);
  hall.add(inTower.group, second.group);

  hall.traverse((o) => {
    o.renderOrder = -2;
    if (o instanceof Mesh) o.castShadow = o.receiveShadow = false;
  });
  const hole = new Mesh(bag.keep(new PlaneGeometry(W, H)), bag.keep(new MeshBasicMaterial({ colorWrite: false })));
  hole.position.set(0, MID, 0.012);
  hole.renderOrder = -1;
  wall.add(hole);

  // ---- on our side: window frame with its rubber and sill, the shelf, the hatch
  const b = new Batch(bag);
  for (const k of [-1, 1]) {
    b.add(paint.steel, box(W + 0.14, 0.07, 0.05, 0.006), [0, MID + (k * (H + 0.07)) / 2, 0.022]).add(paint.steel, box(0.07, H + 0.14, 0.05, 0.006), [(k * (W + 0.07)) / 2, MID, 0.022]);
    b.add(paint.black, box(W, 0.012, 0.02, 0.003), [0, MID + k * (H / 2 - 0.004), 0.022]).add(paint.black, box(0.012, H, 0.02, 0.003), [k * (W / 2 - 0.004), MID, 0.022]);
    for (const j of [-0.9, -0.3, 0.3, 0.9]) b.add(paint.zinc, new CylinderGeometry(0.0055, 0.0055, 0.004, 6), [(j * W) / 2, MID + (k * (H + 0.07)) / 2, 0.048], [Math.PI / 2, 0, 0]);
  }
  const SX = -0.09;
  const shelfY = 0.955;
  b.add(paint.steel, box(0.98, 0.006, 0.24, 0.002), [SX, shelfY, 0.125]).add(paint.steel, box(0.98, 0.05, 0.004, 0.0015), [SX, shelfY - 0.022, 0.246]).add(paint.steel, box(0.98, 0.05, 0.004, 0.0015), [SX, shelfY + 0.025, 0.006]);
  for (const x of [-0.42, 0.42]) b.add(paint.dark, box(0.024, 0.2, 0.012, 0.003), [SX + x, shelfY - 0.1, 0.008]).add(paint.dark, box(0.02, 0.012, 0.25, 0.003), [SX + x, shelfY - 0.1, 0.1], [-0.72, 0, 0]);
  // the hatch: a steel frame with a rubber curtain
  const hx = 0.55;
  const hy = 0.985;
  for (const k of [-1, 1]) b.add(paint.steel, box(0.16, 0.018, 0.03, 0.003), [hx, hy + k * 0.074, 0.014]).add(paint.steel, box(0.018, 0.166, 0.03, 0.003), [hx + k * 0.071, hy, 0.014]);
  b.add(paint.black, box(0.128, 0.132, 0.004, 0.001), [hx, hy, 0.003]);
  for (let i = 0; i < 4; i++) b.add(paint.rubber, box(0.029, 0.126, 0.003, 0.001), [hx - 0.0465 + i * 0.031, hy, 0.009 + (i % 2) * 0.002]);

  // the display's case, brackets and cable; the tower's bracket; the clock's case
  const DY = 2.36;
  b.add(paint.dark, box(1.3, 0.4, 0.07, 0.012), [0, DY, 0.05]).add(paint.black, box(1.27, 0.37, 0.006, 0.003), [0, DY, 0.0865]);
  for (const x of [-0.45, 0.45]) b.add(paint.zinc, box(0.05, 0.3, 0.02, 0.003), [x, DY, 0.01]);
  for (const k of [-1, 1]) for (const j of [-1, 1]) b.add(paint.zinc, new CylinderGeometry(0.005, 0.005, 0.004, 6), [k * 0.635, DY + j * 0.185, 0.087], [Math.PI / 2, 0, 0]);
  b.add(paint.zinc, new CylinderGeometry(0.011, 0.011, 0.95, 12), [0.5, 3.03, 0.018]).add(paint.pale, box(0.09, 0.09, 0.04, 0.006), [0.5, 2.62, 0.02]);
  const TX = 0.81;
  b.add(paint.dark, box(0.09, 0.012, 0.13, 0.004), [TX, 2.13, 0.065]).add(paint.dark, box(0.09, 0.09, 0.01, 0.003), [TX, 2.1, 0.005]).add(paint.rubber, new CylinderGeometry(0.004, 0.004, 0.2, 8), [TX, 2.03, 0.02], [0.15, 0, 0]);
  const CX = 1.44;
  const CY = 2.36;
  b.add(paint.black, turned([[0, 0], [0.16, 0], [0.165, 0.01], [0.165, 0.035], [0.15, 0.04], [0.148, 0.02], [0, 0.02]], 48), [CX, CY, 0], [Math.PI / 2, 0, 0]);
  b.into(wall);

  const strip = sign(bag, 0.62, 0.036, (g, w, k) => {
    g.fillStyle = "#fdfdfb";
    g.fillRect(0, 0, w, k);
    text(g, "BEARINGS FOR THE FILLER", w / 2, k * 0.74, k * 0.68, { bold: 800, align: "center" });
  }, 2400);
  strip.position.set(SX, shelfY - 0.022, 0.2485);
  const toLine = sign(bag, 0.15, 0.03, (g, w, k) => {
    g.fillStyle = "#e9b50f";
    g.fillRect(0, 0, w, k);
    text(g, "TO THE LINE", w / 2, k * 0.74, k * 0.66, { bold: 800, align: "center" });
  }, 3000);
  toLine.position.set(hx, hy - 0.104, 0.006);
  const notice = sign(bag, 0.2, 0.07, (g, w, k) => {
    g.fillStyle = "#fdfdfb";
    g.fillRect(0, 0, w, k);
    g.fillStyle = "#123a6b";
    g.fillRect(0, 0, w, k * 0.4);
    text(g, "LINE 2", w * 0.06, k * 0.31, k * 0.28, { bold: 800, color: "#fff" });
    text(g, "Filling hall", w * 0.06, k * 0.8, k * 0.3, { bold: 700 });
  }, 2600);
  notice.position.set(-W / 2 + 0.12, MID + H / 2 - 0.055, 0.018);
  wall.add(strip, toLine, notice);

  const display = live(bag, 1.24, 0.34, () => {}, 1000, { glow: 0.72, roughness: 0.35 });
  display.mesh.position.set(0, DY, 0.0905);
  wall.add(display.mesh);
  const tower = towerModel(bag, paint, 1.05);
  tower.group.position.set(TX, 2.136, 0.075);
  wall.add(tower.group);

  // the clock and its hands
  const face = sign(bag, 0.296, 0.296, (g, w) => {
    g.fillStyle = "#fcfcfa";
    g.beginPath();
    g.arc(w / 2, w / 2, w / 2, 0, 7);
    g.fill();
    g.translate(w / 2, w / 2);
    for (let i = 1; i <= 60; i++) {
      const a = (i * Math.PI) / 30;
      g.save();
      g.rotate(a);
      g.fillStyle = "#15181b";
      g.fillRect(-w * (i % 5 ? 0.002 : 0.005), -w * 0.485, w * (i % 5 ? 0.004 : 0.01), w * (i % 5 ? 0.02 : 0.035));
      g.restore();
      if (i % 5 === 0) text(g, String(i / 5), Math.sin(a) * w * 0.385, -Math.cos(a) * w * 0.385 + w * 0.036, w * 0.1, { bold: 700, align: "center" });
    }
  }, 1800);
  (face.material as MeshStandardMaterial).alphaTest = 0.5;
  face.position.set(CX, CY, 0.0215);
  wall.add(face);
  const hand = (len: number, wide: number, z: number) => {
    const o = new Mesh(bag.keep(box(wide, len, 0.0016, 0.0005).translate(0, len * 0.4, 0)), paint.black);
    o.position.set(CX, CY, z);
    wall.add(o);
    return o;
  };
  const [hour, minute] = [hand(0.088, 0.0085, 0.0245), hand(0.125, 0.0055, 0.0265)];

  let shade = 1;
  let glowRed = 0;
  return {
    wall, hall, display, tower, inTower, second,
    shelf: new Vector3(SX - 0.44, shelfY + 0.0035, 0.115),
    hatch: new Vector3(hx, hy, -0.04),
    middle: new Vector3(0, MID, 0),
    clickable: [hole, display.mesh] as Object3D[],
    /** Moves the packs on by some metres. */
    roll(d: number) {
      run += d;
      lay();
    },
    /** How bright the hall is, and how much red light falls in it. */
    light(k: number, red: number) {
      if (Math.abs(k - shade) < 0.004 && Math.abs(red - glowRed) < 0.004) return;
      [shade, glowRed] = [k, red];
      for (const o of own) o.m.color.setRGB(o.r * k * (1 + red * 0.6), o.g * k * (1 - red * 0.45), o.b * k * (1 - red * 0.45));
      lamps.emissiveIntensity = 3 * k * k;
    },
    /** hours since midnight */
    clock(t: number) {
      minute.rotation.z = -(t % 1) * Math.PI * 2;
      hour.rotation.z = -((t % 12) / 12) * Math.PI * 2;
    },
    panel(ok: boolean) {
      panel.draw((g, w, k) => {
        g.fillStyle = "#101820";
        g.fillRect(0, 0, w, k);
        g.fillStyle = ok ? "#1f9d4d" : "#c4161d";
        g.fillRect(0, 0, w, k * 0.3);
        text(g, ok ? "RUNNING" : "STOPPED", w / 2, k * 0.22, k * 0.19, { bold: 800, align: "center", color: "#fff" });
        for (let i = 0; i < 7; i++) {
          g.fillStyle = ok ? "#39c46d" : "#5a6068";
          const v = ok ? 0.3 + ((i * 37) % 23) / 60 : 0.03;
          g.fillRect(w * (0.08 + i * 0.125), k * (0.92 - v * 0.8), w * 0.08, k * v * 0.8);
        }
      });
    },
  };
}
export type Hall = ReturnType<typeof hallModel>;

/** The print on a milk pack: no brand, only what it is. */
function milk(g: Ink, x: number, y: number, w: number, h: number) {
  g.fillStyle = "#f7f9fb";
  g.fillRect(x, y, w, h);
  g.fillStyle = "#1f62b5";
  g.beginPath();
  g.moveTo(x, y + h * 0.52);
  g.bezierCurveTo(x + w * 0.3, y + h * 0.4, x + w * 0.6, y + h * 0.66, x + w, y + h * 0.5);
  g.lineTo(x + w, y + h);
  g.lineTo(x, y + h);
  g.fill();
  text(g, "MILK", x + w / 2, y + h * 0.36, Math.min(w * 0.3, h * 0.3), { bold: 800, align: "center", color: "#123a6b" });
  text(g, "1 L", x + w / 2, y + h * 0.8, Math.min(w * 0.2, h * 0.2), { bold: 800, align: "center", color: "#fff" });
  if (h > w) bars(g, x + w * 0.62, y + h * 0.88, w * 0.28, h * 0.07, 12);
}

/** What the line display says. */
export function boardText(o: { state: "running" | "stopped"; machine: string; date: string; a?: [string, string]; b?: [string, string] }): Draw {
  return (g, w, h) => {
    const off = o.state === "stopped";
    g.fillStyle = "#07090c";
    g.fillRect(0, 0, w, h);
    g.fillStyle = off ? "#b30f15" : "#0f7a37";
    g.fillRect(0, 0, w, h * 0.3);
    text(g, `${o.machine.toUpperCase()}: ${off ? "STOPPED" : "RUNNING"}`, w * 0.025, h * 0.215, h * 0.165, { bold: 700, color: "#fff", max: w * 0.62 });
    text(g, o.date, w * 0.975, h * 0.215, h * 0.165, { bold: 700, color: "#fff", align: "right", max: w * 0.32 });
    const pair = (p: [string, string], x: number, align: CanvasTextAlign, color: string, max: number) => {
      text(g, p[0], x, h * 0.47, h * 0.13, { bold: 600, color: "#c9d1da", align, max });
      text(g, p[1], x, h * 0.91, h * 0.44, { bold: 800, color, align, max });
    };
    if (o.a) pair(o.a, w * 0.025, "left", off ? "#ffffff" : "#5be38d", w * (o.b ? 0.37 : 0.95));
    if (o.b) pair(o.b, w * 0.975, "right", off ? "#ff5a52" : "#ffffff", w * 0.52);
  };
}
