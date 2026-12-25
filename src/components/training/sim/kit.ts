import {
  BufferAttribute, BufferGeometry, CanvasTexture, Euler, ExtrudeGeometry, LatheGeometry, LinearMipmapLinearFilter, Material, Matrix4, Mesh, NoColorSpace,
  Object3D, Path, Quaternion, RepeatWrapping, Shape, SRGBColorSpace, Vector2, Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { seeded } from "@/lib/training/pick";

// Tools for building the store room out of code: no downloaded models or pictures, so nothing to licence or wait for.

export type Vec = [number, number, number];

/** Every texture and shape made for one room, so the room can hand it all back when it closes. */
export class Bag {
  private items: { dispose(): void }[] = [];
  keep<T extends { dispose(): void }>(x: T) {
    this.items.push(x);
    return x;
  }
  dispose() {
    this.items.forEach((i) => i.dispose());
    this.items = [];
  }
}

// ---- shapes ----

/** Texture placed by size in metres, so one wood or steel picture has the same grain on every object. */
export function metreUv(g: BufferGeometry) {
  const p = g.getAttribute("position");
  const n = g.getAttribute("normal");
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const [ax, ay, az] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
    const [u, v] = ay > ax && ay > az ? [p.getX(i), p.getZ(i)] : ax > az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)];
    uv.set([u, v], i * 2);
  }
  g.setAttribute("uv", new BufferAttribute(uv, 2));
  return g;
}

/** A box with softly broken edges. Real edges always catch a little light. */
export const box = (w: number, h: number, d: number, r = 0.004) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01));

/** A turned shape around the y axis from [radius, height] points. */
export const turned = (pts: [number, number][], seg = 48) => new LatheGeometry(pts.map(([x, y]) => new Vector2(x, y)), seg);

/** A flat outline given thickness, with holes and a small bevel. It lies in x/y and is centred on z. */
export function plate(outline: [number, number][], thick: number, holes: { x: number; y: number; r: number }[] = [], bevel = 0.0008) {
  const s = new Shape(outline.map(([x, y]) => new Vector2(x, y)));
  for (const h of holes) s.holes.push(new Path().absarc(h.x, h.y, h.r, 0, Math.PI * 2, true) as Path);
  const g = new ExtrudeGeometry(s, { depth: Math.max(thick - bevel * 2, 0.0001), bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 20 });
  g.translate(0, 0, -(thick - bevel * 2) / 2);
  return g;
}

const plain = (g: BufferGeometry) => {
  const out = g.index ? g.toNonIndexed() : g.clone();
  for (const k of Object.keys(out.attributes)) if (!["position", "normal", "uv"].includes(k)) out.deleteAttribute(k);
  out.morphAttributes = {};
  out.clearGroups();
  return out;
};
export function join(list: BufferGeometry[]) {
  const g = mergeGeometries(list.map(plain));
  if (!g) throw new Error("Shapes could not be joined");
  return g;
}

const M = new Matrix4();
const place = (at: Vec, turn: Vec = [0, 0, 0], scale: number | Vec = 1) =>
  M.compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), Array.isArray(scale) ? new Vector3(...scale) : new Vector3(scale, scale, scale));
export const moved = (g: BufferGeometry, at: Vec, turn?: Vec, scale?: number | Vec) => plain(g).applyMatrix4(place(at, turn, scale));

/** Collects still objects and draws all that share a material in one go. */
export class Batch {
  private parts = new Map<Material, BufferGeometry[]>();
  constructor(private bag: Bag) {}
  add(mat: Material, g: BufferGeometry, at: Vec = [0, 0, 0], turn?: Vec, scale?: number | Vec) {
    const m = moved(g, at, turn, scale);
    if (mat.userData.metres) metreUv(m);
    (this.parts.get(mat) ?? this.parts.set(mat, []).get(mat)!).push(m);
    return this;
  }
  into(parent: Object3D, shadow = true) {
    for (const [mat, list] of this.parts) {
      const mesh = new Mesh(this.bag.keep(join(list)), mat);
      mesh.castShadow = shadow && !mat.transparent && !mat.userData.glow;
      mesh.receiveShadow = !mat.userData.glow;
      parent.add(mesh);
      list.forEach((g) => g.dispose());
    }
    this.parts.clear();
  }
}

// ---- pictures ----

export type Ink = CanvasRenderingContext2D;
export function canvas(w: number, h: number, draw: (g: Ink) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d", { willReadFrequently: false })!);
  return c;
}
export function texture(bag: Bag, c: HTMLCanvasElement, o: { data?: boolean; repeat?: [number, number] } = {}) {
  const t = bag.keep(new CanvasTexture(c));
  t.colorSpace = o.data ? NoColorSpace : SRGBColorSpace;
  t.anisotropy = 8;
  t.minFilter = LinearMipmapLinearFilter;
  if (o.repeat) {
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(...o.repeat);
  }
  return t;
}

/** Cloudy noise from 0 to 1 that repeats at its edges, `octaves` layers deep. */
export function clouds(size: number, cells: number, octaves: number, seed: number) {
  const out = new Float32Array(size * size);
  const r = seeded(seed);
  let total = 0;
  for (let o = 0, amp = 1, n = cells; o < octaves; o++, amp *= 0.5, n *= 2) {
    const grid = Float32Array.from({ length: n * n }, r);
    total += amp;
    const ease = (t: number) => t * t * (3 - 2 * t);
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * n;
      const y0 = Math.floor(fy);
      const ty = ease(fy - y0);
      const a = (y0 % n) * n;
      const b = ((y0 + 1) % n) * n;
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * n;
        const x0 = Math.floor(fx);
        const tx = ease(fx - x0);
        const x1 = (x0 + 1) % n;
        const top = grid[a + x0] + (grid[a + x1] - grid[a + x0]) * tx;
        const low = grid[b + x0] + (grid[b + x1] - grid[b + x0]) * tx;
        out[y * size + x] += (top + (low - top) * ty) * amp;
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

/** Colours a canvas pixel by pixel. `at` gives red, green and blue from 0 to 255. */
export const pixels = (size: number, at: (i: number, x: number, y: number) => [number, number, number]) =>
  canvas(size, size, (g) => {
    const img = g.createImageData(size, size);
    for (let y = 0, i = 0; y < size; y++)
      for (let x = 0; x < size; x++, i++) {
        const [r, gr, b] = at(i, x, y);
        img.data.set([r, gr, b, 255], i * 4);
      }
    g.putImageData(img, 0, 0);
  });
export const grey = (v: number): [number, number, number] => [v, v, v];

/** Something that looks like a Code 128 bar code. */
export function bars(g: Ink, x: number, y: number, w: number, h: number, seed: number) {
  const r = seeded(seed);
  g.fillStyle = "#111";
  const unit = w / 95;
  for (let at = 0; at < 95; ) {
    const bar = 1 + Math.floor(r() * 3);
    g.fillRect(x + at * unit, y, bar * unit, h);
    at += bar + 1 + Math.floor(r() * 3);
  }
}
