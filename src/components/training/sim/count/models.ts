import { BoxGeometry, BufferAttribute, DoubleSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry, Vector3, type BufferGeometry, type Material } from "three";
import { bars, Batch, box, canvas, texture, type Bag, type Ink } from "../kit";
import { drawQr, sign } from "../models";
import type { Paint } from "../paint";
import { PEN } from "../props";
import { bearing } from "@/lib/training/pick";
import { seeded } from "@/lib/training/sim";
import type { Case } from "@/lib/training/count";
import { fmtDate } from "@/lib/utils";

// Cardboard boxes that can be opened and looked into, the small cartons inside them, and a handwritten slip.

const SANS = "Arial, Helvetica, sans-serif";
const MM = 0.001;
const WALL = 0.0022;

/** A carton with one bearing: side and thickness in metres. */
export const cartonSize = (code: string) => {
  const b = bearing(code);
  return { s: (b.outer + 4) * MM, h: (b.width + 4) * MM };
};
/** A box holds its cartons on their edge, in two rows or in one. */
export function caseSize(c: Pick<Case, "code" | "pcs" | "half">) {
  const { s, h } = cartonSize(c.code);
  const rows = c.half ? c.pcs : c.pcs / 2;
  return { w: s * (c.half ? 1 : 2) + 0.007, h: s + 0.005, d: rows * h + 0.0075, rows };
}

/** Everything the boxes share, so ten boxes cost ten labels and nothing more. */
export function makeStock(bag: Bag, paint: Paint) {
  const base = paint.cardboard.map!.image as HTMLCanvasElement;
  /** small boxes show a finer, browner card than the big cartons, or the grain would read as wood */
  const fill = (k: Ink, W: number, H: number, dark = 0.26) => {
    for (let x = 0; x < W; x += 170) for (let y = 0; y < H; y += 170) k.drawImage(base, x, y, 170, 170);
    k.fillStyle = `rgba(122,78,36,${dark})`;
    k.fillRect(0, 0, W, H);
  };
  const std = (draw: (k: Ink) => void, W: number, H: number, roughness: number, extra = {}) => bag.keep(new MeshStandardMaterial({ roughness, map: texture(bag, canvas(W, H, draw)), ...extra }));
  const card = std((k) => fill(k, 256, 256), 256, 256, 0.92);
  const inside = std((k) => fill(k, 256, 256, 0.42), 256, 256, 0.95);
  const tape = std((k) => {
    k.fillStyle = "#b98f57";
    k.fillRect(0, 0, 64, 128);
    for (let i = 0; i < 16; i++) {
      k.fillStyle = `rgba(255,244,214,${0.04 + (i % 3) * 0.05})`;
      k.fillRect(0, (i * 37) % 128, 64, 1 + (i % 4));
    }
  }, 64, 128, 0.32);

  const cache = new Map<string, Material>();
  const once = (key: string, make: () => Material) => cache.get(key) ?? cache.set(key, make()).get(key)!;

  /** the printed side of a box: code, arrows up, and the glass */
  const side = (code: string) => once(`side${code}`, () => std((k) => {
    const [W, H] = [640, 330];
    fill(k, W, H);
    k.fillStyle = k.strokeStyle = "rgba(38,24,12,0.82)";
    k.font = `800 74px ${SANS}`;
    k.fillText(code, 34, 118, 400);
    k.font = `700 30px ${SANS}`;
    k.fillText("BALL BEARINGS", 36, 168);
    k.fillText("KEEP DRY", 36, 208);
    k.lineWidth = 6;
    for (const x of [500, 572]) {
      k.beginPath();
      k.moveTo(x, 78); k.lineTo(x - 24, 116); k.lineTo(x - 9, 116); k.lineTo(x - 9, 180); k.lineTo(x + 9, 180); k.lineTo(x + 9, 116); k.lineTo(x + 24, 116);
      k.fill();
    }
    k.fillRect(474, 192, 124, 7);
    // handling marks along the edges
    const r = seeded(code.length * 31 + code.charCodeAt(1));
    for (let i = 0; i < 26; i++) {
      k.fillStyle = r() < 0.5 ? `rgba(236,208,164,${r() * 0.4})` : `rgba(50,30,12,${r() * 0.25})`;
      k.fillRect(r() * W, r() < 0.5 ? r() * 14 : H - r() * 14, 10 + r() * 60, 1 + r() * 4);
    }
  }, 640, 330, 0.9));

  const stain = (k: Ink, W: number, H: number) => {
    for (let i = 0; i < 9; i++) {
      const [x, y, r] = [W * (0.66 + Math.sin(i * 2.1) * 0.32), H * (0.7 + Math.cos(i * 1.7) * 0.28), Math.min(W, H) * (0.13 + (i % 3) * 0.09)];
      const s = k.createRadialGradient(x, y, r * 0.2, x, y, r);
      s.addColorStop(0, "rgba(58,34,14,0.34)");
      s.addColorStop(0.86, "rgba(58,34,14,0.42)");
      s.addColorStop(0.95, "rgba(38,20,8,0.62)");
      s.addColorStop(1, "rgba(58,34,14,0)");
      k.fillStyle = s;
      k.fillRect(0, 0, W, H);
    }
  };

  /** the top: seam, tape, and the label with everything a counter needs */
  const lid = (c: Case, px: number) => {
    const z = caseSize(c);
    const [W, H] = [Math.round(z.w * 1000 * px), Math.round(z.d * 1000 * px)];
    return std((k) => {
      fill(k, W, H);
      const band = Math.min(W * 0.42, 34 * px);
      k.fillStyle = "rgba(206,170,112,0.62)";
      k.fillRect(W / 2 - band / 2, 0, band, H);
      k.fillStyle = "rgba(255,255,255,0.2)";
      k.fillRect(W / 2 - band / 2, 0, 3, H);
      k.fillStyle = "rgba(70,45,22,0.5)";
      k.fillRect(W / 2 - 1.5, 0, 3, H);
      const [x, y, w, h] = [5 * px, 9 * px, W - 10 * px, H - 18 * px];
      const u = w / 100; // the label is laid out as 100 wide
      const v = h / 100;
      k.fillStyle = "#fbfbf9";
      k.fillRect(x, y, w, h);
      k.fillStyle = "#14181c";
      k.textBaseline = "top";
      const say = (text: string, tx: number, ty: number, size: number, bold = 800, max = 92) => {
        k.font = `${bold} ${size * v}px ${SANS}`;
        k.fillText(text, x + tx * u, y + ty * v, max * u);
      };
      say(c.id, 5, 4, 13);
      k.fillRect(x + 5 * u, y + 19 * v, 90 * u, Math.max(2, v * 0.7));
      say("Ball bearing", 5, 22.5, 5, 600);
      say(c.code, 5, 28.5, 14);
      say("Received", 5, 45, 5, 600);
      say(fmtDate(c.received), 5, 51, 8.5);
      say("Pieces in box", 5, 63, 5, 600);
      say(String(c.pcs), 5, 69, 20, 800, 40);
      const q = Math.min(38 * u, 31 * v);
      drawQr(k, c.id, x + w - q - 4 * u, y + 59.5 * v, q);
      bars(k, x + 5 * u, y + 91 * v, 90 * u, 5.5 * v, c.pcs * 97);
      if (c.state === "damaged") {
        stain(k, W, H);
        k.fillStyle = "#1a120a";
        k.beginPath();
        k.moveTo(W / 2 - 4, H); k.lineTo(W / 2 - 22, H * 0.87); k.lineTo(W / 2 + 4, H * 0.8); k.lineTo(W / 2 + 22, H * 0.88); k.lineTo(W / 2 + 10, H);
        k.fill();
      }
      if (c.state === "open") {
        // the knife went through tape and label, not quite straight, and left them ragged
        const r = seeded(c.pcs * 7);
        k.fillStyle = "#e9e2d2";
        k.beginPath();
        k.moveTo(W / 2 - 5, 0);
        for (let i = 0; i <= 40; i++) k.lineTo(W / 2 - 3 - r() * 7, (H * i) / 40);
        for (let i = 40; i >= 0; i--) k.lineTo(W / 2 + 3 + r() * 7, (H * i) / 40);
        k.fill();
        k.fillStyle = "#1c130a";
        k.fillRect(W / 2 - 2.5, 0, 5, H);
      }
    }, W, H, 0.72);
  };

  // ---- the small carton: one picture with the face on top and the edge below it
  const small = (code: string) => once(`carton${code}`, () => std((k) => {
    const b = bearing(code);
    k.fillStyle = "#f4f5f3";
    k.fillRect(0, 0, 512, 704);
    k.fillStyle = "#0d5a8a";
    k.fillRect(0, 0, 512, 130);
    k.fillStyle = "#fff";
    k.font = `800 54px ${SANS}`;
    k.fillText("BALL BEARING", 26, 86);
    k.fillStyle = "#14181c";
    k.font = `800 92px ${SANS}`;
    k.fillText(code, 26, 252, 460);
    k.font = `600 38px ${SANS}`;
    k.fillText(`${b.bore} x ${b.outer} x ${b.width} mm`, 26, 316);
    bars(k, 26, 370, 330, 100, b.outer);
    k.fillStyle = "#0d5a8a";
    k.fillRect(0, 512, 512, 46);
    k.fillStyle = "#14181c";
    k.font = `800 84px ${SANS}`;
    k.fillText(code, 26, 658, 460);
    // folded edges are a little grey, so cartons side by side stay apart
    k.strokeStyle = "rgba(60,66,72,0.55)";
    k.lineWidth = 9;
    k.strokeRect(0, 0, 512, 512);
    k.lineWidth = 12;
    k.strokeRect(0, 512, 512, 192);
  }, 512, 704, 0.45));
  const shapes = new Map<string, BufferGeometry>();
  const cartonShape = (code: string) => {
    const had = shapes.get(code);
    if (had) return had;
    const { s, h } = cartonSize(code);
    const g = bag.keep(new BoxGeometry(s - 0.0006, h - 0.0006, s - 0.0006));
    const uv = g.getAttribute("uv");
    const cut = 1 - 512 / 704;
    for (let i = 0; i < uv.count; i++) uv.setY(i, Math.floor(i / 4) === 2 || Math.floor(i / 4) === 3 ? cut + uv.getY(i) * (1 - cut) : uv.getY(i) * cut);
    shapes.set(code, g);
    return g;
  };
  const carton = (code: string) => {
    const m = new Mesh(cartonShape(code), small(code));
    m.castShadow = m.receiveShadow = true;
    return m;
  };

  /** The cartons left in an opened box: whole at the back, taken from the front of one row. */
  const contents = (c: Case, to: Group) => {
    const z = caseSize(c);
    const { s, h } = cartonSize(c.code);
    const r = seeded(c.pcs * 13 + c.inside);
    const b = new Batch(bag);
    const cols = c.half ? 1 : 2;
    const gone = c.pcs - c.inside;
    for (let col = 0; col < cols; col++) {
      // the right row was used first, and what does not fit in one row came out of the other
      const out = cols === 1 ? gone : col === 1 ? Math.min(gone, z.rows - 1) : Math.max(0, gone - z.rows + 1);
      const left = z.rows - out;
      for (let i = 0; i < left; i++) {
        const tip = out && i === left - 1 ? 0.2 : (r() - 0.5) * 0.02;
        b.add(small(c.code), cartonShape(c.code).clone(), [cols === 1 ? 0 : (col - 0.5) * (s + 0.0006), WALL + s / 2 + 0.0003 - (tip > 0.1 ? 0.0002 : 0), -z.d / 2 + WALL + 0.0014 + h * (i + 0.5) + (tip > 0.1 ? s * 0.1 : 0)], [-Math.PI / 2 + tip, 0, (r() - 0.5) * 0.012]);
      }
    }
    b.into(to);
  };

  /** One box of bearings. `set` moves its lid from closed (0) to wide open (1); only an opened box has a lid that moves. */
  function boxOf(c: Case, px = 8): { object: Group; set?: (k: number) => void } {
    const z = caseSize(c);
    const object = new Group();
    object.name = c.id;
    const top = px < 5 ? once(`lid${c.code}${c.pcs}`, () => lid(c, px)) : lid(c, px);
    const print = side(c.code);
    const shade = (m: Mesh) => {
      m.castShadow = m.receiveShadow = true;
      object.add(m);
      return m;
    };
    if (c.state !== "open") {
      const bad = c.state === "damaged";
      const g = bag.keep(bad ? new BoxGeometry(z.w, z.h, z.d, 22, 12, 22) : box(z.w, z.h, z.d, 0.0014));
      let walls: Material = print;
      if (bad) {
        crush(g, z);
        walls = std((k) => {
          k.drawImage((print as MeshStandardMaterial).map!.image as HTMLCanvasElement, 0, 0);
          stain(k, 640, 330);
        }, 640, 330, 0.75);
      }
      shade(new Mesh(g, [walls, walls, top, card, walls, c.stand ? card : walls])).position.y = z.h / 2;
      if (!bad)
        for (const k of [-1, 1]) {
          const t = shade(new Mesh(bag.keep(new PlaneGeometry(Math.min(z.w * 0.42, 0.034), 0.022)), tape));
          t.position.set(0, z.h - 0.0112, k * (z.d / 2 + 0.0003));
          t.rotation.y = k === 1 ? 0 : Math.PI;
          t.castShadow = false;
        }
      return { object };
    }
    // ---- an opened box: real walls, four flaps on their folds, and the cartons that are left
    const b = new Batch(bag);
    b.add(card, box(z.w, WALL, z.d, 0.0005), [0, WALL / 2, 0]).add(inside, new PlaneGeometry(z.w - 0.004, z.d - 0.004), [0, WALL + 0.0002, 0], [-Math.PI / 2, 0, 0]);
    for (const k of [-1, 1]) {
      b.add(card, box(WALL, z.h, z.d, 0.0005), [k * (z.w / 2 - WALL / 2), z.h / 2, 0]).add(card, box(z.w, z.h, WALL, 0.0005), [0, z.h / 2, k * (z.d / 2 - WALL / 2)]);
      b.add(print, new PlaneGeometry(z.d - 0.001, z.h - 0.001), [k * (z.w / 2 + 0.0002), z.h / 2, 0], [0, (k * Math.PI) / 2, 0]);
      b.add(print, new PlaneGeometry(z.w - 0.001, z.h - 0.001), [0, z.h / 2, k * (z.d / 2 + 0.0002)], [0, k === 1 ? 0 : Math.PI, 0]);
      b.add(inside, new PlaneGeometry(z.d - 0.005, z.h - 0.001), [k * (z.w / 2 - WALL - 0.0002), z.h / 2, 0], [0, (-k * Math.PI) / 2, 0]);
      b.add(inside, new PlaneGeometry(z.w - 0.005, z.h - 0.001), [0, z.h / 2, k * (z.d / 2 - WALL - 0.0002)], [0, k === 1 ? Math.PI : 0, 0]);
    }
    b.into(object);
    contents(c, object);
    const long: Group[] = [];
    const short: Group[] = [];
    const deep = Math.min(z.w / 2, z.d / 2) - 0.0006;
    for (const k of [-1, 1]) {
      const half = new BoxGeometry(z.w / 2 - 0.0008, 0.0018, z.d - 0.0008);
      const uv = half.getAttribute("uv");
      for (let i = 8; i < 12; i++) uv.setX(i, uv.getX(i) / 2 + (k === 1 ? 0.5 : 0));
      const f = new Group();
      f.position.set(k * (z.w / 2), z.h + 0.0012, 0);
      const m = new Mesh(bag.keep(half), [card, card, top, inside, card, card]);
      m.position.x = (-k * z.w) / 4;
      f.add(m);
      long.push(f);
      const e = new Group();
      e.position.set(0, z.h - 0.0008, k * (z.d / 2));
      const n = new Mesh(bag.keep(new BoxGeometry(z.w - 0.006, 0.0018, deep)), card);
      n.position.z = (-k * deep) / 2;
      e.add(n);
      short.push(e);
      for (const x of [m, n]) x.castShadow = x.receiveShadow = true;
      object.add(f, e);
    }
    const part = (k: number, from: number, to: number) => Math.min(1, Math.max(0, (k - from) / (to - from)));
    const set = (k: number) => {
      const [a, d] = [part(k, 0, 0.65), part(k, 0.35, 1)];
      long.forEach((f, i) => (f.rotation.z = (i ? -1 : 1) * (0.12 + (i ? 0.05 : 0) + a * 3.5)));
      short.forEach((f, i) => (f.rotation.x = (i ? 1 : -1) * (0.01 + d * 3.75)));
    };
    set(0);
    return { object, set };
  }

  return { boxOf, carton };
}

/** Crushed at the front right corner, dented on one side, and the top hangs through where the card got wet. */
function crush(g: BufferGeometry, z: { w: number; h: number; d: number }) {
  const p = g.getAttribute("position") as BufferAttribute;
  const v = new Vector3();
  const corner = new Vector3(z.w / 2, z.h / 2, z.d / 2);
  const dent = new Vector3(-z.w / 2, z.h * 0.2, -z.d * 0.15);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const near = Math.max(0, 1 - v.distanceTo(corner) / 0.056);
    const side = Math.max(0, 1 - v.distanceTo(dent) / 0.034);
    const wave = Math.sin(v.x * 190) * Math.cos(v.z * 150);
    if (v.y > 0) v.y -= 0.0045 * Math.cos((v.x / z.w) * Math.PI) * Math.cos((v.z / z.d) * Math.PI);
    v.x -= near * near * 0.019 + near * wave * 0.003 - side * side * 0.009;
    v.y -= near * near * 0.024 - near * wave * 0.004;
    v.z -= near * near * 0.018;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
}

/** A torn note from a pad, with a bend in it. It lies flat with its top away from the reader. */
export function slipModel(bag: Bag, lines: string[]) {
  const [w, h] = [0.074, 0.058];
  const g = new PlaneGeometry(w, h, 14, 8);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) p.setZ(i, 0.0035 * (p.getX(i) / (w / 2)) ** 2 + (p.getY(i) > 0 ? 0.002 * (p.getY(i) / (h / 2)) ** 2 : 0));
  g.computeVertexNormals();
  g.rotateX(-Math.PI / 2);
  const [W, H] = [1036, 812];
  const map = texture(bag, canvas(W, H, (k) => {
    k.fillStyle = "#fbeea2";
    k.fillRect(0, 0, W, H);
    k.fillStyle = "rgba(120,150,190,0.45)";
    for (let y = 210; y < H - 40; y += 128) k.fillRect(40, y, W - 80, 3);
    k.fillStyle = "rgba(90,70,20,0.14)";
    k.fillRect(0, 0, W, 46);
    k.fillStyle = "#1c2f7a";
    lines.forEach((t, i) => {
      k.save();
      k.translate(64, 200 + i * 128 * 1.5);
      k.rotate(-0.012 + i * 0.008);
      k.font = `600 ${i === 0 ? 116 : 88}px ${PEN}`;
      k.fillText(t, 0, 0, W - 120);
      k.restore();
    });
    // a thumb with oil on it
    const s = k.createRadialGradient(W * 0.9, H * 0.86, 10, W * 0.9, H * 0.86, 90);
    s.addColorStop(0, "rgba(50,44,30,0.35)");
    s.addColorStop(1, "rgba(50,44,30,0)");
    k.fillStyle = s;
    k.fillRect(0, 0, W, H);
  }));
  const m = new Mesh(bag.keep(g), bag.keep(new MeshStandardMaterial({ map, roughness: 0.9, side: DoubleSide })));
  m.castShadow = m.receiveShadow = true;
  const o = new Group();
  o.add(m);
  return o;
}

/** A small green tag clipped on the rim of a bin that has been counted. */
export function tagModel(bag: Bag, paint: Paint) {
  const g = new Group();
  new Batch(bag).add(paint.green, box(0.05, 0.03, 0.0022, 0.001)).add(paint.steel, box(0.016, 0.012, 0.007, 0.0015), [0, -0.016, -0.001]).into(g);
  const face = sign(bag, 0.047, 0.027, (k, W, H) => {
    k.fillStyle = "#1f8a4c";
    k.fillRect(0, 0, W, H);
    k.fillStyle = "#fff";
    k.textAlign = "center";
    k.textBaseline = "middle";
    k.font = `800 ${H * 0.34}px ${SANS}`;
    k.fillText("COUNTED", W / 2, H / 2, W * 0.88);
  }, 6000);
  face.position.z = 0.0013;
  g.add(face);
  return g;
}
