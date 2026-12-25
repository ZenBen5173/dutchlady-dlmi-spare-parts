import { BoxGeometry, BufferAttribute, CatmullRomCurve3, CylinderGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SphereGeometry, TorusGeometry, TubeGeometry, Vector3, type BufferGeometry, type Material } from "three";
import qrcode from "qrcode-generator";
import { Bag, Batch, box, box as rounded, canvas, bars, join, moved, plate, texture, turned, type Ink, type Vec } from "./kit";
import type { Paint } from "./paint";
import type { Bearing, StockBox } from "@/lib/training/pick";
import { seeded } from "@/lib/training/sim";
import { fmtDate } from "@/lib/utils";

const MM = 0.001;
const SANS = "Arial, Helvetica, sans-serif";

export function drawQr(g: Ink, text: string, x: number, y: number, size: number) {
  const q = qrcode(0, "M");
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  g.fillStyle = "#fff";
  g.fillRect(x, y, size, size);
  g.fillStyle = "#101214";
  const u = size / (n + 4);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) g.fillRect(x + (c + 2) * u, y + (r + 2) * u, u + 0.4, u + 0.4);
}

/** A flat printed sign or label facing +z. */
export function sign(bag: Bag, w: number, h: number, draw: (g: Ink, W: number, H: number) => void, px = 1400, o: { roughness?: number; glow?: number } = {}) {
  const [W, H] = [Math.round(w * px), Math.round(h * px)];
  const map = texture(bag, canvas(W, H, (g) => draw(g, W, H)));
  const mat = bag.keep(new MeshStandardMaterial({ map, roughness: o.roughness ?? 0.55, ...(o.glow ? { emissive: 0xffffff, emissiveMap: map, emissiveIntensity: o.glow } : {}) }));
  const m = new Mesh(bag.keep(new PlaneGeometry(w, h)), mat);
  m.receiveShadow = true;
  return m;
}

/**
 * A ball bearing at its true size, lying flat with its hole along y. Rings are turned with broken edges, the seal sits
 * a little below them and carries the code. `worn`: rusty, with the second digit rubbed away.
 */
export function bearingModel(bag: Bag, paint: Paint, b: Bearing, worn = false) {
  const [d, D, w] = [b.bore / 2, b.outer / 2, b.width / 2];
  const c = 0.9;
  const inner = d + (D - d) * 0.27;
  const outer = D - (D - d) * 0.2;
  const ring = (a: number, z: number) => turned([[a, w - c], [a + c * 0.3, w - c * 0.3], [a + c, w], [z - 0.35, w], [z, w - 0.35], [z, -w + 0.35], [z - 0.35, -w], [a + c, -w], [a + c * 0.3, -w + c * 0.3], [a, -w + c], [a, w - c]], 96);
  // the outer ring has its big chamfer on the outside, so it is the same turning, mirrored
  const outside = turned([[outer, w - 0.35], [outer + 0.35, w], [D - c, w], [D - c * 0.3, w - c * 0.3], [D, w - c], [D, -w + c], [D - c * 0.3, -w + c * 0.3], [D - c, -w], [outer + 0.35, -w], [outer, -w + 0.35], [outer, w - 0.35]].reverse() as [number, number][], 128);
  const race = turned([[inner + 0.2, w - 1.5], [inner + 0.2, -w + 1.5]], 64);
  const g = new Group();
  const metal = new Mesh(bag.keep(join([ring(d, inner), outside, race])), worn ? paint.rusty : paint.ground);
  const rubberSeal = b.seal === "2RS";
  const y = w - 0.55;
  const m = (outer - inner) / 2;
  const mid = (outer + inner) / 2;
  const face = turned([[outer, y - 0.5], [outer - 0.3, y], [mid + m * 0.62, y], [mid + m * 0.56, y - 0.22], [mid + m * 0.5, y], [mid - m * 0.45, y], [mid - m * 0.55, y - 0.3], [mid - m * 0.85, y - 0.25], [inner + 0.12, y - 0.55]], 128);
  // the picture lies flat over the whole face, so letters can follow the ring
  const p = face.getAttribute("position");
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) uv.set([p.getX(i) / (2 * D) + 0.5, -p.getZ(i) / (2 * D) + 0.5], i * 2);
  face.setAttribute("uv", new BufferAttribute(uv, 2));
  const P = 1024;
  const arc = (g2: Ink, text: string, r: number, at: number, size: number) => {
    g2.font = `700 ${size}px ${SANS}`;
    g2.textAlign = "center";
    g2.textBaseline = "middle";
    const step = (size * 0.7) / r;
    [...text].forEach((ch, i) => {
      const a = at + (i - (text.length - 1) / 2) * step;
      g2.save();
      g2.translate(P / 2 + Math.sin(a) * r, P / 2 - Math.cos(a) * r);
      g2.rotate(a);
      g2.fillText(ch, 0, 0);
      g2.restore();
    });
  };
  const print = canvas(P, P, (k) => {
    k.fillStyle = rubberSeal ? "#1b1c1e" : "#c6cacd";
    k.fillRect(0, 0, P, P);
    const R = ((mid + m * 0.03) / D) * (P / 2);
    const size = (m / D) * (P / 2) * 0.72;
    k.fillStyle = rubberSeal ? (worn ? "#85878a" : "#b9bcbf") : "#4a4e52";
    arc(k, b.code, R, 0, size);
    arc(k, "PRECISION", R, Math.PI, size * 0.62);
    if (!worn) return;
    // rubbed through: a dull smear over the second digit, scratches and grease
    const a = (1 - (b.code.length - 1) / 2) * ((size * 0.7) / R);
    for (let i = 0; i < 46; i++) {
      const t = a + (Math.random() - 0.5) * 0.085;
      const r = R + (Math.random() - 0.5) * size * 1.25;
      k.fillStyle = `rgba(${30 + Math.random() * 22},${28 + Math.random() * 18},26,0.75)`;
      k.beginPath();
      k.ellipse(P / 2 + Math.sin(t) * r, P / 2 - Math.cos(t) * r, size * 0.2, size * 0.09, t + 0.5, 0, 7);
      k.fill();
    }
    for (let i = 0; i < 130; i++) {
      k.strokeStyle = `rgba(${Math.random() < 0.6 ? "120,116,108" : "12,11,10"},${Math.random() * 0.4})`;
      k.lineWidth = 0.6 + Math.random() * 1.6;
      const t = Math.random() * 6.3;
      k.beginPath();
      k.arc(P / 2, P / 2, R + (Math.random() - 0.5) * size * 2.4, t, t + 0.05 + Math.random() * 0.4);
      k.stroke();
    }
    for (let i = 0; i < 60; i++) {
      const t = 2 + Math.random() * 1.6;
      const r = R + (Math.random() - 0.5) * size * 2;
      k.fillStyle = `rgba(74,48,20,${Math.random() * 0.45})`;
      k.beginPath();
      k.arc(P / 2 + Math.sin(t) * r, P / 2 - Math.cos(t) * r, 2 + Math.random() * 13, 0, 7);
      k.fill();
    }
  });
  const map = texture(bag, print);
  const seal = bag.keep(new MeshStandardMaterial({ map, bumpMap: map, bumpScale: 0.6, roughness: rubberSeal ? (worn ? 0.55 : 0.68) : 0.3, metalness: rubberSeal ? 0 : 0.95 }));
  const top = new Mesh(bag.keep(face), seal);
  const under = new Mesh(top.geometry, seal);
  under.rotation.x = Math.PI;
  g.add(metal, top, under);
  g.scale.setScalar(MM);
  g.traverse((o) => (o.castShadow = o.receiveShadow = true));
  return g;
}

/** A digital caliper. The beam lies along x and the big jaws point down. `set` opens the jaws to a size in mm. */
export function caliperModel(bag: Bag, paint: Paint) {
  const g = new Group();
  const slide = new Group();
  const t = 3.4;
  const still = new Batch(bag);
  const shapeOf = (flip: 1 | -1): [number, number][] =>
    ([[0, 8], [0, -40], [flip * 2.4, -40], [flip * 9, -26], [flip * 11, -8], [flip * 21, -8], [flip * 21, 8]] as [number, number][]);
  const small = (flip: 1 | -1): [number, number][] => [[0, 7], [0, 24], [flip * -0.2, 24], [flip * 6, 15], [flip * 9, 7]];
  const order = (p: [number, number][], flip: number) => (flip === 1 ? p : [...p].reverse());
  still.add(paint.steel, plate([[-21, -8], [168, -8], [168, 8], [-21, 8]], t, [], 0.3));
  still.add(paint.steel, plate(order(shapeOf(-1), -1), t, [], 0.3));
  still.add(paint.steel, plate(order(small(1), 1), t * 0.55, [], 0.2), [0, 0, 0.6]);
  still.into(g);
  const scale = new Mesh(
    bag.keep(new PlaneGeometry(150, 12)),
    bag.keep(new MeshStandardMaterial({
      metalness: 0.8, roughness: 0.35,
      map: texture(bag, canvas(3000, 240, (k) => {
        k.fillStyle = "#c4c8ca";
        k.fillRect(0, 0, 3000, 240);
        k.fillStyle = "#14171a";
        k.font = `600 62px ${SANS}`;
        for (let i = 0; i <= 150; i++) {
          k.fillRect(i * 20 - 1.5, 240 - (i % 10 ? (i % 5 ? 56 : 78) : 108), 3, 120);
          if (i % 10 === 0 && i < 150) k.fillText(String(i), i * 20 + 8, 112);
        }
      })),
    })),
  );
  scale.position.set(76, 0, t / 2 + 0.12);
  g.add(scale);

  const run = new Batch(bag);
  run.add(paint.steel, plate(order(shapeOf(1), 1), t, [], 0.3), [0, 0, 0]);
  run.add(paint.steel, plate(order(small(-1), -1), t * 0.55, [], 0.2), [0, 0, -0.6]);
  run.add(paint.black, box(74, 26, 13, 2.4), [40, 0, 2]);
  run.add(paint.dark, box(60, 2, 9, 0.8), [38, 14, 1]);
  run.add(paint.steel, new CylinderGeometry(6, 6, 5, 40), [66, -14, 0], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 30; i++) run.add(paint.steel, box(0.9, 0.7, 5.2, 0.1), [66 + Math.cos(i * 0.2094) * 6.1, -14 + Math.sin(i * 0.2094) * 6.1, 0], [0, 0, i * 0.2094]);
  run.add(paint.steel, new CylinderGeometry(2.6, 2.6, 5, 24), [30, 16.5, 1]);
  for (const [i, x] of [16, 28, 40].entries()) run.add(i === 0 ? paint.binRed : paint.pale, box(8, 4, 1.4, 0.6), [x, -7.6, 8.9]);
  run.into(slide);
  const face = document.createElement("canvas");
  face.width = 512;
  face.height = 150;
  const map = texture(bag, face);
  const lcd = new Mesh(bag.keep(new PlaneGeometry(46, 13.4)), bag.keep(new MeshStandardMaterial({ map, roughness: 0.25, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.35 })));
  lcd.position.set(32, 3.4, 8.56);
  slide.add(lcd);
  g.add(slide);
  const show = (mm: number) => {
    const k = face.getContext("2d")!;
    k.fillStyle = "#b9c4b2";
    k.fillRect(0, 0, 512, 150);
    k.strokeStyle = "#4a5147";
    k.lineWidth = 6;
    k.strokeRect(3, 3, 506, 144);
    k.fillStyle = "#11150f";
    k.font = "700 118px Consolas, monospace";
    k.textAlign = "right";
    k.fillText(mm.toFixed(2), 420, 116);
    k.font = `700 40px ${SANS}`;
    k.fillText("mm", 494, 112);
    map.needsUpdate = true;
  };
  let last = -1;
  const set = (mm: number) => {
    slide.position.x = mm;
    const v = Math.max(0, Math.round(mm * 100) / 100);
    if (v !== last) show((last = v));
  };
  set(0);
  g.traverse((o) => (o.castShadow = true));
  g.scale.setScalar(MM);
  return { group: g, set };
}

/** The plain sides are the same on every box, so one picture serves them all. */
const cards = new WeakMap<Paint, MeshStandardMaterial>();
function plainCard(bag: Bag, paint: Paint, fill: (k: Ink, W: number, H: number) => void) {
  const made = cards.get(paint) ?? bag.keep(new MeshStandardMaterial({ roughness: 0.92, map: texture(bag, canvas(512, 512, (k) => fill(k, 512, 512))) }));
  cards.set(paint, made);
  return made;
}

export const BOX = { w: 0.062, h: 0.056, d: 0.118 };
/** One delivery box of bearings with its label on top. A damaged one is crushed at a corner, wet and torn open. */
export function stockBoxModel(bag: Bag, paint: Paint, b: StockBox) {
  const { w, h, d } = BOX;
  const geo = b.damaged ? new BoxGeometry(w, h, d, 14, 12, 22) : new BoxGeometry(w, h, d);
  if (b.damaged) {
    const p = geo.getAttribute("position");
    const v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const near = Math.max(0, 1 - v.distanceTo(new Vector3(w / 2, h / 2, d / 2)) / 0.036);
      const wave = Math.sin(v.x * 210) * Math.cos(v.z * 160);
      v.x -= near * near * 0.013 + near * wave * 0.002;
      v.y -= near * near * 0.016 - near * wave * 0.003;
      v.z -= near * near * 0.012;
      // damp card sags
      v.y -= (v.y > 0 ? 1 : 0) * 0.003 * Math.cos((v.x / w) * Math.PI) * Math.cos((v.z / d) * Math.PI);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
  }
  const base = paint.cardboard.map!.image as HTMLCanvasElement;
  // small boxes show a finer, browner card than the big cartons, or the grain would read as wood
  const fill = (k: Ink, W: number, H: number) => {
    for (let x = 0; x < W; x += 170) for (let y = 0; y < H; y += 170) k.drawImage(base, x, y, 170, 170);
    k.fillStyle = "rgba(122,78,36,0.3)";
    k.fillRect(0, 0, W, H);
  };
  const stain = (k: Ink, W: number, H: number) => {
    for (let i = 0; i < 7; i++) {
      const [x, y, r] = [W * (0.62 + Math.sin(i * 2.1) * 0.3), H * (0.7 + Math.cos(i * 1.7) * 0.24), W * (0.12 + (i % 3) * 0.09)];
      const s = k.createRadialGradient(x, y, r * 0.2, x, y, r);
      s.addColorStop(0, "rgba(62,38,16,0.34)");
      s.addColorStop(0.86, "rgba(62,38,16,0.42)");
      s.addColorStop(0.95, "rgba(40,22,8,0.6)");
      s.addColorStop(1, "rgba(62,38,16,0)");
      k.fillStyle = s;
      k.fillRect(0, 0, W, H);
    }
  };
  const side = b.damaged
    ? bag.keep(new MeshStandardMaterial({ roughness: 0.8, map: texture(bag, canvas(512, 512, (k) => { fill(k, 512, 512); stain(k, 512, 512); })) }))
    : plainCard(bag, paint, fill);
  const [W, H] = [620, 1180];
  const top = canvas(W, H, (k) => {
    fill(k, W, H);
    k.fillStyle = "rgba(206,170,112,0.6)";
    k.fillRect(W / 2 - 60, 0, 120, H);
    k.fillStyle = "#fbfbf9";
    k.fillRect(40, 150, W - 80, 800);
    k.fillStyle = "#14181c";
    k.textBaseline = "top";
    k.font = `800 92px ${SANS}`;
    k.fillText(b.id, 72, 180);
    k.fillRect(72, 292, W - 144, 5);
    k.font = `600 34px ${SANS}`;
    k.fillText("Ball bearing", 72, 320);
    k.font = `800 84px ${SANS}`;
    k.fillText(b.code, 72, 362);
    k.font = `600 34px ${SANS}`;
    k.fillText("Received", 72, 486);
    k.font = `800 62px ${SANS}`;
    k.fillText(fmtDate(b.received), 72, 528);
    k.font = `600 34px ${SANS}`;
    k.fillText("Pieces", 72, 640);
    k.font = `800 110px ${SANS}`;
    k.fillText(String(b.pcs), 72, 680);
    drawQr(k, b.id, 300, 640, 250);
    bars(k, 72, 880, W - 144, 46, b.pcs * 97);
    if (b.damaged) {
      stain(k, W, H);
      // the tape has split and the lid gapes
      k.fillStyle = "#1a120a";
      k.beginPath();
      k.moveTo(W / 2 - 6, H);
      k.lineTo(W / 2 - 22, H * 0.86);
      k.lineTo(W / 2 + 4, H * 0.8);
      k.lineTo(W / 2 + 20, H * 0.88);
      k.lineTo(W / 2 + 12, H);
      k.fill();
    }
  });
  const lid = bag.keep(new MeshStandardMaterial({ map: texture(bag, top), roughness: 0.75 }));
  const m = new Mesh(bag.keep(geo), [side, side, lid, side, side, side]);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** The open-front storage bin every part lies in: thin walls, a sloped side, a rolled rim and a stacking lip. */
export const BIN = { w: 0.208, h: 0.165, d: 0.38, lip: 0.082 };
/** `simple` is the same bin without its rounded edges, for the shelves further away. */
export function binShape(simple = false) {
  const box = simple ? (w: number, h: number, d: number) => new BoxGeometry(w, h, d) : rounded;
  const { w, h, d, lip } = BIN;
  const t = 0.0035;
  const side: [number, number][] = [[-d / 2, 0], [d / 2 - 0.012, 0], [d / 2, 0.01], [d / 2, lip], [d / 2 - 0.05, lip], [d / 2 - 0.13, h], [-d / 2, h]];
  const wall = plate(side, t, [], simple ? 0 : 0.0006);
  // the outline is drawn as depth x height; turn it so depth runs along z
  const turn: Vec = [0, -Math.PI / 2, 0];
  const list: BufferGeometry[] = [
    moved(wall, [-w / 2 + t / 2, 0, 0], turn), moved(wall, [w / 2 - t / 2, 0, 0], turn),
    moved(box(w, t, d - 0.01, 0.001), [0, t / 2 + 0.004, 0]),
    moved(box(w, h, t, 0.001), [0, h / 2, -d / 2 + t / 2]),
    moved(box(w, lip, t, 0.001), [0, lip / 2, d / 2 - t / 2]),
    moved(box(w + 0.006, 0.007, 0.009, 0.0025), [0, lip, d / 2 - 0.001]),
    moved(box(w + 0.006, 0.007, 0.009, 0.0025), [0, h, -d / 2 + 0.002]),
  ];
  for (const s of [-1, 1]) {
    list.push(moved(box(0.008, 0.007, d - 0.135, 0.0025), [(s * w) / 2, h, -0.064]));
    list.push(moved(box(0.008, 0.007, 0.117, 0.0025), [(s * w) / 2, (h + lip) / 2, d / 2 - 0.09], [0.803, 0, 0]));
    // ribs that stiffen the wall
    for (const z of [-0.12, -0.04]) list.push(moved(box(0.003, h - 0.02, 0.006, 0.001), [s * (w / 2 + 0.001), h / 2, z]));
  }
  return join(list);
}

/** What lies in the other bins, one joined shape for each kind of stock. */
export function fillShapes(seed: number, simple = false, few = false) {
  const r = seeded(seed);
  const heap = (n: number, make: () => BufferGeometry, layer: number) => {
    const out: BufferGeometry[] = [];
    if (few) n = Math.round(n * 0.4);
    for (let i = 0; i < n; i++) {
      const y = 0.016 + Math.floor((i / n) * layer) * 0.014 + r() * 0.01;
      out.push(moved(make(), [(r() - 0.5) * 0.14, y, (r() - 0.5) * 0.28], [r() * 6.3, r() * 6.3, r() * 6.3], few ? 1.45 : 1));
    }
    return join(out);
  };
  const bolt = join([moved(new CylinderGeometry(0.0075, 0.0075, 0.006, 6, 1, simple), [0, 0.022, 0]), moved(new CylinderGeometry(0.0042, 0.0042, 0.042, simple ? 4 : 10, 1, true), [0, 0, 0])]);
  const packets = join(
    Array.from({ length: 12 }, (_, i) => moved(new BoxGeometry(0.056, 0.048, 0.082), [((i % 3) - 1) * 0.063 + (r() - 0.5) * 0.004, 0.032 + (i > 5 ? 0.049 : 0), (i % 6 < 3 ? -0.09 : 0.0) + (r() - 0.5) * 0.012], [0, (r() - 0.5) * 0.16, 0])),
  );
  const tubes = join(Array.from({ length: 14 }, (_, i) => moved(new CylinderGeometry(0.0165, 0.0165, 0.25, simple ? 7 : 20), [((i % 5) - 2) * 0.036 + (i > 4 && i < 9 ? 0.017 : 0), 0.024 + Math.floor(i / 5) * 0.031, (r() - 0.5) * 0.02], [Math.PI / 2, 0, 0])));
  return {
    bolts: heap(58, () => bolt, 5),
    rings: heap(26, () => new TorusGeometry(0.017 + r() * 0.012, 0.0024, simple ? 3 : 8, simple ? 9 : 26).rotateX(1.2 + r() * 0.5) as BufferGeometry, 4),
    packets,
    tubes,
  };
}

/** A hi-vis vest on its hanger, hanging in soft folds. Front faces +z. */
export function vestModel(bag: Bag, paint: Paint) {
  const g = new Group();
  const [nx, ny] = [72, 60];
  const sheet = (front: boolean) => {
    const geo = new PlaneGeometry(1, 1, nx, ny);
    const p = geo.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) * 2; // -1..1 across
      const v = 0.5 - p.getY(i); // 0 at the shoulder, 1 at the hem
      const half = v < 0.38 ? 0.17 + 0.055 * Math.pow(Math.abs(v / 0.38 - 0.35), 1.4) : 0.205 + (v - 0.38) * 0.06;
      const fold = Math.sin(u * 9 + v * 2) * 0.011 * v + Math.sin(u * 17 - v * 5) * 0.004 * v;
      const round = Math.sqrt(Math.max(0, 1 - u * u)) * (0.035 + v * 0.045);
      const drop = Math.abs(u) * 0.055 * (1 - v);
      let x = u * half;
      // the open neck and the line down the front
      const neck = front ? 0.26 : 0.07;
      const gap = v < neck ? 0.085 * (1 - v / neck) : 0;
      if (Math.abs(x) < gap) x = Math.sign(u || 1) * gap;
      p.setXYZ(i, x, -v * 0.68 - drop, (front ? 1 : -1) * (round + fold));
    }
    // stretched cloth across the neck opening is cut away
    const idx = [...geo.index!.array];
    const keep: number[] = [];
    for (let i = 0; i < idx.length; i += 3) {
      const xs = [0, 1, 2].map((k) => p.getX(idx[i + k]));
      if (!(Math.min(...xs) < -0.004 && Math.max(...xs) > 0.004 && Math.max(...xs) - Math.min(...xs) > 0.014)) keep.push(idx[i], idx[i + 1], idx[i + 2]);
    }
    geo.setIndex(keep);
    geo.computeVertexNormals();
    return geo;
  };
  for (const front of [true, false]) {
    const geo = bag.keep(sheet(front));
    g.add(new Mesh(geo, paint.lime));
    // reflective tape: the same cloth, cut to bands and lifted a hair
    const p = geo.getAttribute("position");
    const tape = geo.clone();
    const idx = [...geo.index!.array];
    tape.setIndex(idx.filter((_, i) => {
      const t = i - (i % 3);
      return [0, 1, 2].every((k) => {
        const [x, y] = [Math.abs(p.getX(idx[t + k])), -p.getY(idx[t + k])];
        return (y > 0.36 && y < 0.42) || (y > 0.5 && y < 0.56) || (x > 0.105 && x < 0.15 && y < 0.38);
      });
    }));
    tape.translate(0, 0, front ? 0.0025 : -0.0025);
    g.add(new Mesh(bag.keep(tape), paint.reflect));
  }
  const wire = (pts: Vec[]) => new TubeGeometry(new CatmullRomCurve3(pts.map((p) => new Vector3(...p)), false, "catmullrom", 0.2), 40, 0.0022, 8);
  const b = new Batch(bag);
  b.add(paint.steel, wire([[-0.19, -0.05, 0], [0, 0.03, 0], [0.19, -0.05, 0]])).add(paint.steel, wire([[0, 0.03, 0], [0, 0.07, 0], [0.018, 0.09, 0], [0, 0.112, 0], [-0.018, 0.1, 0]]));
  b.into(g);
  g.traverse((o) => (o.castShadow = o.receiveShadow = true));
  return g;
}

/** One safety shoe, toe towards +z. Built from cross-sections: sole, toe cap, instep and padded collar. */
export function shoeModel(bag: Bag, paint: Paint) {
  const g = new Group();
  const L = 0.29;
  const width = (t: number) => 0.036 + 0.014 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.62) - (t > 0.86 ? ((t - 0.86) / 0.14) ** 2 * 0.026 : 0) - (t < 0.1 ? ((0.1 - t) / 0.1) ** 2 * 0.012 : 0);
  const height = (t: number) => (t < 0.3 ? 0.098 : t < 0.62 ? 0.098 - ((t - 0.3) / 0.32) ** 0.85 * 0.036 : 0.062 - Math.max(0, (t - 0.84) / 0.16) ** 2 * 0.036);
  const [nu, nv] = [40, 28];
  const loft = new PlaneGeometry(1, 1, nu, nv);
  const p = loft.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const t = p.getX(i) + 0.5;
    const a = (p.getY(i) + 0.5) * Math.PI;
    const [w, h] = [width(t), height(t)];
    const e = 0.72;
    const x = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** e * w;
    const y = Math.sin(a) ** e * h;
    p.setXYZ(i, x * (t < 0.34 ? 1 - (y / h) * 0.22 : 1), 0.022 + y, (t - 0.5) * L);
  }
  loft.computeVertexNormals();
  const upper = new Mesh(bag.keep(loft), paint.leather);
  upper.material = paint.leather;
  const outline: [number, number][] = [];
  for (let i = 0; i <= 30; i++) outline.push([width(i / 30) + 0.004, (i / 30 - 0.5) * (L + 0.008)]);
  for (let i = 30; i >= 0; i--) outline.push([-width(i / 30) - 0.004, (i / 30 - 0.5) * (L + 0.008)]);
  const b = new Batch(bag);
  b.add(paint.rubber, plate(outline, 0.022, [], 0.003), [0, 0.013, 0], [Math.PI / 2, 0, 0], [1, 1, 1]);
  for (let i = 0; i < 11; i++) b.add(paint.rubber, box(0.07, 0.006, 0.012, 0.001), [0, 0.002, -0.12 + i * 0.024]);
  b.add(paint.black, new TorusGeometry(0.031, 0.0085, 12, 40), [0, 0.118, -0.095], [Math.PI / 2, 0, 0], [1, 1.5, 1]);
  b.add(paint.dark, box(0.034, 0.006, 0.09, 0.003), [0, 0.094, 0.01], [0.33, 0, 0]);
  for (let i = 0; i < 5; i++) for (const s of [1, -1]) b.add(paint.lime, new CylinderGeometry(0.0021, 0.0021, 0.052, 8), [0, 0.108 - i * 0.0068, -0.025 + i * 0.017], [0, s * 0.42, Math.PI / 2]);
  b.into(g);
  g.add(upper);
  g.traverse((o) => (o.castShadow = o.receiveShadow = true));
  return g;
}

/** A wall box of blue nitrile gloves, one glove half pulled out. */
export function gloveModel(bag: Bag, paint: Paint) {
  const g = new Group();
  const b = new Batch(bag);
  b.add(paint.steel, box(0.262, 0.135, 0.003, 0.001), [0, 0, -0.046]).add(paint.steel, box(0.262, 0.003, 0.09, 0.001), [0, -0.066, 0]);
  for (const s of [-1, 1]) b.add(paint.steel, box(0.003, 0.09, 0.09, 0.001), [s * 0.13, -0.022, 0]);
  b.add(paint.nitrile, new SphereGeometry(0.022, 24, 16), [0, 0.004, 0.047], [0, 0, 0.3], [1.7, 0.8, 0.55]);
  for (let i = 0; i < 4; i++) b.add(paint.nitrile, new SphereGeometry(0.0075, 14, 10), [-0.016 + i * 0.011, -0.022 - (i % 2) * 0.006, 0.058], [0.4, 0, (i - 1.5) * 0.18], [0.85, 2.7, 0.7]);
  b.into(g);
  const front = sign(bag, 0.25, 0.125, (k, W, H) => {
    k.fillStyle = "#1d58b0";
    k.fillRect(0, 0, W, H);
    k.fillStyle = "#fff";
    k.font = `800 ${H * 0.17}px ${SANS}`;
    k.fillText("NITRILE GLOVES", W * 0.05, H * 0.22);
    k.font = `600 ${H * 0.1}px ${SANS}`;
    k.fillText("Powder free · 100 pcs", W * 0.05, H * 0.36);
    k.font = `800 ${H * 0.3}px ${SANS}`;
    k.fillText("L", W * 0.87, H * 0.93);
    k.fillStyle = "#0c1a30";
    k.beginPath();
    k.ellipse(W / 2, H * 0.55, W * 0.2, H * 0.14, 0, 0, 7);
    k.fill();
  }, 2600);
  front.position.z = 0.041;
  const body = new Mesh(bag.keep(box(0.25, 0.125, 0.082, 0.002)), paint.nitrile);
  body.position.z = -0.001;
  g.add(body, front);
  g.traverse((o) => (o.castShadow = o.receiveShadow = true));
  return g;
}

/** One new bearing in its own small printed carton, as it goes to the fitter. */
export function cartonModel(bag: Bag, b: Bearing) {
  const s = (b.outer + 4) * MM;
  const h = (b.width + 4) * MM;
  const face = (side: boolean): Material =>
    bag.keep(new MeshStandardMaterial({
      roughness: 0.45,
      map: texture(bag, canvas(512, side ? 170 : 512, (k) => {
        const H = side ? 170 : 512;
        k.fillStyle = "#f4f5f3";
        k.fillRect(0, 0, 512, H);
        k.fillStyle = "#0d5a8a";
        k.fillRect(0, 0, 512, side ? 40 : 130);
        k.fillStyle = "#fff";
        k.font = `800 ${side ? 28 : 54}px ${SANS}`;
        k.fillText("BALL BEARING", 26, side ? 31 : 86);
        k.fillStyle = "#14181c";
        k.font = `800 ${side ? 66 : 92}px ${SANS}`;
        k.fillText(b.code, 26, side ? 112 : 252);
        if (side) return;
        k.font = `600 38px ${SANS}`;
        k.fillText(`${b.bore} x ${b.outer} x ${b.width} mm`, 26, 316);
        bars(k, 26, 370, 330, 100, b.outer);
      })),
    }));
  const [t, e] = [face(false), face(true)];
  const m = new Mesh(bag.keep(new BoxGeometry(s, h, s)), [e, e, t, t, e, e]);
  m.castShadow = m.receiveShadow = true;
  return { mesh: m, h };
}
