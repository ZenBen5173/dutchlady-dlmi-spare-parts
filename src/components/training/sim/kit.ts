import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Euler, ExtrudeGeometry, LatheGeometry, LinearMipmapLinearFilter, Material, Matrix4, Mesh, NoColorSpace,
  Object3D, Path, Quaternion, RepeatWrapping, Shape, SRGBColorSpace, Vector2, Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { seeded } from "../../../lib/training/sim";
import { tier } from "./tier";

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

// The directions and picture places of a rounded box are the same for every size, so they are worked out once.
const FACES: [number, number, boolean, boolean][] = [[2, 1, false, true], [2, 1, true, true], [0, 2, true, false], [0, 2, true, true], [0, 1, true, true], [0, 1, false, true]];
function pattern(steps: number) {
  const n = steps * 2 + 1;
  const p = new BoxGeometry(1, 1, 1, n, n, n).toNonIndexed().getAttribute("position").array;
  const normal = new Float32Array(p.length);
  const side = new Float32Array(p.length);
  /** how far around the edge a corner lies, for both directions of the picture */
  const round = new Float32Array((p.length / 3) * 2);
  const v = new Vector3();
  for (let i = 0; i < p.length; i += 3) {
    v.fromArray(p, i);
    v.set(v.x - (Math.sign(v.x) * 0.5) / n, v.y - (Math.sign(v.y) * 0.5) / n, v.z - (Math.sign(v.z) * 0.5) / n).normalize();
    const dir = [v.x, v.y, v.z];
    for (let k = 0; k < 3; k++) {
      normal[i + k] = dir[k];
      side[i + k] = Math.sign(p[i + k]);
    }
    const face = Math.floor(i / (p.length / 6));
    const out = Math.abs(dir[face >> 1]);
    for (const j of [0, 1]) round[(i / 3) * 2 + j] = 1 - Math.atan2(Math.abs(dir[FACES[face][j] as number]), out) / (Math.PI / 4);
  }
  return { normal, side, round };
}
const patterns = new Map<number, ReturnType<typeof pattern>>();

/**
 * A box with softly broken edges. Real edges always catch a little light. The same shape as three's RoundedBoxGeometry,
 * made many times faster; edges too fine to see get half the steps.
 */
export function box(w: number, h: number, d: number, r = 0.004) {
  const R = Math.min(r, w / 2.01, h / 2.01, d / 2.01);
  const steps = R <= 0.0015 || tier.light ? 1 : 2;
  const { normal, side, round } = patterns.get(steps) ?? patterns.set(steps, pattern(steps)).get(steps)!;
  const size = [w, h, d];
  const pos = new Float32Array(normal.length);
  const uv = new Float32Array(round.length);
  for (let i = 0; i < pos.length; i++) pos[i] = (size[i % 3] / 2 - R) * side[i] + normal[i] * R;
  const arc = (Math.PI * R) / 2;
  const each = pos.length / 3 / 6;
  for (let i = 0, k = 0; k < uv.length; i += 3, k += 2) {
    const face = FACES[Math.floor(i / 3 / each)];
    for (const j of [0, 1] as const) {
      const axis = face[j];
      const long = Math.max(size[axis] - 2 * R, 0);
      const part = (0.5 * arc) / (arc + long);
      const at = side[i + axis] > 0 ? round[k + j] * part : 1 - round[k + j] * part;
      uv[k + j] = face[j + 2] ? 1 - at : at;
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute("normal", new BufferAttribute(normal.slice(), 3));
  g.setAttribute("uv", new BufferAttribute(uv, 2));
  return Object.assign(g, { parameters: { width: w, height: h, depth: d } });
}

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

/** A copy with only place, direction and picture place, every triangle on its own. */
const plain = (g: BufferGeometry) => {
  const out = new BufferGeometry();
  const index = g.index?.array;
  for (const k of ["position", "normal", "uv"]) {
    const from = g.getAttribute(k) as BufferAttribute | undefined;
    if (!from) continue;
    const [n, src] = [from.itemSize, from.array];
    let to: Float32Array;
    if (index) {
      to = new Float32Array(index.length * n);
      for (let i = 0; i < index.length; i++) for (let c = 0; c < n; c++) to[i * n + c] = src[index[i] * n + c];
    } else to = new Float32Array(src);
    out.setAttribute(k, new BufferAttribute(to, n));
  }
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
  /** `split`: in the light version, cuts the shapes into pieces of about this size, so what is out of view is skipped. */
  into(parent: Object3D, shadow = true, split = 0) {
    const piece = (g: BufferGeometry) => {
      if (!split || !tier.light) return "";
      g.computeBoundingBox();
      const [a, b] = [g.boundingBox!.min, g.boundingBox!.max];
      return `${Math.floor((a.x + b.x) / 2 / split)},${Math.floor((a.z + b.z) / 2 / split)}`;
    };
    const lots = [...this.parts].flatMap(([mat, all]) => {
      const by = new Map<string, BufferGeometry[]>();
      for (const g of all) (by.get(piece(g)) ?? by.set(piece(g), []).get(piece(g))!).push(g);
      return [...by.values()].map((list) => [mat, list] as const);
    });
    for (const [mat, list] of lots) {
      const shape = this.bag.keep(join(list));
      const mesh = new Mesh(shape, mat);
      if (split && tier.light) {
        // with its own middle, the nearest piece can be drawn first and hides the ones behind it
        shape.computeBoundingBox();
        shape.boundingBox!.getCenter(mesh.position);
        shape.translate(-mesh.position.x, -mesh.position.y, -mesh.position.z);
      }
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
  const [left, right, part] = [new Int32Array(size), new Int32Array(size), new Float64Array(size)];
  for (let o = 0, amp = 1, n = cells; o < octaves; o++, amp *= 0.5, n *= 2) {
    const grid = new Float32Array(n * n);
    for (let i = 0; i < grid.length; i++) grid[i] = r();
    total += amp;
    for (let x = 0; x < size; x++) {
      const f = (x / size) * n;
      const t = f - Math.floor(f);
      left[x] = Math.floor(f);
      right[x] = (left[x] + 1) % n;
      part[x] = t * t * (3 - 2 * t);
    }
    for (let y = 0, i = 0; y < size; y++) {
      const [a, b, ty] = [left[y] * n, right[y] * n, part[y]];
      for (let x = 0; x < size; x++, i++) {
        const [x0, x1, tx] = [left[x], right[x], part[x]];
        const top = grid[a + x0] + (grid[a + x1] - grid[a + x0]) * tx;
        const low = grid[b + x0] + (grid[b + x1] - grid[b + x0]) * tx;
        out[i] += (top + (low - top) * ty) * amp;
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
        const c = at(i, x, y);
        const k = i * 4;
        img.data[k] = c[0];
        img.data[k + 1] = c[1];
        img.data[k + 2] = c[2];
        img.data[k + 3] = 255;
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
