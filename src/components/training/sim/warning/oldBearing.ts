import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry, Vector2, type Texture } from "three";
import { Bag, canvas, clouds, join, moved, texture, turned, type Ink } from "../kit";
import type { Bearing } from "@/lib/training/pick";
import type { Look } from "@/lib/training/warning";
import { seeded } from "@/lib/training/sim";

// Used bearings at their true size, opened on one side so the balls, the cage and the grease show, with the printed seal
// still on the other side. What happened to each one is painted into the steel point by point: colour, shine, how much is
// still bare metal, and height. Rust, heat, hammer marks and bad steel each follow their own rules.

const SANS = "Arial, Helvetica, sans-serif";
const N = 1024;
const TAU = Math.PI * 2;
const clamp = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** 0 below a, 1 above b, soft between */
const step = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** One point of a surface. r g b 0..255, rough and metal 0..1, h in about 0.1 mm. */
interface Dot {
  r: number;
  g: number;
  b: number;
  rough: number;
  metal: number;
  h: number;
}
const mix = (o: Dot, r: number, g: number, b: number, k: number) => {
  o.r += (r - o.r) * k;
  o.g += (g - o.g) * k;
  o.b += (b - o.b) * k;
};

/** Paints colour, shine and height together and hands back a finished material. */
function skin(bag: Bag, W: number, H: number, bumpy: number, at: (x: number, y: number, o: Dot) => void) {
  const high = new Float32Array(W * H);
  const o: Dot = { r: 0, g: 0, b: 0, rough: 0, metal: 0, h: 0 };
  let shine!: HTMLCanvasElement;
  const color = canvas(W, H, (g) => {
    const a = g.createImageData(W, H);
    const b = g.createImageData(W, H);
    for (let y = 0, i = 0; y < H; y++)
      for (let x = 0; x < W; x++, i++) {
        o.h = 0;
        at(x, y, o);
        high[i] = o.h;
        const k = i * 4;
        a.data[k] = o.r;
        a.data[k + 1] = o.g;
        a.data[k + 2] = o.b;
        b.data[k + 1] = o.rough * 255;
        b.data[k + 2] = o.metal * 255;
        a.data[k + 3] = b.data[k + 3] = 255;
      }
    g.putImageData(a, 0, 0);
    shine = canvas(W, H, (s) => s.putImageData(b, 0, 0));
  });
  const slope = canvas(W, H, (g) => {
    const a = g.createImageData(W, H);
    for (let y = 0, i = 0; y < H; y++)
      for (let x = 0; x < W; x++, i++) {
        const l = high[x ? i - 1 : i + W - 1];
        const r = high[x < W - 1 ? i + 1 : i - W + 1];
        const u = high[y ? i - W : i];
        const d = high[y < H - 1 ? i + W : i];
        const dx = (l - r) * bumpy;
        const dy = (d - u) * bumpy;
        const n = 127.5 / Math.sqrt(dx * dx + dy * dy + 1);
        a.data.set([127.5 + dx * n, 127.5 + dy * n, 127.5 + n, 255], i * 4);
      }
    g.putImageData(a, 0, 0);
  });
  const map = texture(bag, color);
  const both = texture(bag, shine, { data: true });
  return paintOf(bag, { map, roughnessMap: both, metalnessMap: both, normalMap: texture(bag, slope, { data: true }) });
}
/** `emissive` is raised a little under the magnifier's lamp. */
function paintOf(bag: Bag, o: { map: Texture; roughnessMap?: Texture; metalnessMap?: Texture; normalMap?: Texture; bumpMap?: Texture; bumpScale?: number; roughness?: number; metalness?: number }) {
  return bag.keep(new MeshStandardMaterial({ roughness: 1, metalness: o.metalnessMap ? 1 : 0, normalScale: new Vector2(1, 1), emissive: 0xffffff, emissiveMap: o.map, emissiveIntensity: 0, ...o }));
}

/** Where a hammer or a punch landed: angle, distance from the middle in mm, half length and half width in mm, slant. */
interface Hit {
  a: number;
  r: number;
  l: number;
  w: number;
  s: number;
  deep: number;
}

export function makeOldBearings(bag: Bag, b: Bearing) {
  // the bad ones are also made a little too thin, which the caliper shows
  const [d, D] = [b.bore / 2, b.outer / 2];
  const pr = (d + D) / 2;
  const rb = (D - d) * 0.294;
  const balls = b.bore === 20 ? 8 : 9;
  const [iS, oS] = [pr - rb * 0.62, pr + rb * 0.62];
  const rg = rb * 1.05;
  const c = 0.9;

  const low = clouds(N, 5, 7, 61);
  const mid = clouds(N, 18, 5, 62);
  const fine = clouds(N, 90, 3, 63);
  const lathe = (() => {
    // the fine rings a lathe leaves: the same all the way round, different at every distance
    const r = seeded(17);
    const raw = Float32Array.from({ length: 2048 }, r);
    return raw.map((_, i) => (raw[i] + raw[(i + 1) % 2048] + raw[(i + 2) % 2048]) / 3 - 0.5);
  })();
  const at = (f: Float32Array, x: number, y: number) => f[((y & 1023) << 10) + (x & 1023)];

  const hits: Hit[] = [
    { a: 0.75, r: D - 2.1, l: 2.7, w: 1.25, s: 0.35, deep: 4.5 },
    { a: 1.02, r: D - 1.7, l: 2.9, w: 1.1, s: -0.25, deep: 5 },
    { a: 1.31, r: D - 2.5, l: 2.2, w: 1.2, s: 0.7, deep: 3.6 },
    { a: 2.45, r: D - 1.8, l: 2.8, w: 1.15, s: 0.1, deep: 4.6 },
    { a: 4.2, r: D - 2.2, l: 2.4, w: 1.1, s: -0.5, deep: 4 },
    { a: 1.8, r: (d + iS) / 2 + 0.3, l: 1.5, w: 0.9, s: 0.2, deep: 3.4 },
    { a: 3.6, r: (d + iS) / 2, l: 1.6, w: 0.95, s: -0.4, deep: 3.6 },
  ];
  const CRACK = 1.16;
  const jag = (t: number) => Math.sin(t * 1.5) * 0.42 + Math.sin(t * 3.7 + 1) * 0.16 + Math.sin(t * 9) * 0.045;

  // ---- what each kind of damage does to a point of bare steel. `hot` 0..1 is how near it lies to the inner race.
  function age(look: Look, o: Dot, l: number, m: number, f: number, t: number, hot: number, edge: number) {
    const v = 201 + t * 26 + (f - 0.5) * 12;
    [o.r, o.g, o.b] = [v, v * 1.005, v * 1.01];
    o.rough = 0.27 + t * 0.12 + (m - 0.5) * 0.16;
    o.metal = 1;
    o.h = t * 0.5;
    if (look === "even" || look === "dents") {
      // a thin film of old grease, and fingerprints of use
      const film = step(0.42, 0.72, l);
      mix(o, 176, 158, 122, film * 0.4);
      o.rough += film * 0.12;
      const dirt = step(0.6, 0.74, m) * 0.5;
      mix(o, 92, 80, 62, dirt * 0.6);
    } else if (look === "rust") {
      const n = l * 0.6 + m * 0.4 + edge * 0.1;
      const wet = step(0.36, 0.5, n);
      const k = step(0.45, 0.53, n + (f - 0.5) * 0.1);
      const deep = step(0.55, 0.66, n + (f - 0.5) * 0.16);
      // dull grey first, a yellow stain round every patch, then brown scale and dark pits
      mix(o, 150, 143, 132, 0.45);
      mix(o, 190, 128, 58, wet * 0.62);
      const q = clamp((m - 0.34) * 2.6);
      const grain = 0.72 + f * 0.56;
      mix(o, (88 + q * 62) * grain, (42 + q * 34) * grain, (21 + q * 14) * grain, k);
      mix(o, 44 + f * 26, 25 + f * 13, 17 + f * 8, deep * 0.9);
      // loose orange powder in the hollows
      const dust = step(0.56, 0.7, l * 0.35 + m * 0.4 + (1 - f) * 0.25) * k * (1 - deep);
      mix(o, 176, 98, 40, dust * 0.6);
      o.rough = 0.4 + wet * 0.2 + k * 0.33;
      o.metal = clamp(1 - wet * 0.35 - k * 0.75);
      o.h += k * (2.2 + (f - 0.5) * 7 + (m - 0.5) * 6) - deep * (2 + f * 3);
    } else if (look === "burnt") {
      // steel changes colour with heat: straw, brown, purple, blue, pale grey blue
      const heat = clamp(0.16 + hot * 0.72 + (l - 0.5) * 1.1 + (m - 0.5) * 0.25);
      const ramp: [number, number, number, number][] = [[0, 204, 200, 188], [0.22, 216, 178, 104], [0.4, 168, 98, 62], [0.54, 122, 62, 112], [0.7, 48, 66, 158], [0.86, 62, 108, 170], [1, 122, 140, 152]];
      let i = 1;
      while (i < ramp.length - 1 && heat > ramp[i][0]) i++;
      const [p, q] = [ramp[i - 1], ramp[i]];
      const k = clamp((heat - p[0]) / (q[0] - p[0]));
      const shade = 0.9 + t * 0.22;
      mix(o, (p[1] + (q[1] - p[1]) * k) * shade, (p[2] + (q[2] - p[2]) * k) * shade, (p[3] + (q[3] - p[3]) * k) * shade, 0.9);
      const dull = (o.r + o.g + o.b) / 3;
      mix(o, dull * 0.96, dull * 0.93, dull * 0.9, 0.22);
      // grease baked on: brown varnish, then black crust that flakes
      const varnish = step(0.5, 0.64, m * 0.7 + l * 0.3);
      mix(o, 70, 38, 16, varnish * 0.62);
      const crust = step(0.585, 0.63, m * 0.55 + f * 0.2 + l * 0.25);
      mix(o, 20 + f * 18, 15 + f * 12, 12 + f * 8, crust);
      o.rough = 0.24 + varnish * 0.2 + crust * 0.5;
      o.metal = clamp(1 - varnish * 0.3 - crust * 0.9);
      o.h += crust * (4 + (f - 0.5) * 9);
    } else {
      // poor steel: grey, coarse from a blunt tool, with pores
      const g = 146 + t * 74 + (l - 0.5) * 40;
      mix(o, g, g * 0.985, g * 0.95, 0.92);
      o.rough = 0.5 + t * 0.3;
      o.h = t * 6;
      const pore = step(0.76, 0.8, f);
      mix(o, 82, 78, 72, pore * 0.5);
      o.h -= pore * 2;
      const dust = step(0.54, 0.72, m) * 0.45;
      mix(o, 74, 72, 68, dust);
      o.rough += dust * 0.2;
    }
  }
  /** Bits broken out of the surface: a rough grey hollow, darkest at its deep side, with a few bright broken points. */
  const flake = (o: Dot, n: number, f: number) => {
    const pit = step(0.5, 0.56, n + (f - 0.5) * 0.05);
    if (!pit) return;
    const deep = step(0.54, 0.68, n);
    const v = 112 - deep * 46 + (f - 0.5) * 120 + step(0.68, 0.76, f) * 90;
    mix(o, v, v * 0.97, v * 0.92, pit * 0.92);
    o.rough += (0.66 - o.rough) * pit;
    o.h -= pit * (4 + deep * 5 + f * 5);
  };
  /** A hammer mark: the steel is pressed flat and scraped bright, deepest at one end, with a low lip pushed up at the other. */
  const struck = (o: Dot, q: number, f: number, deep: number, u = 0, m = 0.5) => {
    const inside = 1 - step(0.74, 1.02, q);
    const lip = Math.max(0, 1 - Math.abs(q - 1.14) / 0.26) * clamp(0.5 + u * 0.7);
    const scrape = (f - 0.5) * 46 + (m - 0.5) * 60;
    mix(o, 214 + scrape, 216 + scrape, 219 + scrape, inside * 0.85);
    // dirt stays in the deep end
    mix(o, 58, 52, 46, inside * step(0.25, 0.95, -u) * 0.7 + Math.max(0, 1 - Math.abs(q - 0.98) / 0.1) * 0.3 * clamp(0.6 - u));
    o.rough += (0.24 + f * 0.2 - o.rough) * inside;
    o.metal = Math.max(o.metal, inside);
    o.h += lip * deep * 0.55 - inside * deep * (0.75 - u * 0.5) + inside * (f - 0.5) * 1.2;
  };

  // ---- the flat sides of the rings and the cage between them, seen from above
  const faces = new Map<string, MeshStandardMaterial>();
  const faceOf = (look: Look, twin: number) => {
    const key = look + twin;
    const had = faces.get(key);
    if (had) return had;
    const mm = (2 * D) / N;
    const [ox, oy] = [twin * 377, twin * 611];
    const m = skin(bag, N, N, 0.42, (x, y, o) => {
      const px = (x - N / 2 + 0.5) * mm;
      const pz = (y - N / 2 + 0.5) * mm;
      const r = Math.sqrt(px * px + pz * pz);
      const [l, md, f] = [at(low, x + ox, y + oy), at(mid, x + oy, y + ox), at(fine, x, y)];
      const cage = r > iS - 0.1 && r < oS + 0.1;
      const t = cage ? 0 : lathe[(r * 34) & 2047];
      const edge = cage ? 0.2 : r < iS ? Math.max(0, 1 - (r - d) / 1.4) + Math.max(0, 1 - (iS - r) / 1.2) : Math.max(0, 1 - (r - oS) / 1.2) + Math.max(0, 1 - (D - r) / 1.4);
      age(look, o, l, md, f, t, r < iS ? 1 : cage ? 0.62 : clamp(0.42 - (r - oS) * 0.1), edge);
      if (cage) {
        // the cage is pressed from thin sheet: a little darker and softer
        o.r *= 0.82;
        o.g *= 0.82;
        o.b *= 0.83;
        o.rough = Math.min(1, o.rough + 0.12);
      }
      if (look === "fake" && r > iS - 1.9 && r < iS) flake(o, l * 0.55 + md * 0.45 + 0.075 * (1 - (iS - r) / 1.3) - 0.03, f);
      if (look === "fake" && r > oS && r < oS + 1.3) flake(o, l * 0.5 + md * 0.5 + 0.06 * (1 - (r - oS) / 1) - 0.03, f);
      if (look === "dents" && !cage) {
        const a = Math.atan2(px, pz);
        for (const h of hits) {
          const along = Math.sin(a - h.a) * r;
          const out = Math.cos(a - h.a) * r - h.r;
          if (Math.abs(along) > 5 || Math.abs(out) > 4) continue;
          const [cs, sn] = [Math.cos(h.s), Math.sin(h.s)];
          const u = (along * cs + out * sn) / h.l;
          const v = (out * cs - along * sn) / h.w;
          const q = Math.sqrt(u * u + v * v) + (md - 0.5) * 0.75 + (l - 0.5) * 0.4;
          if (q < 1.45) struck(o, q, f, h.deep, u, md);
        }
        if (r > oS && Math.cos(a - CRACK) > 0) {
          const off = Math.abs(Math.sin(a - CRACK) * r - jag(r));
          if (off < 0.32) {
            const k = 1 - step(0.06, 0.13, off);
            mix(o, 14, 12, 11, k);
            mix(o, 80, 60, 44, (1 - k) * (1 - step(0.12, 0.3, off)) * 0.45);
            o.metal *= 1 - k;
            o.h -= k * 9;
          }
        }
      }
    });
    faces.set(key, m);
    return m;
  };

  // ---- the round walls, unrolled: the outside, the hole, and the two tracks the balls run in
  const walls = new Map<Look, MeshStandardMaterial>();
  const wallOf = (look: Look) => {
    const had = walls.get(look);
    if (had) return had;
    const [W, H] = [2048, 512];
    const m = skin(bag, W, H, 0.42, (x, y, o) => {
      const row = y >> 7;
      const v = ((y & 127) + 0.5) / 128;
      const l = at(low, x >> 1, y + row * 190);
      const [md, f] = [at(mid, x, y + row * 77), at(fine, x, y)];
      const race = row > 1;
      const t = lathe[(y * 5) & 2047] * (race ? 0.5 : 1);
      age(look, o, l, md, f, t, row === 0 ? 0.12 : row === 2 ? 0.55 : 1, v < 0.12 || v > 0.88 ? 0.7 : 0);
      if (row === 0 && look !== "fake") {
        // the housing rubs the outside: dull bands and a few long scratches
        const rub = step(0.5, 0.7, at(low, (x >> 2) + 90, y * 3));
        mix(o, 128, 116, 102, rub * 0.35);
        o.rough += rub * 0.14;
      }
      if (race) {
        // the path of the balls is polished
        const band = 1 - step(0.13, 0.2, Math.abs(v - 0.5));
        if (look === "even" || look === "dents") {
          mix(o, 224, 226, 228, band * 0.8);
          o.rough += (0.1 - o.rough) * band;
        }
        if (look === "fake") flake(o, l * 0.6 + md * 0.4 + band * 0.07, f);
        if (look === "dents") {
          // the balls were hammered into the track: one shallow mark beside each
          const s = ((x / W) * balls) % 1;
          const q = Math.hypot((s - 0.5) * 7, (v - 0.5) * 5);
          if (q < 1.4) struck(o, q, f, 2);
        }
      }
      if (row === 0 && look === "dents") {
        const a = (x / W) * TAU;
        for (const h of hits.slice(0, 5)) {
          const q = Math.hypot((Math.sin(a - h.a) * D) / h.l, Math.cos(a - h.a) > 0 ? ((v < 0.5 ? v : 9) * b.width) / 2.2 : 9) + (md - 0.5) * 0.3;
          if (q < 1.4) struck(o, q, f, 3);
        }
        const off = Math.abs(Math.sin(a - CRACK) * D - jag(D + v * 9));
        if (Math.cos(a - CRACK) > 0 && off < 0.2) {
          mix(o, 14, 12, 11, 1 - step(0.08, 0.2, off));
          o.h -= 6 * (1 - step(0.08, 0.2, off));
        }
      }
    });
    walls.set(look, m);
    return m;
  };

  // ---- balls and grease
  const ballOf = (look: Look) =>
    skin(bag, 512, 256, look === "rust" || look === "fake" ? 0.3 : 0.04, (x, y, o) => {
      const [l, md, f] = [at(low, x * 2, y * 2), at(mid, x * 2, y * 2), at(fine, x * 2, y * 2)];
      age(look, o, look === "rust" ? l - 0.025 : l, md, f, 0, 0.75, 0);
      if (look === "even" || look === "dents") {
        mix(o, 226, 228, 230, 0.75);
        o.rough = 0.08 + step(0.6, 0.8, md) * 0.12;
      } else if (look === "burnt") o.rough = Math.min(o.rough, 0.6);
      else if (look === "fake") {
        o.rough = 0.36;
        flake(o, l * 0.4 + md * 0.6 - 0.02, f);
      }
    });
  const greaseOf = (look: Look) =>
    skin(bag, 512, 512, look === "burnt" ? 0.5 : 0.22, (x, y, o) => {
      const [l, md, f] = [at(low, x * 2, y * 2), at(mid, x * 2, y * 2), at(fine, x * 2, y * 2)];
      o.metal = 0;
      const k = clamp((l - 0.5) * 2 + 0.5 + (md - 0.5) * 0.8);
      if (look === "rust") {
        // beaten up with water: pale and milky, with rust running through it
        [o.r, o.g, o.b] = [150 + k * 48, 124 + k * 48, 88 + k * 44];
        mix(o, 132, 66, 26, step(0.5, 0.62, md * 0.6 + l * 0.4) * 0.8);
        o.rough = 0.22 + f * 0.16;
        o.h = (md - 0.5) * 10;
      } else if (look === "burnt") {
        [o.r, o.g, o.b] = [22 + k * 30, 14 + k * 18, 10 + k * 9];
        const cut = Math.abs(l - 0.5) < 0.012 || Math.abs(md - 0.52) < 0.012 ? 1 : 0;
        mix(o, 4, 3, 3, cut * 0.9);
        mix(o, 96, 62, 34, step(0.7, 0.8, f) * 0.5);
        o.rough = 0.86;
        o.h = (f - 0.5) * 8 + (md - 0.5) * 10 - cut * 8;
      } else if (look === "fake") {
        // dark with steel dust, and splinters that catch the light
        [o.r, o.g, o.b] = [48 + k * 26, 45 + k * 25, 42 + k * 22];
        o.rough = 0.3 + f * 0.1;
        o.h = (md - 0.5) * 8;
        if (f > 0.715) {
          [o.r, o.g, o.b, o.rough, o.metal] = [226, 226, 222, 0.25, 1];
          o.h += 3;
        }
      } else {
        [o.r, o.g, o.b] = [148 + k * 40, 96 + k * 36, 34 + k * 20];
        o.rough = 0.16 + f * 0.1;
        o.h = (md - 0.5) * 7;
      }
    });

  // ---- shapes
  const W0 = (look: Look) => (look === "fake" ? b.width / 2 - 0.2 : b.width / 2);
  const flat = (g: BufferGeometry) => {
    const p = g.getAttribute("position");
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) uv.set([p.getX(i) / (2 * D) + 0.5, -p.getZ(i) / (2 * D) + 0.5], i * 2);
    g.setAttribute("uv", new BufferAttribute(uv, 2));
    return g;
  };
  const rolled = (g: BufferGeometry, row: number, w: number) => {
    const p = g.getAttribute("position");
    const uv = g.getAttribute("uv");
    for (let i = 0; i < p.count; i++) uv.setY(i, 1 - (row + 0.03 + 0.94 * (0.5 - p.getY(i) / (2 * w))) / 4);
    return g;
  };
  /** Presses the hammer marks into the ring itself, so its edge is no longer round. */
  const knock = (g: BufferGeometry, w: number) => {
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const r = Math.hypot(x, z);
      if (y < w - 3.4) continue;
      const a = Math.atan2(x, z);
      let push = 0;
      for (const h of hits.slice(0, 5)) if (Math.cos(a - h.a) > 0) push = Math.max(push, Math.exp(-((Math.sin(a - h.a) * D) ** 2) / 5) * h.deep * 0.09);
      if (r < oS + 1 || !push) continue;
      const near = clamp(1 - (w - y) / 3.4);
      const k = 1 - push * near * 0.028;
      p.setXYZ(i, x * k, y - push * near * step(oS + 0.8, D - 1, r), z * k);
    }
    g.computeVertexNormals();
    return g;
  };
  function shapes(look: Look) {
    const w = W0(look);
    const seg = look === "dents" ? 144 : 84;
    const yg = Math.sqrt(rg * rg - (pr - iS) ** 2);
    const arc = (side: 1 | -1, up: boolean): [number, number][] =>
      Array.from({ length: 9 }, (_, i) => {
        const y = (up ? -1 : 1) * yg * (1 - i / 4);
        return [pr + side * Math.sqrt(rg * rg - y * y), y];
      });
    const F: BufferGeometry[] = [];
    const R: BufferGeometry[] = [];
    const f = (pts: [number, number][], n = seg) => F.push(flat(turned(pts, n)));
    const wl = (row: number, pts: [number, number][], n = seg) => R.push(rolled(turned(pts, n), row, w));
    const small = Math.round(seg * 0.75);
    // the inner ring, going up its track, in over the top, down the hole and out below
    wl(3, [[iS, -w + 0.25], [iS, -yg]], small);
    wl(3, arc(-1, true), small);
    wl(3, [[iS, yg], [iS, w - 0.25]], small);
    f([[iS, w - 0.25], [iS - 0.25, w]], small);
    f([[iS - 0.25, w], [d + c, w]], small);
    f([[d + c, w], [d + c * 0.3, w - c * 0.3], [d, w - c]], small);
    wl(1, [[d, w - c], [d, -w + c]], small);
    f([[d, -w + c], [d + c * 0.3, -w + c * 0.3], [d + c, -w]], small);
    f([[d + c, -w], [iS - 0.25, -w]], small);
    f([[iS - 0.25, -w], [iS, -w + 0.25]], small);
    // the outer ring, up the outside, in over the top, down its track and out below
    const from = [F.length, R.length];
    wl(0, [[D, -w + c], [D, w - 3.4], [D, w - 2], [D, w - c]]);
    f([[D, w - c], [D - c * 0.3, w - c * 0.3], [D - c, w]]);
    f([[D - c, w], [(D + oS) / 2, w], [oS + 0.25, w]]);
    f([[oS + 0.25, w], [oS, w - 0.25]]);
    wl(2, [[oS, w - 0.25], [oS, yg]]);
    wl(2, arc(1, false));
    wl(2, [[oS, -yg], [oS, -w + 0.25]]);
    f([[oS, -w + 0.25], [oS + 0.25, -w]]);
    f([[oS + 0.25, -w], [D - c, -w]]);
    f([[D - c, -w], [D - c * 0.3, -w + c * 0.3], [D, -w + c]]);
    if (look === "dents") {
      F.slice(from[0], from[0] + 3).forEach((g) => flat(knock(g, w)));
      knock(R[from[1]], w);
    }
    F.push(...cage(look === "fake" ? 2 : -1));
    // balls, each lying a different way
    const r = seeded(8);
    const ball = new SphereGeometry(rb, 20, 14);
    const B = Array.from({ length: balls }, (_, i) => {
      const a = (i / balls) * TAU + (look === "fake" && i === 2 ? 0.07 : 0);
      return moved(ball, [Math.sin(a) * pr, 0, Math.cos(a) * pr], [r() * 6, r() * 6, r() * 6]);
    });
    ball.dispose();
    return { F: bag.keep(join(F)), R: bag.keep(join(R)), B: bag.keep(join(B)), G: bag.keep(grease(look)), S: bag.keep(seal(w)) };
  }
  /** The pressed steel cage: a band that arches over every ball, riveted in between. `broken` leaves one arch out. */
  function cage(broken: number) {
    const [n, cross] = [balls * 18, 5];
    const half = rb * 0.42;
    const skinR = rb + 0.32;
    const out: BufferGeometry[] = [];
    const height = (a: number, off: number) => {
      const s = TAU / balls;
      const near = (((a + s / 2) % s) + s) % s - s / 2;
      const q = skinR * skinR - (near * pr) ** 2 - off * off;
      return Math.max(0.34, q > 0 ? Math.sqrt(q) : 0);
    };
    const strip = (point: (a: number, k: number) => [number, number], m: number, flip: boolean) => {
      const pos: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i <= n; i++) for (let k = 0; k < m; k++) {
        const a = (i / n) * TAU;
        const [r, y] = point(a, k);
        pos.push(Math.sin(a) * r, y, Math.cos(a) * r);
      }
      for (let i = 0; i < n; i++) {
        const nth = Math.round((i / n) * balls) % balls;
        const local = (i % 18) / 18;
        if (nth === broken && (local > 0.72 || local < 0.22)) continue;
        for (let k = 0; k < m - 1; k++) {
          const [p, q] = [i * m + k, (i + 1) * m + k];
          idx.push(...(flip ? [p, p + 1, q, q, p + 1, q + 1] : [p, q, p + 1, q, q + 1, p + 1]));
        }
      }
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      out.push(flat(g));
    };
    const off = (k: number) => (k / (cross - 1) - 0.5) * 2 * half;
    strip((a, k) => [pr + off(k), height(a, off(k))], cross, true);
    for (const s of [-1, 1] as const) strip((a, k) => [pr + s * half, height(a, half) - k * 0.55], 2, s > 0);
    const rivet = new SphereGeometry(0.62, 8, 5, 0, TAU, 0, Math.PI / 2);
    for (let i = 0; i < balls; i++) {
      const a = ((i + 0.5) / balls) * TAU;
      if (broken < 0 || i !== broken) out.push(flat(moved(rivet, [Math.sin(a) * pr, 0.36, Math.cos(a) * pr], [0, 0, 0], [1, 0.7, 1])));
    }
    rivet.dispose();
    return out;
  }
  /** Grease, pushed into the gaps between the balls. */
  function grease(look: Look) {
    const [n, m] = [balls * 14, 9];
    const fill = { rust: 0.9, burnt: 0.62, dents: 0.7, fake: 0.66, even: 0.78 }[look];
    const rough = { rust: 0.5, burnt: 1.5, dents: 0.7, fake: 0.8, even: 0.7 }[look];
    const pos = new Float32Array((n + 1) * m * 3);
    const uv = new Float32Array((n + 1) * m * 2);
    const idx: number[] = [];
    for (let i = 0; i <= n; i++)
      for (let k = 0; k < m; k++) {
        const j = i % n;
        const a = (i / n) * TAU;
        const e = (k / (m - 1)) * 2 - 1;
        const r = pr + e * (oS - pr) * 0.99;
        const [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
        const between = 0.5 - 0.5 * Math.cos(((j / n) * balls + 0) * TAU);
        const lump = at(low, 512 + Math.round(x * 14), 512 + Math.round(z * 14)) - 0.5 + (at(mid, 512 + Math.round(x * 9), 512 + Math.round(z * 9)) - 0.5) * 0.7;
        // it clings to the rings and leaves the middle, where the cage runs, lower
        const y = rb * (fill * between * (0.35 + 0.75 * e * e) - 0.1) + lump * rough * 2.6 * (0.4 + between);
        const o = i * m + k;
        pos.set([x, Math.min(y, b.width / 2 - 1.2), z], o * 3);
        uv.set([x / (2 * D) + 0.5, z / (2 * D) + 0.5], o * 2);
        if (i < n && k < m - 1) idx.push(o, o + 1, o + m, o + m, o + 1, o + m + 1);
      }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("uv", new BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
  const seal = (w: number) => {
    const y = w - 0.5;
    const h = (oS - iS) / 2;
    return flat(turned([[oS, y - 0.4], [oS - 0.3, y], [pr + h * 0.72, y], [pr + h * 0.64, y - 0.25], [pr + h * 0.56, y], [pr - h * 0.5, y], [pr - h * 0.6, y - 0.32], [pr - h * 0.86, y - 0.28], [iS + 0.08, y - 0.6]], 96));
  };

  // ---- the seal with its print, and what the damage did to it
  function sealOf(look: Look) {
    const fake = look === "fake";
    const r = seeded(33);
    const mm = N / (2 * D);
    const arc = (g: Ink, text: string, rad: number, mid2: number, size: number, sloppy = 0, below = false) => {
      g.font = `700 ${size}px ${SANS}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      const gap = (size * 0.72) / rad;
      [...text].forEach((ch, i) => {
        const a = mid2 + (i - (text.length - 1) / 2) * gap * (below ? -1 : 1);
        g.save();
        g.translate(N / 2 + Math.sin(a) * (rad + (r() - 0.5) * sloppy), N / 2 - Math.cos(a) * (rad + (r() - 0.5) * sloppy));
        g.rotate(a + (below ? Math.PI : 0) + (r() - 0.5) * sloppy * 0.025);
        g.fillText(ch, 0, 0);
        g.restore();
      });
    };
    const blot = (g: Ink, n: number, color: () => string, size: number, from = iS, to = oS) => {
      for (let i = 0; i < n; i++) {
        const a = r() * TAU;
        const q = (from + r() * (to - from)) * mm;
        g.fillStyle = color();
        g.beginPath();
        g.ellipse(N / 2 + Math.sin(a) * q, N / 2 - Math.cos(a) * q, size * (0.3 + r()), size * (0.2 + r() * 0.5), a, 0, 7);
        g.fill();
      }
    };
    const print = canvas(N, N, (g) => {
      g.fillStyle = fake ? "#2b2724" : "#1b1c1e";
      g.fillRect(0, 0, N, N);
      const rad = (pr + (oS - iS) * 0.012) * mm;
      const size = (oS - iS) * 0.44 * mm;
      g.fillStyle = fake ? "#a8a296" : look === "even" || look === "dents" ? "#b4b7ba" : "#a2a19c";
      arc(g, b.code, rad, 0, size, fake ? 7 : 0);
      arc(g, fake ? "PRECISON" : "PRECISION", rad, Math.PI, size * 0.86, fake ? 6 : 0, true);
      // rubber that has been handled
      for (let i = 0; i < 90; i++) {
        g.strokeStyle = `rgba(${r() < 0.5 ? "130,126,118" : "8,8,8"},${r() * 0.2})`;
        g.lineWidth = 0.6 + r() * 1.4;
        const t = r() * TAU;
        g.beginPath();
        g.arc(N / 2, N / 2, (iS + r() * (oS - iS)) * mm, t, t + 0.03 + r() * 0.3);
        g.stroke();
      }
      if (look === "rust") {
        // rust washed out from under the edges and dried in runs
        blot(g, 420, () => `rgba(${140 + r() * 40},${66 + r() * 26},${22 + r() * 14},${0.12 + r() * 0.35})`, 11, iS - 0.3, iS + 1.1);
        blot(g, 520, () => `rgba(${132 + r() * 50},${62 + r() * 30},${20 + r() * 16},${0.12 + r() * 0.35})`, 12, oS - 1.1, oS + 0.3);
        for (let i = 0; i < 46; i++) {
          const a = 0.7 + r() * 1.7 + (r() < 0.3 ? 2.6 : 0);
          const len = (1 + r() * 3.4) * mm;
          const s = g.createLinearGradient(0, 0, 0, len);
          s.addColorStop(0, `rgba(158,80,28,${0.3 + r() * 0.35})`);
          s.addColorStop(1, "rgba(158,80,28,0)");
          g.save();
          g.translate(N / 2 + Math.sin(a) * oS * mm, N / 2 - Math.cos(a) * oS * mm);
          g.rotate(a);
          g.fillStyle = s;
          g.fillRect(-3, 0, 3 + r() * 9, len);
          g.restore();
        }
        for (let i = 0; i < 16; i++) {
          // rings left by dried drops
          const a = r() * TAU;
          const q = (iS + 0.8 + r() * (oS - iS - 1.6)) * mm;
          g.strokeStyle = `rgba(206,200,186,${0.16 + r() * 0.2})`;
          g.lineWidth = 1.5 + r();
          g.beginPath();
          g.arc(N / 2 + Math.sin(a) * q, N / 2 - Math.cos(a) * q, 7 + r() * 20, 0, 7);
          g.stroke();
        }
      } else if (look === "burnt") {
        // cooked from the inner edge: brown, shiny, cracked
        const s = g.createRadialGradient(N / 2, N / 2, iS * mm, N / 2, N / 2, oS * mm);
        s.addColorStop(0, "rgba(92,52,24,0.72)");
        s.addColorStop(0.45, "rgba(58,34,20,0.4)");
        s.addColorStop(1, "rgba(30,20,14,0)");
        g.fillStyle = s;
        g.fillRect(0, 0, N, N);
        blot(g, 240, () => `rgba(10,7,5,${0.3 + r() * 0.5})`, 12, iS - 0.2, iS + 1.8);
        for (let i = 0; i < 54; i++) {
          let [a, q] = [(i / 54) * TAU + r() * 0.08, iS * mm];
          const end = q + (0.8 + r() * 2.8) * mm;
          g.strokeStyle = `rgba(4,3,3,${0.6 + r() * 0.4})`;
          g.lineWidth = 1.4 + r() * 2.2;
          g.beginPath();
          g.moveTo(N / 2 + Math.sin(a) * q, N / 2 - Math.cos(a) * q);
          while (q < end) {
            q += 7;
            a += (r() - 0.5) * 0.034;
            g.lineTo(N / 2 + Math.sin(a) * q, N / 2 - Math.cos(a) * q);
          }
          g.stroke();
        }
      } else if (look === "dents") {
        // the hammer slipped off the ring twice
        for (const [a, q] of [[2.2, oS - 1.6], [5.2, oS - 1.2]]) {
          g.save();
          g.translate(N / 2 + Math.sin(a) * q * mm, N / 2 - Math.cos(a) * q * mm);
          g.rotate(a + 0.3);
          g.fillStyle = "rgba(5,5,5,0.9)";
          g.beginPath();
          g.ellipse(0, 0, 2.3 * mm, 0.8 * mm, 0, 0, 7);
          g.fill();
          g.fillStyle = "rgba(150,150,148,0.65)";
          g.beginPath();
          g.ellipse(0, 0.35 * mm, 1.8 * mm, 0.3 * mm, 0, 0, 7);
          g.fill();
          g.restore();
        }
      } else if (fake) {
        blot(g, 130, () => `rgba(70,66,60,${r() * 0.4})`, 12);
        // flash left on the edge by a worn mould
        g.strokeStyle = "rgba(96,88,78,0.7)";
        g.lineWidth = 3;
        g.beginPath();
        for (let a = 0; a <= TAU; a += 0.05) g.lineTo(N / 2 + Math.sin(a) * (oS - 0.35 + Math.sin(a * 9) * 0.12) * mm, N / 2 - Math.cos(a) * (oS - 0.35 + Math.sin(a * 9) * 0.12) * mm);
        g.stroke();
      }
      if (look !== "rust") blot(g, 60, () => `rgba(86,66,38,${r() * 0.28})`, 12);
    });
    const map = texture(bag, print);
    return paintOf(bag, { map, bumpMap: map, bumpScale: look === "burnt" ? 1.6 : 0.8, roughness: look === "burnt" ? 0.36 : fake ? 0.78 : 0.6 });
  }

  const sets = new Map<Look, { shape: ReturnType<typeof shapes>; ball: MeshStandardMaterial; grease: MeshStandardMaterial; seal: MeshStandardMaterial }>();
  /** A new old bearing, lying flat with its open side up. `twin` 0 or 1 gives another pattern of the same damage. */
  function make(look: Look, twin: number) {
    let s = sets.get(look);
    if (!s) sets.set(look, (s = { shape: shapes(look), ball: ballOf(look), grease: greaseOf(look), seal: sealOf(look) }));
    const g = new Group();
    const under = new Mesh(s.shape.S, s.seal);
    under.rotation.x = Math.PI;
    g.add(new Mesh(s.shape.F, faceOf(look, twin)), new Mesh(s.shape.R, wallOf(look)), new Mesh(s.shape.B, s.ball), new Mesh(s.shape.G, s.grease), under);
    g.scale.setScalar(0.001);
    g.traverse((o) => (o.castShadow = o.receiveShadow = true));
    return g;
  }
  return {
    make,
    width: (look: Look) => W0(look) * 2,
    /** The ring of light round the magnifier: 0 off, 1 on. */
    light(k: number) {
      const all = [...faces.values(), ...walls.values(), ...[...sets.values()].flatMap((s) => [s.ball, s.grease, s.seal])];
      all.forEach((m) => (m.emissiveIntensity = k * 0.1));
    },
  };
}
