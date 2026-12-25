import { BoxGeometry, BufferGeometry, CanvasTexture, CatmullRomCurve3, CylinderGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, TorusGeometry, TubeGeometry, Vector3, type Material } from "three";
import { Bag, Batch, bars, box, canvas, clouds, join, moved, plate, texture, turned, type Ink, type Vec } from "../kit";
import { BOX, cartonModel, drawQr, sign } from "../models";
import type { Paint } from "../paint";
import { PEN } from "../props";
import { REMARKS, type Carton, type Order, type Remark, type Scenario } from "@/lib/training/delivery";
import { bearing } from "@/lib/training/pick";
import { seeded } from "@/lib/training/sim";
import { fmtDay, orderRef } from "@/lib/orders";

// What a delivery brings: cartons that can be cut open, a pallet on a pallet truck, the papers, a label printer, the
// ON HOLD cage and the boxes the good parts go into. Metres everywhere.

const SANS = "Arial, Helvetica, sans-serif";
const INK = "#14181c";
const PENBLUE = "#1c2f7a";
type Bend = (v: Vector3) => void;

// ---- cartons ----

export const CARTON = { w: 0.36, h: 0.2, d: 0.28, t: 0.004 };
/** height the parts lie at in a carton, on a bed of paper */
const BED = 0.112;
/** The place of the nth piece in a carton, row by row from the corner that `from` names. */
export const cell = (n: number, from: { x: number; z: number }): Vec => [from.x * (0.105 - (n % 3) * 0.105), BED, from.z * (0.056 - Math.floor(n / 3) * 0.112)];

export interface CartonArt {
  long: HTMLCanvasElement;
  short: HTMLCanvasElement;
  inside: Material;
  tape: Material;
  paper: Material;
  mats: { long: Material; short: Material; top: Material };
}
/** Prints that every carton shares. */
export function cartonArt(bag: Bag, paint: Paint): CartonArt {
  const base = paint.cardboard.map!.image as HTMLCanvasElement;
  const card = (k: Ink, W: number, H: number) => {
    for (let x = 0; x < W; x += 512) for (let y = 0; y < H; y += 512) k.drawImage(base, x, y, 512, 512);
  };
  const print = "rgba(38,30,24,0.82)";
  const up = (k: Ink, x: number, y: number, u: number) => {
    k.fillStyle = k.strokeStyle = print;
    k.lineWidth = u * 0.05;
    k.strokeRect(x, y, u, u);
    for (const a of [0.3, 0.7]) {
      k.beginPath();
      k.moveTo(x + u * a, y + u * 0.14);
      k.lineTo(x + u * (a + 0.16), y + u * 0.42);
      k.lineTo(x + u * (a - 0.16), y + u * 0.42);
      k.fill();
      k.fillRect(x + u * (a - 0.055), y + u * 0.4, u * 0.11, u * 0.3);
    }
    k.fillRect(x + u * 0.12, y + u * 0.78, u * 0.76, u * 0.07);
  };
  const umbrella = (k: Ink, x: number, y: number, u: number) => {
    k.fillStyle = k.strokeStyle = print;
    k.lineWidth = u * 0.05;
    k.strokeRect(x, y, u, u);
    k.beginPath();
    k.arc(x + u / 2, y + u * 0.55, u * 0.32, Math.PI, 0);
    k.fill();
    k.beginPath();
    k.moveTo(x + u / 2, y + u * 0.5);
    k.lineTo(x + u / 2, y + u * 0.78);
    k.arc(x + u * 0.43, y + u * 0.78, u * 0.07, 0, Math.PI);
    k.stroke();
    for (const a of [0.22, 0.5, 0.78]) k.fillRect(x + u * a, y + u * 0.1, u * 0.03, u * 0.1);
  };
  const long = canvas(1080, 600, (k) => {
    card(k, 1080, 600);
    up(k, 860, 380, 160);
    k.fillStyle = print;
    k.font = `800 44px ${SANS}`;
    k.fillText("BEARINGS", 60, 500);
    k.font = `600 25px ${SANS}`;
    k.fillText("Keep dry. Do not drop.", 60, 542);
  });
  const short = canvas(840, 600, (k) => {
    card(k, 840, 600);
    up(k, 170, 200, 190);
    umbrella(k, 480, 200, 190);
    k.fillStyle = print;
    k.font = `600 24px ${SANS}`;
    k.textAlign = "center";
    k.fillText("DOUBLE WALL  ·  MAX 15 kg", 420, 470);
    k.fillStyle = "rgba(0,0,0,0.25)";
    k.beginPath();
    k.roundRect(320, 70, 200, 56, 28);
    k.stroke();
  });
  const flap = canvas(512, 256, (k) => card(k, 512, 512));
  const mat = (c: HTMLCanvasElement) => bag.keep(new MeshStandardMaterial({ map: texture(bag, c), roughness: 0.9 }));
  const tape = canvas(1024, 128, (k) => {
    k.fillStyle = "#c59a5c";
    k.fillRect(0, 0, 1024, 128);
    const r = seeded(3);
    for (let i = 0; i < 90; i++) {
      k.fillStyle = `rgba(${r() < 0.5 ? "255,240,210" : "90,60,25"},${r() * 0.13})`;
      k.fillRect(r() * 1024, 0, 1 + r() * 9, 128);
    }
    k.fillStyle = "rgba(150,28,30,0.75)";
    k.font = `800 34px ${SANS}`;
    for (let i = 0; i < 6; i++) k.fillText("SEALED", 60 + i * 170, i % 2 ? 108 : 42);
  });
  return {
    long, short,
    inside: bag.keep(new MeshStandardMaterial({ map: paint.cardboard.map, color: "#d8c4a4", roughness: 0.96 })),
    tape: bag.keep(new MeshStandardMaterial({ map: texture(bag, tape), roughness: 0.32 })),
    paper: bag.keep(new MeshStandardMaterial({
      color: "#c9a36c", roughness: 0.95,
      map: texture(bag, canvas(512, 384, (k) => {
        k.fillStyle = "#e9dccb";
        k.fillRect(0, 0, 512, 384);
        // creases: straight, crossing, each with a light and a dark side
        const r = seeded(21);
        for (let i = 0; i < 150; i++) {
          const [x, y, a, l] = [r() * 512, r() * 384, r() * 6.3, 20 + r() * 90];
          const [u, v] = [Math.cos(a) * l, Math.sin(a) * l];
          for (const [off, color] of [[0, `rgba(82,52,22,${0.1 + r() * 0.2})`], [1.6, `rgba(255,248,232,${0.15 + r() * 0.3})`]] as const) {
            k.strokeStyle = color;
            k.lineWidth = 1 + r() * 1.4;
            k.beginPath();
            k.moveTo(x + off, y + off);
            k.quadraticCurveTo(x + u / 2 + (r() - 0.5) * 9 + off, y + v / 2 + (r() - 0.5) * 9 + off, x + u + off, y + v + off);
            k.stroke();
          }
        }
      })),
    })),
    mats: { long: mat(long), short: mat(short), top: mat(flap) },
  };
}

/** Water marks with the dark tide line wet card gets, spreading from a point, and the creases of a dent. */
function wet(k: Ink, W: number, H: number, x: number, y: number, size: number, seed: number) {
  const r = seeded(seed);
  for (let i = 0; i < 4; i++) {
    const R = size * (1.05 - i * 0.2);
    const [cx, cy] = [x + (r() - 0.5) * size * 0.25, y + (r() - 0.5) * size * 0.2];
    const g = k.createRadialGradient(cx, cy, R * 0.1, cx, cy, R * 1.1);
    g.addColorStop(0, "rgba(84,56,28,0.2)");
    g.addColorStop(0.8, "rgba(84,56,28,0.15)");
    g.addColorStop(1, "rgba(74,46,20,0.24)");
    k.fillStyle = g;
    k.strokeStyle = "rgba(62,37,15,0.24)";
    k.lineWidth = Math.max(1.5, size * 0.007);
    k.beginPath();
    for (let a = 0; a <= 90; a++) {
      const t = (a / 90) * Math.PI * 2;
      const q = R * (1 + Math.sin(t * 3 + i + seed) * 0.07 + Math.sin(t * 7 + i * 2) * 0.035 + Math.sin(t * 17 + i) * 0.012);
      k.lineTo(cx + Math.cos(t) * q, cy + Math.sin(t) * q * 0.85);
    }
    k.fill();
    k.stroke();
  }
  // creases run out from the dent: a dark line with a light edge
  for (let i = 0; i < 16; i++) {
    let a = r() * 6.3;
    const far = size * (0.4 + r() * 0.7);
    const pts: [number, number][] = [];
    for (let d = size * 0.1; d < far; d += size * 0.06) {
      pts.push([x + Math.cos(a) * d, y + Math.sin(a) * d]);
      a += (r() - 0.5) * 0.22;
    }
    for (const [off, color, wide] of [[0, "rgba(38,20,8,0.5)", 0.008], [size * 0.009, "rgba(255,232,196,0.3)", 0.006]] as const) {
      k.strokeStyle = color;
      k.lineWidth = size * wide;
      k.beginPath();
      pts.forEach(([u, v]) => k.lineTo(u + off, v + off));
      k.stroke();
    }
  }
}

/** Pushes the points near a crushed corner inwards, in folds. */
function crusher(at: Vector3, reach: number, deep: number): Bend {
  // folds are flat faces with sharp edges between them, not waves
  const fold = (x: number) => Math.abs(((x % 2) + 2) % 2 - 1) - 0.5;
  const u = 2.6 / reach;
  return (v) => {
    const k = Math.max(0, 1 - v.distanceTo(at) / reach);
    if (!k) return;
    const f = fold((v.y * 1.3 + v.x * 0.7 - v.z * 0.5) * u) + 0.6 * fold((v.x - v.z + v.y * 0.4) * u * 1.7);
    const push = deep * (Math.min(1, k * 1.7) ** 1.5 * 0.8 + Math.sqrt(k) * f * 0.42 * Math.min(1, k * 4));
    v.x -= Math.sign(at.x) * push;
    v.z -= Math.sign(at.z) * push * 0.85;
    v.y += (at.y < v.y ? -0.2 : 0.5) * k * k * deep;
  };
}
function bend(g: BufferGeometry, by?: Bend) {
  if (!by) return g;
  const p = g.getAttribute("position");
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    by(v.fromBufferAttribute(p, i));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * One delivery carton, standing on y = 0 with its front along +z. Its four flaps really open, its tape can be cut from
 * left to right, and the pieces inside are separate things.
 */
export function deliveryCarton(bag: Bag, paint: Paint, art: CartonArt, c: Carton, packets: Map<string, Group>) {
  const { w, h, d, t } = CARTON;
  const g = new Group();
  const seed = [...c.id].reduce((n, x) => n * 31 + x.charCodeAt(0), 7);
  const corner = c.crushed && new Vector3((c.crushed.x * w) / 2, 0.012, (c.crushed.z * d) / 2);
  const by = corner ? crusher(corner, 0.12, 0.019) : undefined;
  const own = (base: HTMLCanvasElement, atRight: boolean) =>
    bag.keep(new MeshStandardMaterial({
      roughness: 0.85,
      map: texture(bag, canvas(base.width, base.height, (k) => {
        k.drawImage(base, 0, 0);
        wet(k, base.width, base.height, atRight ? base.width * 0.96 : base.width * 0.04, base.height * 0.93, base.height * 0.62, seed);
      })),
    }));
  // sides as someone walks round: front, right, back, left. `turn` makes the plane face outwards.
  const sides: { long: boolean; at: Vec; turn: number; n: [number, number] }[] = [
    { long: true, at: [0, h / 2, d / 2], turn: 0, n: [0, 1] },
    { long: false, at: [w / 2, h / 2, 0], turn: Math.PI / 2, n: [1, 0] },
    { long: true, at: [0, h / 2, -d / 2], turn: Math.PI, n: [0, -1] },
    { long: false, at: [-w / 2, h / 2, 0], turn: -Math.PI / 2, n: [-1, 0] },
  ];
  const parts = new Map<Material, BufferGeometry[]>();
  const add = (m: Material, geo: BufferGeometry) => (parts.get(m) ?? parts.set(m, []).get(m)!).push(geo);
  const side = (s: (typeof sides)[number], inset: number, flip: boolean) => {
    const wide = (s.long ? w : d) - inset * 2;
    const geo = new PlaneGeometry(wide, h, by ? 44 : 1, by ? 26 : 1);
    const at: Vec = [s.at[0] - s.n[0] * inset, s.at[1], s.at[2] - s.n[1] * inset];
    return moved(geo, at, [0, s.turn + (flip ? Math.PI : 0), 0]);
  };
  for (const s of sides) {
    const hit = c.crushed && (s.n[0] === c.crushed.x || s.n[1] === c.crushed.z);
    const base = s.long ? art.long : art.short;
    // on which end of this picture the crushed corner lies
    const right = c.crushed ? (s.long ? s.n[1] * c.crushed.x > 0 : s.n[0] * -c.crushed.z > 0) : false;
    add(hit ? own(base, right) : s.long ? art.mats.long : art.mats.short, side(s, 0, false));
    add(art.inside, side(s, t, true));
    // the cut edge of the card
    add(art.inside, moved(new BoxGeometry(s.long ? w : t, 0.001, s.long ? t : d), [s.at[0] - s.n[0] * (t / 2), h - 0.0006, s.at[2] - s.n[1] * (t / 2)]));
  }
  add(art.mats.top, moved(new PlaneGeometry(w, d, by ? 18 : 1, by ? 14 : 1), [0, 0.0005, 0], [Math.PI / 2, 0, 0]));
  add(art.inside, moved(new PlaneGeometry(w - t * 2, d - t * 2), [0, t, 0], [-Math.PI / 2, 0, 0]));
  for (const [m, list] of parts) {
    const mesh = new Mesh(bag.keep(bend(join(list), by)), m);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  }

  // labels on the front: who sent it, for whom, for which order
  const front = sign(bag, 0.15, 0.1, (k, W, H) => {
    k.fillStyle = "#fcfcfa";
    k.fillRect(0, 0, W, H);
    k.fillStyle = "#0f3d63";
    k.fillRect(0, 0, W, H * 0.17);
    k.fillStyle = "#fff";
    k.font = `800 ${H * 0.095}px ${SANS}`;
    k.fillText(c.from, W * 0.04, H * 0.118);
    k.fillStyle = INK;
    k.font = `600 ${H * 0.065}px ${SANS}`;
    k.fillText("Deliver to", W * 0.04, H * 0.27);
    k.fillText("Your order", W * 0.04, H * 0.49);
    k.fillText("Carton", W * 0.62, H * 0.49);
    k.font = `800 ${H * 0.1}px ${SANS}`;
    k.fillText(c.to, W * 0.04, H * 0.38, W * 0.92);
    k.font = `800 ${H * 0.17}px ${SANS}`;
    k.fillText(c.po, W * 0.04, H * 0.66);
    k.fillText(`${c.no} of ${c.of}`, W * 0.62, H * 0.66);
    bars(k, W * 0.04, H * 0.73, W * 0.92, H * 0.2, seed % 999);
  }, 4600, { roughness: 0.5 });
  front.position.set(-0.075, 0.118, d / 2 + 0.0008);
  front.rotation.z = ((seed % 7) - 3) * 0.004;
  g.add(front);

  // ---- flaps: the short ones lie under the long ones
  const flaps: { hinge: Group; closed: number; open: number; late: number; axis: "x" | "z" }[] = [];
  const flap = (long: boolean, dir: 1 | -1) => {
    const hinge = new Group();
    const deep = d / 2 - 0.0006;
    const y = long ? h + t * 0.75 : h - t * 0.5;
    hinge.position.set(long ? 0 : (dir * w) / 2, y, long ? (dir * d) / 2 : 0);
    const wide = long ? w - 0.001 : d - t * 2 - 0.002;
    const lid = new BoxGeometry(long ? wide : deep, t, long ? deep : wide);
    const faces: Material[] = [art.inside, art.inside, art.mats.top, art.inside, art.inside, art.inside];
    const m = new Mesh(bag.keep(lid), faces);
    m.position.set(long ? 0 : (-dir * deep) / 2, 0, long ? (-dir * deep) / 2 : 0);
    m.castShadow = m.receiveShadow = true;
    hinge.add(m);
    g.add(hinge);
    // turning a hinge about x by +a drops its +z side, so both directions open outwards
    flaps.push({ hinge, closed: 0, open: (long ? dir * 3.72 : -dir * 3.55) + (((seed >> (long ? 2 : 4)) % 5) - 2) * 0.03, late: long ? 0 : 0.35, axis: long ? "x" : "z" });
    return hinge;
  };
  const [near, far] = [flap(true, 1), flap(true, -1)];
  flap(false, 1);
  flap(false, -1);

  // the courier's label on the far flap, and the tape: one half on each flap, so it opens with them
  const courier = sign(bag, 0.13, 0.085, (k, W, H) => {
    k.fillStyle = "#fff";
    k.fillRect(0, 0, W, H);
    k.fillStyle = "#f2b705";
    k.fillRect(0, 0, W, H * 0.2);
    k.fillStyle = INK;
    k.font = `800 ${H * 0.13}px ${SANS}`;
    k.fillText("CICAK EXPRESS", W * 0.04, H * 0.148);
    k.font = `800 ${H * 0.115}px ${SANS}`;
    k.fillText(`TO: ${c.to}`, W * 0.04, H * 0.35, W * 0.92);
    k.font = `600 ${H * 0.085}px ${SANS}`;
    k.fillText(`Ref ${c.po}`, W * 0.04, H * 0.47);
    bars(k, W * 0.04, H * 0.54, W * 0.6, H * 0.36, (seed % 700) + 90);
    k.font = `800 ${H * 0.27}px ${SANS}`;
    k.textAlign = "right";
    k.fillText(`${c.no}/${c.of}`, W * 0.96, H * 0.84);
  }, 4600, { roughness: 0.4 });
  courier.rotation.x = -Math.PI / 2;
  courier.position.set(0.07, t / 2 + 0.0008, d / 4 + 0.002);
  far.add(courier);
  const half = 0.025;
  for (const [hinge, k] of [[near, 1], [far, -1]] as const) {
    const strip = new PlaneGeometry(w + 0.001, half);
    const uv = strip.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setY(i, k === 1 ? uv.getY(i) * 0.5 : 0.5 + uv.getY(i) * 0.5);
    const m = new Mesh(bag.keep(strip), art.tape);
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, t / 2 + 0.0006, k * (half / 2 - d / 2));
    m.receiveShadow = true;
    hinge.add(m);
  }
  for (const k of [-1, 1]) {
    const end = new Mesh(bag.keep(new PlaneGeometry(half * 2, 0.055)), art.tape);
    end.rotation.y = (k * Math.PI) / 2;
    end.position.set(k * (w / 2 + 0.0008), h - 0.024, 0);
    g.add(end);
  }
  const slit = new Group();
  const line = new Mesh(bag.keep(new BoxGeometry(w + 0.003, 0.0006, 0.0028)), paint.black);
  line.position.x = (w + 0.003) / 2;
  slit.position.set(-(w + 0.003) / 2, h + t * 1.25 + 0.0008, 0);
  slit.add(line);
  slit.scale.x = 0.001;
  slit.visible = false;
  g.add(slit);
  // a marker tick once every side was looked at
  const tick = new Mesh(bag.keep(new PlaneGeometry(0.06, 0.06)), bag.keep(new MeshStandardMaterial({
    transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2,
    map: texture(bag, canvas(128, 128, (k) => {
      k.strokeStyle = "#125c2c";
      k.lineWidth = 13;
      k.lineCap = k.lineJoin = "round";
      k.beginPath();
      k.moveTo(24, 70);
      k.quadraticCurveTo(44, 84, 52, 104);
      k.quadraticCurveTo(70, 50, 108, 20);
      k.stroke();
    })),
  })));
  tick.rotation.x = -Math.PI / 2;
  tick.position.set(-0.11, t / 2 + 0.001, d / 4);
  tick.visible = false;
  far.add(tick);

  // ---- inside: crumpled packing paper, and the pieces on it
  const bed = new PlaneGeometry(w - t * 2 - 0.002, d - t * 2 - 0.002, 19, 15);
  const p = bed.getAttribute("position");
  const n = clouds(64, 7, 4, seed % 97);
  for (let i = 0; i < p.count; i++) {
    const [x, y] = [p.getX(i), p.getY(i)];
    const e = Math.max(Math.abs(x) / (w / 2), Math.abs(y) / (d / 2));
    const v = n[(Math.floor((y / d + 0.5) * 63) & 63) * 64 + (Math.floor((x / w + 0.5) * 63) & 63)] - 0.5;
    const rim = e > 0.97;
    const q = Math.sin(i * 12.9 + seed) * 43758.5;
    const [j1, j2] = [q - Math.floor(q) - 0.5, (q * 7) % 1 - 0.5];
    p.setXYZ(i, rim ? x : x + j1 * 0.013, rim ? y : y + j2 * 0.013, -0.006 + Math.min(0, v) * 0.04 + j1 * 0.007 + Math.max(0, e - 0.78) * (0.13 + v * 0.4));
  }
  const loose = bed.toNonIndexed();
  loose.computeVertexNormals();
  const paper = new Mesh(bag.keep(loose), art.paper);
  paper.rotation.x = -Math.PI / 2;
  paper.position.y = BED;
  paper.receiveShadow = true;
  const inside = new Group();
  inside.add(paper);
  const r = seeded(seed);
  const from = c.crushed ?? { x: -1, z: -1 };
  // whole pieces lie anywhere, so a short carton does not show a neat gap
  const free = [0, 1, 2, 3, 4, 5];
  const cells = c.packets.map((q, i) => (q.damaged ? free.splice(free.indexOf(i), 1)[0] : -1));
  c.packets.forEach((q, i) => {
    const at = cells[i] >= 0 ? cells[i] : free.splice(Math.floor(r() * free.length), 1)[0];
    const o = packets.get(q.id)!;
    const [x, y, z] = cell(at, from);
    o.position.set(x + (r() - 0.5) * 0.014, y + o.userData.h / 2, z + (r() - 0.5) * 0.012);
    o.rotation.y = (r() - 0.5) * 0.34;
    inside.add(o);
  });
  inside.visible = false; // nothing in there is drawn until it is opened
  g.add(inside);

  return {
    group: g, inside, tick,
    /** 0 closed, 1 wide open */
    open(k: number) {
      for (const f of flaps) {
        const e = Math.min(1, Math.max(0, (k - f.late * 0.5) / (1 - 0.35 * 0.5)));
        f.hinge.rotation[f.axis] = f.open * e;
      }
      if (k > 0) slit.visible = false;
    },
    /** how far the knife has gone, from left to right */
    cut(k: number) {
      slit.visible = k > 0;
      slit.scale.x = Math.max(0.001, k);
    },
  };
}

/** A new bearing in its printed carton. A damaged one is wet, with a pushed-in corner. Lies flat, printed side up. */
export function packetMaker(bag: Bag) {
  const made = new Map<string, ReturnType<typeof cartonModel>>();
  return (code: string, damaged: boolean) => {
    const b = bearing(code);
    const m = made.get(code) ?? cartonModel(bag, b);
    made.set(code, m);
    const g = new Group();
    g.userData.h = m.h;
    if (!damaged) {
      g.add(m.mesh.clone());
      return g;
    }
    const s = (b.outer + 4) / 1000;
    const geo = new BoxGeometry(s, m.h, s, 14, 5, 14);
    bend(geo, crusher(new Vector3(s / 2, m.h / 2, s / 2), 0.034, 0.0075));
    const mats = (m.mesh.material as MeshStandardMaterial[]).map((x) => x.map!.image as HTMLCanvasElement);
    const stained = (c: HTMLCanvasElement, n: number) =>
      bag.keep(new MeshStandardMaterial({
        roughness: 0.6,
        map: texture(bag, canvas(c.width, c.height, (k) => {
          k.drawImage(c, 0, 0);
          k.fillStyle = "rgba(120,86,44,0.2)";
          k.fillRect(0, 0, c.width, c.height);
          wet(k, c.width, c.height, c.width * 0.8, c.height * 0.8, c.height * 0.5, n);
          wet(k, c.width, c.height, c.width * 0.25, c.height * 0.95, c.height * 0.3, n + 4);
        })),
      }));
    const [side, face] = [stained(mats[0], 5), stained(mats[2], 9)];
    const mesh = new Mesh(bag.keep(geo), [side, side, face, face, side, side]);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
    return g;
  };
}

// ---- stock boxes and their labels ----

export interface Tag {
  id: string;
  code: string;
  pcs: number;
  received: string;
}
/** The size of the printed label on a stock box, the same as on every box in the bins. */
export const TAG = { w: 0.054, h: 0.08 };
const drawTag = (t: Tag) => (k: Ink, W: number) => {
  const u = W / 540;
  const text = (s: string, x: number, y: number, px: number, bold = 600) => {
    k.font = `${bold} ${px * u}px ${SANS}`;
    k.fillText(s, x * u, y * u);
  };
  k.fillStyle = "#fbfbf9";
  k.fillRect(0, 0, W, 800 * u);
  k.fillStyle = INK;
  k.textBaseline = "top";
  text(t.id, 32, 30, 92, 800);
  k.fillRect(32 * u, 142 * u, 476 * u, 5 * u);
  text("Ball bearing", 32, 170, 34);
  text(t.code, 32, 212, 84, 800);
  text("Received", 32, 336, 34);
  text(fmtDay(t.received), 32, 378, 62, 800);
  text("Pieces", 32, 490, 34);
  text(String(t.pcs), 32, 530, 110, 800);
  drawQr(k, t.id, 260 * u, 490 * u, 250 * u);
  bars(k, 32 * u, 730 * u, 476 * u, 46 * u, t.pcs * 97);
};
export const tagModel = (bag: Bag, t: Tag) => sign(bag, TAG.w, TAG.h, drawTag(t), 10000, { roughness: 0.75 });

/** An empty stock box with its lid open. Same size as the boxes in the bins; the label goes on top, facing up. */
export function openBox(bag: Bag, paint: Paint, art: CartonArt) {
  const { w, h, d } = BOX;
  const t = 0.0014;
  const g = new Group();
  // the finer, browner card of the small boxes
  const card = bag.keep(new MeshStandardMaterial({ map: paint.cardboard.map, color: "#d9b88e", roughness: 0.92 }));
  new Batch(bag)
    .add(card, new BoxGeometry(w, t, d), [0, t / 2, 0])
    .add(card, new BoxGeometry(t, h - t, d), [-w / 2 + t / 2, h / 2 - t / 2, 0])
    .add(card, new BoxGeometry(t, h - t, d), [w / 2 - t / 2, h / 2 - t / 2, 0])
    .add(card, new BoxGeometry(w, h - t, t), [0, h / 2 - t / 2, -d / 2 + t / 2])
    .add(card, new BoxGeometry(w, h - t, t), [0, h / 2 - t / 2, d / 2 - t / 2])
    .into(g);
  const lid = new Group();
  lid.position.set(-w / 2, h - t / 2, 0);
  const top = new Mesh(bag.keep(new BoxGeometry(w, t, d)), [card, card, card, art.inside, card, card]);
  top.position.x = w / 2;
  const tuck = new Mesh(bag.keep(new BoxGeometry(t, 0.018, d - 0.006)), card);
  tuck.position.set(w - t, -0.009, 0);
  top.castShadow = top.receiveShadow = tuck.castShadow = true;
  lid.add(top, tuck);
  g.add(lid);
  const setLid = (k: number) => void (lid.rotation.z = 1.95 * k);
  setLid(1);
  return { group: g, setLid };
}

// ---- pallet, pallet truck, cutter, pen ----

/** A used wooden pallet, 1.0 x 0.8 m, its boards on y = 0.144. */
export function palletModel(bag: Bag, paint: Paint) {
  const g = new Group();
  const b = new Batch(bag);
  const r = seeded(14);
  for (let i = 0; i < 7; i++) {
    const z = -0.352 + i * 0.1173;
    b.add(paint.wood, box(1 - r() * 0.008, 0.02, 0.094, 0.002), [(r() - 0.5) * 0.006, 0.134, z], [0, (r() - 0.5) * 0.008, 0]);
    for (const x of [-0.44, 0, 0.44]) for (const k of [-0.022, 0.022]) b.add(paint.dark, new CylinderGeometry(0.0032, 0.0032, 0.0012, 8), [x + (r() - 0.5) * 0.02, 0.1442, z + k]);
  }
  for (const z of [-0.352, 0, 0.352]) {
    b.add(paint.wood, box(1, 0.02, 0.094, 0.002), [0, 0.01, z]);
    for (const x of [-0.44, 0, 0.44]) b.add(paint.wood, box(0.115, 0.078, 0.094, 0.002), [x, 0.059, z]);
  }
  for (const x of [-0.44, 0, 0.44]) b.add(paint.wood, box(0.115, 0.024, 0.798, 0.002), [x, 0.111, 0]);
  b.into(g);
  // the heat stamp a pallet carries on its blocks
  const stamp = sign(bag, 0.085, 0.045, (k, W, H) => {
    k.drawImage(paint.wood.map!.image as HTMLCanvasElement, 0, 0, W, H);
    k.fillStyle = k.strokeStyle = "rgba(52,26,10,0.85)";
    k.lineWidth = H * 0.05;
    k.strokeRect(H * 0.08, H * 0.1, W - H * 0.16, H * 0.8);
    k.font = `800 ${H * 0.4}px ${SANS}`;
    k.fillText("MY-118", H * 0.2, H * 0.48);
    k.fillText("HT", H * 0.2, H * 0.84);
  }, 3000, { roughness: 0.8 });
  for (const x of [-0.44, 0.44]) {
    const m = stamp.clone();
    m.position.set(x, 0.06, -0.3998);
    m.rotation.y = Math.PI;
    g.add(m);
  }
  return g;
}

/** A hand pallet truck, its forks along +x under the pallet and its handle at the back. */
export function truckModel(bag: Bag, paint: Paint) {
  const g = new Group();
  const b = new Batch(bag);
  for (const k of [-1, 1]) {
    b.add(paint.yellow, box(1.12, 0.045, 0.15, 0.008), [0.56, 0.064, k * 0.195]);
    b.add(paint.yellow, box(0.1, 0.03, 0.13, 0.012), [1.15, 0.058, k * 0.195], [0, 0, -0.12]);
    b.add(paint.rubber, new CylinderGeometry(0.037, 0.037, 0.09, 24), [1.02, 0.037, k * 0.195], [Math.PI / 2, 0, 0]);
    // steering wheels
    b.add(paint.rubber, new CylinderGeometry(0.09, 0.09, 0.045, 32), [-0.13, 0.09, k * 0.055], [Math.PI / 2, 0, 0]);
    b.add(paint.steel, new CylinderGeometry(0.045, 0.045, 0.048, 24), [-0.13, 0.09, k * 0.055], [Math.PI / 2, 0, 0]);
    b.add(paint.yellow, box(0.012, 0.26, 0.045, 0.004), [-0.02, 0.2, k * 0.21], [0, 0, 0.12]);
  }
  b.add(paint.yellow, box(0.14, 0.17, 0.5, 0.014), [-0.01, 0.13, 0]).add(paint.yellow, box(0.03, 0.17, 0.3, 0.01), [0.0, 0.29, 0], [0, 0, 0.1]);
  // the hydraulic pump
  b.add(paint.black, new CylinderGeometry(0.036, 0.042, 0.2, 24), [-0.13, 0.27, 0]).add(paint.steel, new CylinderGeometry(0.017, 0.017, 0.11, 20), [-0.13, 0.42, 0]);
  b.add(paint.black, box(0.09, 0.05, 0.13, 0.01), [-0.13, 0.19, 0]).add(paint.steel, new CylinderGeometry(0.012, 0.012, 0.16, 16), [-0.15, 0.44, 0], [Math.PI / 2, 0, 0]);
  // handle: a tube that splits into a closed grip, with its lever
  const tilt = 0.2;
  const up = (y: number): Vec => [-0.15 - Math.sin(tilt) * y, 0.44 + Math.cos(tilt) * y, 0];
  b.add(paint.yellow, new CylinderGeometry(0.017, 0.017, 0.56, 20), up(0.28), [0, 0, tilt]);
  const loop = new CatmullRomCurve3([[0.55, 0], [0.6, 0.075], [0.7, 0.1], [0.78, 0.07], [0.79, 0], [0.78, -0.07], [0.7, -0.1], [0.6, -0.075]].map(([y, z]) => new Vector3(...up(y)).setZ(z)), true);
  b.add(paint.black, new TubeGeometry(loop, 60, 0.014, 10, true));
  b.add(paint.red, box(0.014, 0.1, 0.018, 0.005), up(0.69), [0, 0, tilt - 0.2]);
  b.into(g);
  const badge = sign(bag, 0.12, 0.036, (k, W, H) => {
    k.fillStyle = "#17191c";
    k.fillRect(0, 0, W, H);
    k.fillStyle = "#f0c419";
    k.font = `800 ${H * 0.62}px ${SANS}`;
    k.textBaseline = "middle";
    k.fillText("2500 kg", W * 0.1, H * 0.54);
  }, 2600);
  badge.position.set(-0.0845, 0.155, -0.16);
  badge.rotation.y = -Math.PI / 2;
  g.add(badge);
  return g;
}

/** A safety cutter for tape. The blade is hidden in its nose. It lies along x, its nose at -x and y = 0. */
export function cutterModel(bag: Bag, paint: Paint) {
  const g = new Group();
  const b = new Batch(bag);
  const body: [number, number][] = [[0, 0.002], [0.012, -0.004], [0.03, 0.002], [0.12, 0], [0.152, 0.004], [0.156, 0.014], [0.15, 0.025], [0.11, 0.0275], [0.04, 0.025], [0.014, 0.019]];
  b.add(paint.yellow, plate(body, 0.018, [], 0.0025), [0, 0.004, 0]);
  b.add(paint.black, plate([[0.045, 0.004], [0.128, 0.004], [0.134, 0.012], [0.128, 0.019], [0.05, 0.02]], 0.0195, [], 0.0015), [0, 0.004, 0]);
  for (let i = 0; i < 6; i++) b.add(paint.dark, box(0.003, 0.012, 0.0205, 0.001), [0.06 + i * 0.012, 0.016, 0], [0, 0, 0.15]);
  b.add(paint.steel, plate([[0.002, 0.002], [0.014, -0.006], [0.018, -0.002], [0.01, 0.008]], 0.0007, [], 0), [0, 0.004, 0]);
  b.add(paint.red, box(0.02, 0.005, 0.009, 0.002), [0.036, 0.03, 0], [0, 0, 0.08]);
  b.add(paint.steel, new TorusGeometry(0.0055, 0.0011, 8, 20), [0.153, 0.018, 0]);
  b.into(g);
  return g;
}

/** A ballpoint pen. It lies along y with its tip at the origin. */
export function penModel(bag: Bag, paint: Paint) {
  const g = new Group();
  new Batch(bag)
    .add(paint.steel, turned([[0, 0], [0.0006, 0.0005], [0.0022, 0.011], [0.0036, 0.014]], 20))
    .add(paint.blue, turned([[0.0036, 0.014], [0.0046, 0.02], [0.0046, 0.12], [0.004, 0.126], [0, 0.126]], 20))
    .add(paint.steel, new CylinderGeometry(0.0018, 0.0018, 0.01, 12), [0, 0.13, 0])
    .add(paint.steel, box(0.0022, 0.042, 0.001, 0.0004), [0, 0.102, 0.0062])
    .into(g);
  return g;
}

// ---- papers ----

const rule = (k: Ink, x: number, y: number, w: number, color = "#c5c9ce", t = 2) => {
  k.fillStyle = color;
  k.fillRect(x, y, w, t);
};
const say = (k: Ink, s: string, x: number, y: number, px: number, bold = 600, color = INK, max?: number) => {
  k.fillStyle = color;
  k.font = `${bold} ${px}px ${SANS}`;
  k.fillText(s, x, y, max);
};
/** The lines of a remark area on the note, from the top, as a share of its height. */
export const NOTE_Y = { remarks: 0.63, row: 0.047, sign: 0.885 };

/** The supplier's delivery note. `ink` counts how many remarks are written, the last one partly, and the signature. */
export function drawNote(k: Ink, W: number, H: number, s: Scenario, written: Remark[], ink = { last: 1, name: 0 }) {
  const x = W * 0.07;
  const w = W * 0.86;
  k.textAlign = "left";
  k.textBaseline = "alphabetic";
  k.fillStyle = "#fdfdfb";
  k.fillRect(0, 0, W, H);
  // the sender's mark
  k.fillStyle = "#0f3d63";
  k.beginPath();
  k.arc(x + H * 0.022, H * 0.058, H * 0.022, 0, 7);
  k.arc(x + H * 0.022, H * 0.058, H * 0.009, 0, 7, true);
  k.fill();
  say(k, s.order.supplier, x + H * 0.056, H * 0.069, H * 0.03, 800, "#0f3d63", W * 0.7);
  rule(k, x, H * 0.095, w, "#0f3d63", 4);
  say(k, "Delivery note", x, H * 0.15, H * 0.043, 800);
  say(k, s.note.no, x + w * 0.76, H * 0.148, H * 0.026);
  const field = (label: string, value: string, at: number, y: number, big = 0.029) => {
    say(k, label, at, H * y, H * 0.0195, 600, "#5a6068");
    say(k, value, at, H * (y + 0.036), H * big, 800);
  };
  field("Your order", orderRef(s.order.id), x, 0.19, 0.036);
  field("Date", fmtDay(s.today), x + w * 0.58, 0.19);
  field("Deliver to", "DLMI Spare Parts Store", x, 0.255, 0.026);
  rule(k, x, H * 0.315, w, "#14181c", 3);
  for (const [t, at] of [["Part", 0], ["Pieces", 0.56], ["Carton", 0.79]] as const) say(k, t, x + w * at, H * 0.34, H * 0.0195, 600, "#5a6068");
  s.note.lines.forEach((l, i) => {
    const y = H * (0.382 + i * 0.045);
    const c = s.cartons.find((q) => q.line === i)?.no ?? [1, 2, 3].find((n) => !s.cartons.some((q) => q.line !== null && q.no === n));
    say(k, l.code, x, y, H * 0.031, 800);
    say(k, String(l.qty), x + w * 0.56, y, H * 0.031, 800);
    say(k, `${c} of 3`, x + w * 0.79, y, H * 0.026);
    rule(k, x, y + H * 0.013, w);
  });
  say(k, "Number of cartons", x, H * 0.548, H * 0.026, 700);
  k.strokeStyle = INK;
  k.lineWidth = 3;
  k.strokeRect(x + w * 0.56, H * 0.514, H * 0.062, H * 0.048);
  say(k, String(s.note.cartons), x + w * 0.56 + H * 0.02, H * 0.55, H * 0.037, 800);
  say(k, "Remarks (missing, damaged, not ours)", x, H * (NOTE_Y.remarks - 0.02), H * 0.0195, 600, "#5a6068");
  for (let i = 0; i < 4; i++) rule(k, x, H * (NOTE_Y.remarks + NOTE_Y.row * (i + 0.83)), w);
  // what the store writes by hand
  const hand = (t: string, at: number, y: number, px: number, part: number) => {
    k.save();
    k.font = `600 ${px}px ${PEN}`;
    const long = Math.min(k.measureText(t).width, w);
    k.beginPath();
    k.rect(at - 10, y - px * 1.4, (long + 20) * part, px * 2.2);
    k.clip();
    k.fillStyle = PENBLUE;
    k.fillText(t, at, y, w);
    k.restore();
  };
  written.forEach((id, i) => hand(REMARKS.find((q) => q.id === id)!.ink, x + 6, H * (NOTE_Y.remarks + NOTE_Y.row * (i + 0.66)), H * 0.031, i === written.length - 1 ? ink.last : 1));
  say(k, "Received by (signature)", x, H * 0.905, H * 0.0195, 600, "#5a6068");
  rule(k, x + w * 0.4, H * 0.905, w * 0.6, INK, 3);
  if (ink.name > 0) {
    // a quick signature: one long stroke
    k.save();
    k.beginPath();
    k.rect(x + w * 0.42, H * 0.82, w * 0.56 * ink.name, H * 0.12);
    k.clip();
    k.strokeStyle = PENBLUE;
    k.lineWidth = H * 0.0045;
    k.lineCap = k.lineJoin = "round";
    k.beginPath();
    for (let t = 0; t <= 1; t += 0.004) {
      const a = t * 34;
      const px = x + w * (0.46 + t * 0.44) + Math.cos(a) * H * 0.012 * (1 - t * 0.6);
      const py = H * 0.885 - Math.sin(a) * H * (t < 0.12 ? 0.042 : 0.014 * (1.3 - t)) - Math.sin(t * 9) * H * 0.006;
      if (t) k.lineTo(px, py);
      else k.moveTo(px, py);
    }
    k.quadraticCurveTo(x + w * 0.75, H * 0.925, x + w * 0.5, H * 0.912);
    k.stroke();
    k.restore();
  }
  say(k, "Sign only after you have checked the cartons.", x, H * 0.955, H * 0.0195, 700, "#a3161c");
}

/** Our own printed order, as it was sent to the supplier. */
export function drawOrder(k: Ink, W: number, H: number, o: Order) {
  const x = W * 0.08;
  const w = W * 0.84;
  k.fillStyle = "#fefefe";
  k.fillRect(0, 0, W, H);
  k.fillStyle = "#1b4f8c";
  k.fillRect(0, 0, W, H * 0.02);
  say(k, "DLMI Spare Parts Store", x, H * 0.075, H * 0.024, 700, "#1b4f8c");
  say(k, "Purchase order", x, H * 0.135, H * 0.043, 800);
  const field = (label: string, value: string, at: number, y: number, big = 0.028) => {
    say(k, label, at, H * y, H * 0.0195, 600, "#5a6068");
    say(k, value, at, H * (y + 0.036), H * big, 800, INK, w * 0.96);
  };
  field("Order number", orderRef(o.id), x, 0.18, 0.036);
  field("Ordered on", fmtDay(o.placed), x + w * 0.58, 0.18);
  field("Supplier", o.supplier, x, 0.25);
  rule(k, x, H * 0.315, w, INK, 3);
  for (const [t, at] of [["Part", 0], ["Pieces", 0.56], ["Shelf", 0.79]] as const) say(k, t, x + w * at, H * 0.34, H * 0.0195, 600, "#5a6068");
  o.lines.forEach((l, i) => {
    const y = H * (0.382 + i * 0.045);
    say(k, l.code, x, y, H * 0.031, 800);
    say(k, String(l.qty), x + w * 0.56, y, H * 0.031, 800);
    say(k, bearing(l.code).bin, x + w * 0.79, y, H * 0.026);
    rule(k, x, y + H * 0.013, w);
  });
  say(k, "2RS = rubber seals.  ZZ = metal shields.", x, H * 0.545, H * 0.021, 600, "#3a4046");
  say(k, "They are not the same part.", x, H * 0.573, H * 0.021, 600, "#3a4046");
  k.strokeStyle = "#c5c9ce";
  k.lineWidth = 2;
  k.strokeRect(x, H * 0.64, w, H * 0.16);
  say(k, "When it arrives", x + w * 0.04, H * 0.672, H * 0.021, 800);
  ["1  Check it against this order number.", "2  Count the parts and check for damage.", "3  Enter what came, then shelve it."].forEach((t, i) => say(k, t, x + w * 0.04, H * (0.705 + i * 0.033), H * 0.021));
  say(k, "Page 1 of 1", x, H * 0.94, H * 0.0175, 600, "#5a6068");
}

/** A sheet of paper on the counter, its edges a little up. */
export function sheetModel(bag: Bag, draw: (k: Ink, W: number, H: number) => void) {
  const m = sign(bag, 0.21, 0.297, draw, 4200, { roughness: 0.9 });
  const geo = new PlaneGeometry(0.21, 0.297, 12, 16);
  const p = geo.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const [u, v] = [p.getX(i) / 0.105, p.getY(i) / 0.1485];
    p.setZ(i, 0.0015 + Math.max(0, u * 0.7 - v * 0.7 - 0.55) ** 2 * 0.03 + Math.max(0, v - 0.7) ** 2 * 0.02);
  }
  geo.computeVertexNormals();
  m.geometry = bag.keep(geo);
  m.castShadow = true;
  const g = new Group();
  m.rotation.x = -Math.PI / 2;
  g.add(m);
  return g;
}
export const repaint = (m: Mesh, draw: (k: Ink, W: number, H: number) => void) => {
  const map = (m.material as MeshStandardMaterial).map as CanvasTexture;
  const c = map.image as HTMLCanvasElement;
  draw(c.getContext("2d")!, c.width, c.height);
  map.needsUpdate = true;
};

// ---- label printer ----

const SLOT = { y: 0.052, z: 0.098 };
/** Where a strip of labels lies, `s` metres after it left the printer. */
function ribbon(s: number): [number, number] {
  if (s <= 0) return [SLOT.y, SLOT.z + s];
  const run = 0.075;
  const k = Math.min(1, s / run);
  const e = k * k * (3 - 2 * k);
  return [SLOT.y - (SLOT.y - 0.0012) * e, SLOT.z + (s < run ? s * 0.86 : run * 0.86 + (s - run))];
}
/** A desk label printer. Its front, with the slot, faces +z. */
export function printerModel(bag: Bag, paint: Paint) {
  const g = new Group();
  const b = new Batch(bag);
  const grey = bag.keep(new MeshStandardMaterial({ color: "#3d434a", roughness: 0.55 }));
  const shell = bag.keep(new MeshStandardMaterial({ color: "#d9dcde", roughness: 0.5 }));
  b.add(grey, box(0.122, 0.044, 0.19, 0.008), [0, 0.024, 0]);
  // the lid: a rounded profile, hinged at the back
  const lid: [number, number][] = [[-0.092, 0.058], [0.094, 0.058], [0.096, 0.082], [0.082, 0.118], [0.045, 0.14], [-0.03, 0.146], [-0.074, 0.136], [-0.092, 0.11]];
  b.add(shell, plate(lid, 0.122, [], 0.005), [0, 0, 0], [0, -Math.PI / 2, 0]);
  b.add(paint.black, box(0.064, 0.007, 0.006, 0.001), [0, 0.0525, 0.094]).add(paint.steel, box(0.066, 0.0012, 0.008, 0.0003), [0, 0.0575, 0.097]);
  b.add(paint.dark, box(0.005, 0.016, 0.05, 0.002), [0.064, 0.055, 0.02]).add(paint.dark, box(0.005, 0.016, 0.05, 0.002), [-0.064, 0.055, 0.02]);
  // a window on the label roll
  b.add(paint.dark, box(0.075, 0.002, 0.045, 0.001), [0, 0.1465, 0.005], [-0.03, 0, 0]);
  b.add(paint.pale, new CylinderGeometry(0.0085, 0.0085, 0.003, 24), [0.042, 0.106, 0.092], [1.17, 0, 0]);
  for (const x of [-0.045, 0.045]) for (const z of [-0.08, 0.08]) b.add(paint.rubber, new CylinderGeometry(0.007, 0.007, 0.004, 14), [x, 0.002, z]);
  const wire = new CatmullRomCurve3([[0.03, 0.02, -0.093], [0.035, 0.012, -0.13], [0.12, 0.004, -0.17], [0.3, 0.004, -0.15], [0.42, 0.004, -0.19]].map((q) => new Vector3(...(q as Vec))));
  b.add(paint.black, new TubeGeometry(wire, 40, 0.0028, 8));
  b.into(g);
  const name = sign(bag, 0.06, 0.012, (k, W, H) => {
    k.fillStyle = "#3d434a";
    k.fillRect(0, 0, W, H);
    say(k, "LABEL PRINTER", W * 0.04, H * 0.74, H * 0.62, 700, "#e4e7ea");
  }, 6000);
  name.position.set(-0.02, 0.028, 0.0955);
  g.add(name);
  const lamp = bag.keep(new MeshStandardMaterial({ color: "#1f3d2a", emissive: "#2fe36b", emissiveIntensity: 1.4 }));
  const led = new Mesh(bag.keep(new CylinderGeometry(0.0022, 0.0022, 0.002, 14)), lamp);
  led.position.set(0.045, 0.028, 0.0955);
  led.rotation.x = Math.PI / 2;
  g.add(led);

  let strip: { mesh: Mesh; from: number }[] = [];
  return {
    group: g, lamp,
    load(tags: Tag[]) {
      strip = tags.map((t, i) => {
        const m = tagModel(bag, t);
        m.geometry = bag.keep(new PlaneGeometry(TAG.w, TAG.h - 0.0012, 1, 14));
        m.castShadow = false;
        g.add(m);
        return { mesh: m, from: (tags.length - 1 - i) * TAG.h };
      });
      this.feed(0);
      return strip.length * TAG.h;
    },
    /** `out` metres of paper have come out */
    feed(out: number) {
      for (const { mesh, from } of strip) {
        const p = mesh.geometry.getAttribute("position");
        const uv = mesh.geometry.getAttribute("uv");
        for (let i = 0; i < p.count; i++) {
          // the foot of a label comes out first
          const s = out - from - uv.getY(i) * (TAG.h - 0.0012);
          const [y, z] = ribbon(Math.max(-0.004, s));
          p.setXYZ(i, (uv.getX(i) - 0.5) * TAG.w, y + 0.0004, z);
        }
        p.needsUpdate = true;
        mesh.geometry.computeVertexNormals();
        mesh.geometry.computeBoundingSphere();
      }
    },
    clear() {
      strip.forEach((x) => g.remove(x.mesh));
      strip = [];
    },
  };
}

// ---- the ON HOLD cage ----

export const CAGE = { w: 0.92, h: 1.25, d: 0.5, shelf: 0.72 };
/** A locked wire cage for parts nobody may use. Its door faces +z and is hinged on the left. */
export function cageModel(bag: Bag, paint: Paint) {
  const { w, h, d, shelf } = CAGE;
  const g = new Group();
  const b = new Batch(bag);
  const mesh = (to: Batch, wide: number, tall: number, at: Vec, turn: Vec = [0, 0, 0]) => {
    const list: BufferGeometry[] = [];
    const step = 0.05;
    const nx = Math.round(wide / step);
    const ny = Math.round(tall / step);
    for (let i = 1; i < nx; i++) list.push(moved(new BoxGeometry(0.003, tall, 0.003), [-wide / 2 + (i * wide) / nx, 0, 0]));
    for (let i = 1; i < ny; i++) list.push(moved(new BoxGeometry(wide, 0.003, 0.003), [0, -tall / 2 + (i * tall) / ny, 0.003]));
    to.add(paint.zinc, join(list), at, turn);
  };
  const post = 0.03;
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    b.add(paint.red, box(post, h, post, 0.003), [(x * (w - post)) / 2, h / 2 + 0.05, (z * (d - post)) / 2]);
    b.add(paint.rubber, new CylinderGeometry(0.02, 0.024, 0.05, 16), [(x * (w - post)) / 2, 0.025, (z * (d - post)) / 2]);
  }
  for (const y of [0.065, h + 0.035]) {
    for (const z of [-1, 1]) b.add(paint.red, box(w - post, post, post, 0.003), [0, y, (z * (d - post)) / 2]);
    for (const x of [-1, 1]) b.add(paint.red, box(post, post, d - post, 0.003), [(x * (w - post)) / 2, y, 0]);
  }
  const tall = h - 0.06;
  mesh(b, w - post * 2, tall, [0, h / 2 + 0.05, -d / 2 + post / 2]);
  for (const x of [-1, 1]) mesh(b, d - post * 2, tall, [(x * (w - post)) / 2, h / 2 + 0.05, 0], [0, Math.PI / 2, 0]);
  mesh(b, w - post * 2, d - post * 2, [0, h + 0.035, 0], [Math.PI / 2, 0, 0]);
  for (const y of [0.09, shelf]) {
    b.add(paint.rack, box(w - 0.036, 0.004, d - 0.036, 0.001), [0, y, 0]);
    for (const z of [-1, 1]) b.add(paint.rack, box(w - 0.036, 0.026, 0.003, 0.001), [0, y - 0.012, z * (d / 2 - 0.02)]);
  }
  b.into(g);
  const door = new Group();
  door.position.set(-w / 2 + 0.002, 0, d / 2 + 0.016);
  const q = new Batch(bag);
  const [dw, dh] = [w - 0.006, h - 0.02];
  for (const y of [0, 1]) q.add(paint.red, box(dw, 0.026, 0.022, 0.003), [dw / 2, 0.075 + y * (dh - 0.026), 0]);
  for (const x of [0, 1]) q.add(paint.red, box(0.026, dh, 0.022, 0.003), [0.013 + x * (dw - 0.026), 0.062 + dh / 2, 0]);
  mesh(q, dw - 0.05, dh - 0.05, [dw / 2, 0.062 + dh / 2, 0]);
  for (const y of [0.25, 1.05]) q.add(paint.steel, new CylinderGeometry(0.009, 0.009, 0.07, 14), [0, y, 0.004]);
  // hasp and padlock
  q.add(paint.steel, box(0.05, 0.024, 0.004, 0.001), [dw - 0.012, 0.62, 0.014]).add(paint.steel, new TorusGeometry(0.011, 0.0028, 8, 20, Math.PI), [dw - 0.02, 0.607, 0.024]);
  q.add(bag.keep(new MeshStandardMaterial({ color: "#b98a2f", metalness: 0.9, roughness: 0.35 })), box(0.036, 0.03, 0.014, 0.003), [dw - 0.02, 0.59, 0.024]).add(paint.black, box(0.003, 0.009, 0.001, 0.0004), [dw - 0.02, 0.587, 0.0315]);
  q.into(door);
  const plate2 = sign(bag, 0.5, 0.17, (k, W, H) => {
    k.fillStyle = "#b5161d";
    k.fillRect(0, 0, W, H);
    k.fillStyle = "#fff";
    k.textAlign = "center";
    k.font = `800 ${H * 0.5}px ${SANS}`;
    k.fillText("ON HOLD", W / 2, H * 0.55);
    k.font = `700 ${H * 0.2}px ${SANS}`;
    k.fillText("Do not use. Ask the storekeeper.", W / 2, H * 0.83, W * 0.92);
  }, 2000);
  plate2.position.set(dw / 2, 1.09, 0.0135);
  door.add(plate2);
  g.add(door);
  return { group: g, swing: (k: number) => void (door.rotation.y = -1.9 * k) };
}

/** The red tag that says why something is on hold. It hangs from the front of the tray. */
export function holdTag(bag: Bag, paint: Paint, po: string, lines: string[]) {
  const g = new Group();
  const m = sign(bag, 0.085, 0.12, (k, W, H) => {
    k.fillStyle = "#fdf6f4";
    k.fillRect(0, 0, W, H);
    k.fillStyle = "#b5161d";
    k.fillRect(0, 0, W, H * 0.24);
    k.fillStyle = "#fff";
    k.beginPath();
    k.arc(W / 2, H * 0.045, W * 0.035, 0, 7);
    k.fill();
    say(k, "ON HOLD", W * 0.08, H * 0.19, H * 0.105, 800, "#fff");
    say(k, "From order", W * 0.08, H * 0.32, H * 0.05, 600, "#5a6068");
    say(k, po, W * 0.08, H * 0.42, H * 0.095, 800);
    k.font = `600 ${H * 0.078}px ${PEN}`;
    k.fillStyle = PENBLUE;
    lines.slice(0, 4).forEach((t, i) => k.fillText(t, W * 0.08, H * (0.55 + i * 0.115), W * 0.86));
  }, 5200, { roughness: 0.8 });
  g.add(m);
  new Batch(bag).add(paint.steel, new TorusGeometry(0.007, 0.0008, 6, 20), [0, 0.058, 0.001]).into(g);
  return g;
}
