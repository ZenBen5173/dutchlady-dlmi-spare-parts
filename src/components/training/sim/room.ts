import {
  BoxGeometry, Color, CylinderGeometry, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, Object3D, PlaneGeometry, Quaternion,
  Scene, SphereGeometry, SpotLight, TorusGeometry, Vector3, type BufferGeometry, type Material,
} from "three";
import { Bag, Batch, bars, box, canvas, texture, turned, type Vec } from "./kit";
import { makePaint } from "./paint";
import { BIN, BOX, bearingModel, binShape, caliperModel, drawQr, fillShapes, gloveModel, shoeModel, sign, stockBoxModel, vestModel } from "./models";
import { BEARINGS, bearing, seeded, type Scenario } from "@/lib/training/pick";

// The store room, in metres. Racks A to F stand as on the app's own map: two columns, five places across, counted from
// the top row down (see src/lib/storeRoom.ts). Where things stand is our own layout until Dutch Lady gives a floor plan.

const SANS = "Arial, Helvetica, sans-serif";
export const ROOM = { x: 6, back: -4.35, front: 5.4, high: 3.5 };
const PLACE = 0.236;
const BAY = 5 * PLACE + 0.05;
const DEEP = 0.46;
const LEVELS = [1.46, 1.08, 0.7];
export const EYE = 1.62;

export interface BinSpot {
  code: string;
  at: Vec;
  index: number;
}
export interface Wall {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
/** Something that can be clicked: what it is called, where it is, and where to stand for it. */
export interface Thing {
  id: string;
  name: string;
  object: Object3D;
  at: Vec;
  stand: [number, number];
}

const STOCK = ["Hex bolt M8 x 30", "O-ring 40 x 3", "Air fitting 8 mm", "Photo sensor", "Lip seal 25 x 47", "Hex nut M8", "Drive belt 900", "Solenoid valve", "Circlip 47 mm", "Filter element", "Spring 12 x 40", "Cam follower", "Push button", "Proximity switch", "Teflon strip", "Gasket DN40", "Fuse 10 A", "Suction cup"];

export function buildRoom(bag: Bag, scene: Scene, s: Scenario) {
  const paint = makePaint(bag);
  const r = seeded(77);
  const still = new Batch(bag);
  const walls: Wall[] = [];
  const things: Thing[] = [];
  const add = (o: Object3D, at: Vec, turn = 0, to: Object3D = scene) => {
    o.position.set(...at);
    o.rotation.y = turn;
    to.add(o);
    return o;
  };

  // ---- shell: floor, wall panels with their joints, skirting, ceiling
  const long = ROOM.front - ROOM.back;
  const cz = (ROOM.front + ROOM.back) / 2;
  const slab = (w: number, h: number, m: Material, at: Vec, turn: Vec) => still.add(m, new PlaneGeometry(w, h, 1, 1), at, turn);
  slab(ROOM.x * 2, long, paint.floor, [0, 0, cz], [-Math.PI / 2, 0, 0]);
  slab(ROOM.x * 2, long, paint.white, [0, ROOM.high, cz], [Math.PI / 2, 0, 0]);
  slab(ROOM.x * 2, ROOM.high, paint.wall, [0, ROOM.high / 2, ROOM.back], [0, 0, 0]);
  slab(ROOM.x * 2, ROOM.high, paint.wall, [0, ROOM.high / 2, ROOM.front], [0, Math.PI, 0]);
  slab(long, ROOM.high, paint.wall, [-ROOM.x, ROOM.high / 2, cz], [0, Math.PI / 2, 0]);
  slab(long, ROOM.high, paint.wall, [ROOM.x, ROOM.high / 2, cz], [0, -Math.PI / 2, 0]);
  for (let x = -ROOM.x + 1.2; x < ROOM.x; x += 1.2) for (const z of [ROOM.back, ROOM.front]) still.add(paint.skirting, box(0.006, ROOM.high, 0.006, 0.001), [x, ROOM.high / 2, z]);
  for (let z = ROOM.back + 1.2; z < ROOM.front; z += 1.2) for (const x of [-ROOM.x, ROOM.x]) still.add(paint.skirting, box(0.006, ROOM.high, 0.006, 0.001), [x, ROOM.high / 2, z]);
  for (const z of [ROOM.back, ROOM.front]) still.add(paint.skirting, box(ROOM.x * 2, 0.12, 0.03, 0.008), [0, 0.06, z]);
  for (const x of [-ROOM.x, ROOM.x]) still.add(paint.skirting, box(0.03, 0.12, long, 0.008), [x, 0.06, cz]);
  // joints cut in the floor
  for (const x of [-3, 0, 3]) still.add(paint.dark, new PlaneGeometry(0.006, long), [x, 0.0008, cz], [-Math.PI / 2, 0, 0]);
  for (const z of [-1.4, 1.9]) still.add(paint.dark, new PlaneGeometry(ROOM.x * 2, 0.006), [0, 0.0008, z], [-Math.PI / 2, 0, 0]);

  // ---- floor lines, scuffed by years of trolleys
  const lineArt = canvas(1024, 64, (g) => {
    g.fillStyle = "#e0a90c";
    g.fillRect(0, 0, 1024, 64);
    g.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 420; i++) {
      g.globalAlpha = r() * 0.8;
      g.beginPath();
      g.ellipse(r() * 1024, r() < 0.5 ? r() * 14 : 64 - r() * 14, r() * 14, r() * 3, r() * 3, 0, 7);
      g.fill();
    }
    for (let i = 0; i < 70; i++) {
      g.globalAlpha = r() * 0.5;
      g.fillRect(r() * 1024, r() * 64, 20 + r() * 90, 1 + r() * 2);
    }
  });
  const linePaint = bag.keep(new MeshStandardMaterial({ map: texture(bag, lineArt), transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }));
  const line = (x: number, z: number, len: number, along: "x" | "z") => {
    for (let k = 0; k < len; k += 1.5) {
      const n = Math.min(1.5, len - k);
      still.add(linePaint, new PlaneGeometry(n, 0.075), along === "x" ? [x + k + n / 2, 0.002, z] : [x, 0.002, z + k + n / 2], along === "x" ? [-Math.PI / 2, 0, 0] : [-Math.PI / 2, 0, Math.PI / 2]);
    }
  };
  line(-0.72, -4.1, 5.35, "z");
  line(0.72, -4.1, 5.35, "z");
  line(-5.9, 1.3, 5.2, "x");
  line(0.72, 1.3, 5.2, "x");

  // ---- racks
  const spots: BinSpot[] = [];
  const postShape = new BoxGeometry(0.04, 2.25, 0.004);
  const puv = postShape.getAttribute("uv");
  for (let i = 0; i < puv.count; i++) puv.setY(i, puv.getY(i) * 45);
  const cartons: { at: Vec; size: Vec; turn: number }[] = [];
  const wide = BAY * 3;
  ["A", "B", "C", "D", "E", "F"].forEach((name, i) => {
    const x0 = i % 2 ? 0.95 : -0.95 - wide;
    const z = -4.02 + Math.floor(i / 2) * 2.15;
    walls.push({ x0, x1: x0 + wide, z0: z - DEEP / 2, z1: z + DEEP / 2 });
    for (let b = 0; b <= 3; b++)
      for (const side of [-1, 1]) {
        const px = x0 + b * BAY;
        still.add(paint.post, postShape, [px, 1.125, z + (side * DEEP) / 2]).add(paint.post, postShape, [px + (b === 3 ? -0.02 : 0.02), 1.125, z + (side * (DEEP - 0.04)) / 2], [0, Math.PI / 2, 0]);
        still.add(paint.black, box(0.06, 0.012, 0.06, 0.003), [px, 0.006, z + (side * DEEP) / 2]);
      }
    for (let b = 0; b < 3; b++) {
      const mid = x0 + (b + 0.5) * BAY;
      for (const y of [0.12, ...LEVELS, 1.9]) {
        // folded steel shelf with its front and back lips, and the clips that hold it
        still.add(paint.rack, box(BAY - 0.044, 0.004, DEEP - 0.01, 0.001), [mid, y, z]);
        for (const side of [-1, 1]) {
          still.add(paint.rack, box(BAY - 0.044, 0.034, 0.003, 0.001), [mid, y - 0.016, z + (side * (DEEP - 0.008)) / 2]);
          for (const e of [-1, 1]) still.add(paint.zinc, new CylinderGeometry(0.0065, 0.0065, 0.005, 6), [mid + e * (BAY / 2 - 0.006), y - 0.014, z + side * (DEEP / 2 + 0.003)], [Math.PI / 2, 0, 0]);
        }
      }
      // cross ties behind
      const len = Math.hypot(BAY, 1.7);
      for (const k of [-1, 1]) still.add(paint.zinc, box(len, 0.018, 0.0025, 0.0006), [mid, 1.05, z - DEEP / 2 - 0.004 - (k + 1) * 0.002], [0, 0, k * Math.atan2(1.7, BAY)]);
      for (let n = 0; n < 15; n++) {
        const at: Vec = [mid + ((n % 5) - 2) * PLACE, LEVELS[Math.floor(n / 5)] + 0.003, z + 0.035];
        spots.push({ code: `${name}${b + 1}-${n + 1}`, at, index: spots.length });
      }
      for (const [y, tall] of [[0.122, 0.4], [1.902, 0.36]]) {
        let x = mid - BAY / 2 + 0.06;
        while (x < mid + BAY / 2 - 0.3) {
          const w = 0.22 + r() * 0.2;
          if (x + w > mid + BAY / 2 - 0.04) break;
          const h = tall * (0.5 + r() * 0.45);
          if (r() < 0.86) cartons.push({ at: [x + w / 2, y + h / 2, z + (r() - 0.5) * 0.05], size: [w, h, 0.3 + r() * 0.1], turn: (r() - 0.5) * 0.09 });
          x += w + 0.02 + r() * 0.05;
        }
      }
    }
    // the letter at the end of the rack, seen from the middle aisle, and a board above it
    const end = i % 2 ? x0 : x0 + wide;
    const plateOf = (w: number, h: number, size: number) =>
      sign(bag, w, h, (g, W, H) => {
        g.fillStyle = "#1b4f8c";
        g.fillRect(0, 0, W, H);
        g.fillStyle = "#fff";
        g.font = `800 ${H * size}px ${SANS}`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(name, W / 2, H * 0.54);
      }, 700);
    still.add(paint.rack, box(0.006, 1.9, DEEP - 0.02, 0.002), [end, 1.05, z]);
    add(plateOf(0.3, 0.3, 0.86), [end + (i % 2 ? -0.006 : 0.006), 1.55, z], i % 2 ? -Math.PI / 2 : Math.PI / 2);
    for (let b = 0; b < 3; b++) {
      const t = sign(bag, 0.24, 0.1, (g, W, H) => {
        g.fillStyle = "#1b4f8c";
        g.fillRect(0, 0, W, H);
        g.fillStyle = "#fff";
        g.font = `800 ${H * 0.8}px ${SANS}`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(`${name}${b + 1}`, W / 2, H * 0.55);
      }, 900);
      add(t, [x0 + (b + 0.5) * BAY, 1.872, z + DEEP / 2 + 0.003]);
    }
  });

  // ---- bins, their labels and what lies in them
  const at4 = new Matrix4();
  const flat = new Quaternion();
  const one = new Vector3(1, 1, 1);
  const binMesh = new InstancedMesh(bag.keep(binShape()), paint.binBlue, spots.length);
  const tones = ["#154a8f", "#154a8f", "#154a8f", "#113f7d", "#c8930c", "#7c8389"];
  const setBin = (b: BinSpot, out: number) => {
    binMesh.setMatrixAt(b.index, at4.makeTranslation(b.at[0], b.at[1], b.at[2] + out));
    labels.setMatrixAt(b.index, at4.makeTranslation(b.at[0], b.at[1] + BIN.lip / 2 - 0.002, b.at[2] + out + BIN.d / 2 + 0.0012));
    binMesh.instanceMatrix.needsUpdate = labels.instanceMatrix.needsUpdate = true;
  };
  // one picture holds every label; each label shows its own piece of it
  const [cols, cw, ch] = [16, 256, 96];
  const rows = Math.ceil(spots.length / cols);
  const cells = new Float32Array(spots.length * 2);
  const nameOf = (b: BinSpot) => BEARINGS.find((x) => x.bin === b.code)?.code ?? STOCK[(b.index * 7) % STOCK.length];
  const atlas = canvas(cols * cw, rows * ch, (g) => {
    g.textBaseline = "alphabetic";
    spots.forEach((b, i) => {
      const [x, y] = [(i % cols) * cw, Math.floor(i / cols) * ch];
      g.fillStyle = "#fcfcfa";
      g.fillRect(x, y, cw, ch);
      g.fillStyle = "#101418";
      g.font = `800 46px ${SANS}`;
      g.fillText(b.code, x + 10, y + 46);
      g.font = `600 19px ${SANS}`;
      g.fillText(nameOf(b), x + 10, y + 78, cw - 104);
      drawQr(g, b.code, x + cw - 90, y + 6, 84);
      cells.set([(i % cols) / cols, 1 - (Math.floor(i / cols) + 1) / rows], i * 2);
    });
  });
  const labelShape = bag.keep(new PlaneGeometry(0.172, 0.0645));
  labelShape.setAttribute("cell", new InstancedBufferAttribute(cells, 2));
  const labelPaint = bag.keep(new MeshStandardMaterial({ map: texture(bag, atlas), roughness: 0.35 }));
  labelPaint.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 cell;")
      .replace("#include <uv_vertex>", `#include <uv_vertex>\nvMapUv = uv * vec2(${(1 / cols).toFixed(6)}, ${(1 / rows).toFixed(6)}) + cell;`);
  };
  const labels = new InstancedMesh(labelShape, labelPaint, spots.length);
  spots.forEach((b) => {
    setBin(b, 0);
    binMesh.setColorAt(b.index, new Color(b.code.startsWith("B2") ? tones[0] : tones[Math.floor(r() * tones.length)]));
  });
  binMesh.castShadow = binMesh.receiveShadow = labels.receiveShadow = true;
  binMesh.frustumCulled = labels.frustumCulled = false;
  scene.add(binMesh, labels);

  const mine = new Set(BEARINGS.map((b) => b.bin));
  const fill = fillShapes(r);
  const small = [paint.zinc, paint.rubber, bag.keep(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 })), bag.keep(new MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }))];
  const [zincPlain, rubberPlain] = [bag.keep(new MeshStandardMaterial({ color: "#c2c7ca", metalness: 0.9, roughness: 0.38 })), bag.keep(new MeshStandardMaterial({ color: "#1a1b1d", roughness: 0.7 }))];
  const kinds: [BufferGeometry, Material, string[]][] = [
    [fill.bolts, zincPlain, ["#ffffff", "#e6d9b0"]],
    [fill.rings, rubberPlain, ["#ffffff"]],
    [fill.packets, small[2], ["#f1f1ee", "#c9a46f", "#dfe7ef", "#f3d9a0", "#c9a46f"]],
    [fill.tubes, small[3], ["#3a3f45", "#b9c0c6", "#23588f"]],
  ];
  const held = kinds.map(() => [] as BinSpot[]);
  spots.forEach((b) => {
    if (mine.has(b.code) || r() < 0.06) return;
    held[Math.floor(r() * kinds.length)].push(b);
  });
  kinds.forEach(([geo, mat, tint], k) => {
    const m = new InstancedMesh(bag.keep(geo), mat, held[k].length);
    held[k].forEach((b, i) => {
      const q = r() < 0.5 ? flat : new Quaternion(0, 1, 0, 0);
      m.setMatrixAt(i, at4.compose(new Vector3(b.at[0], b.at[1] + 0.004, b.at[2] - 0.015), q, one));
      m.setColorAt(i, new Color(tint[Math.floor(r() * tint.length)]));
    });
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    scene.add(m);
  });

  // delivery boxes: three abreast in each bearing bin
  const boxes = new Map<string, Object3D>();
  const binGroups = new Map<string, Group>();
  for (const b of BEARINGS) {
    const spot = spots.find((x) => x.code === b.bin)!;
    const g = new Group();
    g.position.set(...spot.at);
    s.boxes.filter((x) => x.code === b.code).forEach((x, i) => {
      const m = stockBoxModel(bag, paint, x);
      m.position.set((i - 1) * (BOX.w + 0.0035), BOX.h / 2 + 0.008, 0.095 + (i % 2) * 0.006);
      m.rotation.y = (r() - 0.5) * 0.05;
      m.name = x.id;
      g.add(m);
      boxes.set(x.id, m);
    });
    binGroups.set(b.bin, g);
    scene.add(g);
  }

  // big cartons on the bottom and top shelves
  const crate = new InstancedMesh(bag.keep(new BoxGeometry(1, 1, 1)), undefined, cartons.length);
  crate.material = [paint.cardboard, paint.cardboard, paint.taped, paint.cardboard, paint.cardboard, paint.cardboard] as unknown as Material;
  cartons.forEach((c, i) => {
    crate.setMatrixAt(i, at4.compose(new Vector3(...c.at), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), c.turn), new Vector3(...c.size)));
    const v = 0.82 + r() * 0.24;
    crate.setColorAt(i, new Color(v, v * (0.97 + r() * 0.03), v * (0.93 + r() * 0.07)));
  });
  crate.castShadow = crate.receiveShadow = true;
  crate.frustumCulled = false;
  scene.add(crate);
  const ship = bag.keep(new MeshStandardMaterial({
    roughness: 0.6,
    map: texture(bag, canvas(420, 300, (g) => {
      g.fillStyle = "#fbfbf9";
      g.fillRect(0, 0, 420, 300);
      g.fillStyle = "#15181b";
      g.font = `700 26px ${SANS}`;
      g.fillText("SPARE PARTS STORE", 20, 42);
      g.font = `500 20px ${SANS}`;
      g.fillText("Handle with care", 20, 72);
      g.fillRect(20, 88, 380, 3);
      bars(g, 20, 110, 380, 110, 5);
      g.font = `600 24px ${SANS}`;
      g.fillText("QTY 24    WT 8.4 kg", 20, 262);
    })),
  }));
  cartons.forEach((c) => r() < 0.6 && still.add(ship, new PlaneGeometry(0.11, 0.078), [c.at[0] + (r() - 0.5) * 0.06, c.at[1] + (r() - 0.4) * c.size[1] * 0.3, c.at[2] + c.size[2] / 2 + 0.0035 + Math.abs(Math.sin(c.turn)) * 0.04], [0, c.turn, 0]));

  // ---- ceiling: light panels, cable tray, pipes, a round duct and sprinklers
  const lamps: Vec[] = [];
  for (const z of [-2.95, -0.8, 1.6, 4.0]) for (const x of [-3.2, 0, 3.2]) lamps.push([x, 3.2, z]);
  for (const [x, y, z] of lamps) {
    still.add(paint.white, box(1.24, 0.06, 0.16, 0.012), [x, y + 0.035, z]).add(paint.lamp, box(1.2, 0.012, 0.12, 0.004), [x, y, z]);
    for (const e of [-0.45, 0.45]) still.add(paint.steel, new CylinderGeometry(0.0015, 0.0015, ROOM.high - y - 0.06, 6), [x + e, (ROOM.high + y + 0.06) / 2, z]);
  }
  for (const s2 of [-1, 1]) still.add(paint.zinc, box(0.004, 0.06, long, 0.001), [1.6 + s2 * 0.13, 3.33, cz]);
  for (let z = ROOM.back + 0.15; z < ROOM.front; z += 0.28) still.add(paint.zinc, box(0.26, 0.012, 0.022, 0.002), [1.6, 3.308, z]);
  for (let i = 0; i < 7; i++) still.add(i % 3 ? paint.rubber : paint.blue, new CylinderGeometry(0.008 + (i % 3) * 0.003, 0.008 + (i % 3) * 0.003, long, 8), [1.51 + i * 0.028, 3.325, cz], [Math.PI / 2, 0, 0]);
  still.add(paint.red, new CylinderGeometry(0.03, 0.03, long, 20), [-1.6, 3.36, cz], [Math.PI / 2, 0, 0]);
  for (const z of [-3, 0, 3]) {
    still.add(paint.red, new CylinderGeometry(0.014, 0.014, 0.16, 12), [-1.6, 3.27, z]).add(paint.steel, new CylinderGeometry(0.026, 0.026, 0.003, 20), [-1.6, 3.185, z]);
    still.add(paint.zinc, new TorusGeometry(0.036, 0.004, 8, 24), [-1.6, 3.36, z + 0.4]);
  }
  still.add(paint.zinc, new CylinderGeometry(0.17, 0.17, long, 40, 1), [-4.9, 3.24, cz], [Math.PI / 2, 0, 0]);
  for (let z = ROOM.back + 0.1; z < ROOM.front; z += 0.32) still.add(paint.zinc, new TorusGeometry(0.171, 0.005, 6, 40), [-4.9, 3.24, z]);

  // ---- door with its window, frame, closer, handle and push plate
  const door = -2.6;
  const fz = ROOM.front;
  still.add(paint.dark, box(1.14, 2.2, 0.07, 0.006), [door, 1.1, fz]).add(paint.blue, box(1.0, 2.1, 0.06, 0.004), [door, 1.05, fz - 0.02]);
  still.add(paint.black, box(0.36, 0.56, 0.012, 0.006), [door, 1.52, fz - 0.052]).add(paint.glass, box(0.3, 0.5, 0.006, 0.002), [door, 1.52, fz - 0.06]);
  still.add(paint.steel, box(0.96, 0.24, 0.004, 0.001), [door, 0.16, fz - 0.053]).add(paint.steel, box(0.05, 0.2, 0.006, 0.002), [door + 0.42, 1.02, fz - 0.053]);
  still.add(paint.steel, new CylinderGeometry(0.01, 0.01, 0.13, 16), [door + 0.37, 1.05, fz - 0.105], [0, 0, Math.PI / 2]).add(paint.steel, new CylinderGeometry(0.01, 0.01, 0.055, 16), [door + 0.42, 1.05, fz - 0.08], [Math.PI / 2, 0, 0]);
  still.add(paint.zinc, box(0.22, 0.055, 0.045, 0.006), [door - 0.2, 2.03, fz - 0.075]);
  add(sign(bag, 0.42, 0.17, (g, W, H) => {
    g.fillStyle = "#0c8a4d";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#fff";
    g.font = `800 ${H * 0.62}px ${SANS}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("EXIT", W / 2, H * 0.54);
  }, 900, { glow: 0.9 }), [door, 2.42, fz - 0.03], Math.PI);

  // ---- safety gear by the door, on the left wall
  const lx = -ROOM.x;
  const gear = new Group();
  add(gear, [lx + 0.02, 0, 3.7], Math.PI / 2);
  const g1 = new Batch(bag);
  g1.add(paint.white, box(1.5, 1.05, 0.018, 0.003), [0, 1.62, 0.009]).add(paint.steel, box(1.52, 0.02, 0.026, 0.004), [0, 2.15, 0.012]).add(paint.steel, box(1.52, 0.02, 0.026, 0.004), [0, 1.09, 0.012]);
  for (const x of [-0.42, 0.05]) g1.add(paint.steel, new CylinderGeometry(0.006, 0.006, 0.1, 12), [x, 1.955, 0.06], [Math.PI / 2, 0, 0]).add(paint.steel, new SphereGeometry(0.01, 14, 10), [x, 1.955, 0.11]);
  // the shoe rack
  for (const y of [0.1, 0.36]) {
    for (let i = 0; i < 7; i++) g1.add(paint.steel, new CylinderGeometry(0.007, 0.007, 1.18, 12), [0, y, 0.06 + i * 0.045], [0, 0, Math.PI / 2]);
    for (const x of [-0.6, 0.6]) g1.add(paint.dark, box(0.025, 0.025, 0.34, 0.004), [x, y, 0.19]);
  }
  for (const x of [-0.6, 0.6]) for (const z of [0.04, 0.34]) g1.add(paint.dark, box(0.025, 0.5, 0.025, 0.004), [x, 0.25, z]);
  g1.into(gear);
  walls.push({ x0: lx, x1: lx + 0.42, z0: 2.95, z1: 4.45 });
  const pictogram = (what: string, x: number, icon: (g: CanvasRenderingContext2D) => void) =>
    add(sign(bag, 0.17, 0.225, (g, W, H) => {
      g.fillStyle = "#fff";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#0b57a4";
      g.beginPath();
      g.arc(W / 2, W * 0.5, W * 0.45, 0, 7);
      g.fill();
      g.save();
      g.translate(W / 2, W * 0.5);
      g.scale(W / 100, W / 100);
      g.fillStyle = g.strokeStyle = "#fff";
      icon(g);
      g.restore();
      g.fillStyle = "#101418";
      g.font = `700 ${H * 0.085}px ${SANS}`;
      g.textAlign = "center";
      g.fillText(what, W / 2, H * 0.93);
    }, 1800), [x, 1.99, 0.02], 0, gear);
  pictogram("Safety shoes", -0.62, (g) => {
    g.beginPath();
    g.moveTo(-22, -20); g.lineTo(-2, -20); g.lineTo(2, -4); g.quadraticCurveTo(26, 0, 27, 14); g.lineTo(-22, 14); g.fill();
    g.fillRect(-23, 17, 51, 6);
  });
  pictogram("Hi-vis vest", -0.2, (g) => {
    g.beginPath();
    g.moveTo(-22, -24); g.lineTo(-8, -28); g.lineTo(0, -8); g.lineTo(8, -28); g.lineTo(22, -24); g.lineTo(19, 28); g.lineTo(-19, 28); g.fill();
    g.fillStyle = "#0b57a4";
    g.fillRect(-20, 4, 40, 4); g.fillRect(-20, 14, 40, 4);
  });
  pictogram("Gloves", 0.42, (g) => {
    g.beginPath();
    g.roundRect(-15, -4, 28, 32, 6); g.fill();
    for (let i = 0; i < 4; i++) { g.beginPath(); g.roundRect(-15 + i * 7.2, -26 + (i % 3) * 3, 6, 28, 3); g.fill(); }
    g.save(); g.translate(14, 10); g.rotate(0.7); g.beginPath(); g.roundRect(-3, -20, 7, 24, 3); g.fill(); g.restore();
  });
  const vest = add(vestModel(bag, paint), [0.05, 1.86, 0.075], 0, gear);
  add(vestModel(bag, paint), [-0.42, 1.86, 0.075], 0, gear).scale.set(0.96, 1.04, 1);
  const gloves = add(gloveModel(bag, paint), [0.52, 1.5, 0.068], 0, gear);
  const pair = new Group();
  for (const side of [-1, 1]) {
    const one2 = shoeModel(bag, paint);
    one2.position.set(side * 0.058, 0, 0);
    one2.rotation.y = side * 0.05;
    pair.add(one2);
  }
  add(pair, [0.02, 0.377, 0.2], 0, gear);
  for (const [x, y] of [[-0.38, 0.117], [0.1, 0.117], [0.4, 0.377]]) {
    const p2 = new Group();
    for (const side of [-1, 1]) add(shoeModel(bag, paint), [side * 0.058, 0, 0], side * 0.04, p2);
    add(p2, [x, y, 0.2], 0, gear);
  }
  things.push(
    { id: "shoes", name: "Safety shoes", object: pair, at: [lx + 0.25, 0.42, 3.68], stand: [lx + 1.35, 3.68] },
    { id: "vest", name: "Hi-vis vest", object: vest, at: [lx + 0.1, 1.5, 3.65], stand: [lx + 1.3, 3.65] },
    { id: "gloves", name: "Gloves", object: gloves, at: [lx + 0.1, 1.5, 3.18], stand: [lx + 1.05, 3.2] },
  );
  add(sign(bag, 0.62, 0.3, (g, W, H) => {
    g.fillStyle = "#0b57a4";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#fff";
    g.font = `800 ${H * 0.2}px ${SANS}`;
    g.fillText("SAFETY GEAR", W * 0.06, H * 0.32);
    g.font = `600 ${H * 0.145}px ${SANS}`;
    g.fillText("Put on all three before", W * 0.06, H * 0.6);
    g.fillText("you go past the yellow line", W * 0.06, H * 0.82);
  }, 1100), [lx + 0.012, 2.4, 3.7], Math.PI / 2);

  // ---- counter: the job card, the handover tray, a screen with the parts list
  const [kx, kz] = [2.55, 2.75];
  still.add(paint.wood, box(2.7, 0.036, 0.72, 0.006), [kx, 0.982, kz]).add(paint.steel, box(2.71, 0.03, 0.004, 0.001), [kx, 0.982, kz + 0.362]);
  still.add(paint.rack, box(2.6, 0.86, 0.02, 0.003), [kx, 0.53, kz + 0.29]).add(paint.dark, box(2.56, 0.1, 0.5, 0.004), [kx, 0.05, kz]);
  for (const x of [-1.28, 1.28]) still.add(paint.rack, box(0.03, 0.9, 0.62, 0.003), [kx + x, 0.51, kz]);
  for (const x of [-0.65, 0, 0.65]) still.add(paint.skirting, box(0.006, 0.86, 0.004, 0.001), [kx + x, 0.53, kz + 0.301]);
  walls.push({ x0: kx - 1.35, x1: kx + 1.35, z0: kz - 0.36, z1: kz + 0.36 });
  const top = 1.0;
  const card = new Group();
  const cb = new Batch(bag);
  cb.add(paint.wood, box(0.235, 0.004, 0.325, 0.002)).add(paint.steel, box(0.11, 0.004, 0.032, 0.0015), [0, 0.005, -0.148]).add(paint.steel, new CylinderGeometry(0.006, 0.006, 0.1, 16), [0, 0.011, -0.155], [0, 0, Math.PI / 2]).add(paint.steel, box(0.05, 0.003, 0.028, 0.001), [0, 0.014, -0.168], [0.5, 0, 0]);
  cb.into(card);
  const paper = sign(bag, 0.21, 0.29, (g, W, H) => {
    g.fillStyle = "#fdfdfb";
    g.fillRect(0, 0, W, H);
    const x = W * 0.07;
    g.fillStyle = "#b5161d";
    g.fillRect(0, 0, W, H * 0.085);
    g.fillStyle = "#fff";
    g.font = `800 ${H * 0.036}px ${SANS}`;
    g.fillText("URGENT · MACHINE STOPPED", x, H * 0.057);
    g.fillStyle = "#14181c";
    g.font = `800 ${H * 0.05}px ${SANS}`;
    g.fillText("Parts request", x, H * 0.155);
    const row = (label: string, value: string, y: number, hand = true) => {
      g.fillStyle = "#5a6068";
      g.font = `600 ${H * 0.022}px ${SANS}`;
      g.fillText(label, x, H * y);
      g.fillStyle = hand ? "#1c2f7a" : "#14181c";
      g.font = hand ? `600 ${H * 0.041}px "Segoe Print", "Bradley Hand", cursive` : `700 ${H * 0.034}px ${SANS}`;
      g.fillText(value, x, H * (y + 0.047));
      g.fillStyle = "#c5c9ce";
      g.fillRect(x, H * (y + 0.062), W * 0.86, 2);
    };
    row("Job number", s.job, 0.21, false);
    row("Machine", s.machine, 0.3);
    row("What is wrong", "Bearing seized, shaft hot", 0.4);
    row("Part needed", "Bearing, same as old one", 0.5);
    row("How many", `${s.need} pcs`, 0.6);
    row("Note", "Old bearing is on the bench.", 0.7);
    g.fillStyle = "#1c2f7a";
    g.font = `600 ${H * 0.04}px "Segoe Print", "Bradley Hand", cursive`;
    g.fillText("Code is rubbed off!", x, H * 0.815);
    g.fillStyle = "#5a6068";
    g.font = `600 ${H * 0.022}px ${SANS}`;
    g.fillText("Requested by: Maintenance, shift A", x, H * 0.92);
  }, 4200, { roughness: 0.9 });
  paper.rotation.x = -Math.PI / 2;
  paper.position.set(0, 0.0032, 0.008);
  card.add(paper);
  add(card, [kx - 0.85, top + 0.002, kz + 0.1], 0.12);
  things.push({ id: "job", name: "Job card", object: card, at: [kx - 0.85, top, kz + 0.1], stand: [kx - 0.85, kz + 0.95] });

  const tray = new Group();
  const tb = new Batch(bag);
  tb.add(paint.green, box(0.44, 0.006, 0.31, 0.002), [0, 0.003, 0]);
  for (const k of [-1, 1]) tb.add(paint.green, box(0.44, 0.055, 0.006, 0.002), [0, 0.028, k * 0.155], [k * 0.12, 0, 0]).add(paint.green, box(0.006, 0.055, 0.31, 0.002), [k * 0.22, 0.028, 0], [0, 0, -k * 0.12]);
  tb.into(tray);
  add(sign(bag, 0.2, 0.034, (g, W, H) => {
    g.fillStyle = "#fff";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#14181c";
    g.font = `800 ${H * 0.5}px ${SANS}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("HAND OVER HERE", W / 2, H * 0.55);
  }, 3000), [0, 0.031, 0.1645], 0, tray).rotation.x = 0.12;
  add(tray, [kx + 0.05, top + 0.001, kz + 0.1]);
  things.push({ id: "tray", name: "Hand-over tray", object: tray, at: [kx + 0.05, top + 0.05, kz + 0.1], stand: [kx + 0.05, kz + 0.95] });

  const pc = new Group();
  const p3 = new Batch(bag);
  p3.add(paint.black, box(0.54, 0.325, 0.022, 0.006), [0, 0.32, 0]).add(paint.black, box(0.2, 0.12, 0.03, 0.01), [0, 0.32, -0.022]).add(paint.dark, box(0.035, 0.25, 0.025, 0.006), [0, 0.18, -0.045], [0.1, 0, 0]).add(paint.dark, box(0.24, 0.01, 0.17, 0.004), [0, 0.006, -0.02]);
  p3.add(paint.black, box(0.43, 0.014, 0.135, 0.005), [-0.02, 0.009, 0.21], [0.05, 0, 0]);
  for (let y = 0; y < 5; y++) for (let x = 0; x < (y === 4 ? 6 : 15); x++) p3.add(paint.dark, box(y === 4 && x === 3 ? 0.13 : 0.023, 0.007, 0.02, 0.002), [-0.215 + x * 0.0268 + (y === 4 && x > 3 ? 0.11 : y === 4 && x === 3 ? 0.055 : 0), 0.021 - y * 0.001, 0.158 + y * 0.0245], [0.05, 0, 0]);
  p3.add(paint.black, new SphereGeometry(0.03, 24, 14), [0.27, 0.006, 0.21], [0, 0, 0], [1, 0.55, 1.75]).add(paint.dark, box(0.24, 0.002, 0.2, 0.001), [0.29, 0.001, 0.21]);
  p3.into(pc);
  add(sign(bag, 0.515, 0.295, (g, W, H) => {
    g.fillStyle = "#f7f8fa";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#eceef2";
    g.fillRect(0, 0, W * 0.2, H);
    g.fillStyle = "#3e63dd";
    g.beginPath(); g.roundRect(W * 0.02, H * 0.04, W * 0.035, W * 0.035, 6); g.fill();
    g.fillStyle = "#1c2024";
    g.font = `700 ${H * 0.045}px ${SANS}`;
    g.fillText("Parts", W * 0.235, H * 0.11);
    g.font = `500 ${H * 0.03}px ${SANS}`;
    ["Home", "Take stock", "Parts", "Stock count", "Restock", "History"].forEach((t, i) => g.fillText(t, W * 0.035, H * (0.2 + i * 0.075)));
    for (let i = 0; i < 10; i++) {
      const y = H * (0.19 + i * 0.078);
      g.fillStyle = "#fff";
      g.fillRect(W * 0.235, y, W * 0.74, H * 0.066);
      g.fillStyle = "#c9ced8"; g.fillRect(W * 0.245, y + H * 0.012, H * 0.042, H * 0.042);
      g.fillStyle = "#1c2024"; g.fillText(STOCK[i], W * 0.29, y + H * 0.043);
      g.fillStyle = "#60646c"; g.fillText(`A1-${i + 1}`, W * 0.64, y + H * 0.043);
      g.fillStyle = i % 4 === 2 ? "#ffdbdc" : "#daf1db";
      g.beginPath(); g.roundRect(W * 0.8, y + H * 0.014, W * 0.13, H * 0.04, 6); g.fill();
      g.fillStyle = i % 4 === 2 ? "#ce2c31" : "#2a7e3b"; g.fillText(i % 4 === 2 ? "Out of stock" : "In stock", W * 0.815, y + H * 0.043);
    }
  }, 2600, { glow: 0.75, roughness: 0.25 }), [0, 0.32, 0.0116], 0, pc);
  add(pc, [kx + 0.88, top, kz - 0.06], -0.25);
  still.add(paint.dark, turned([[0, 0], [0.036, 0], [0.038, 0.1], [0.035, 0.1], [0.033, 0.006], [0, 0.006]], 32), [kx - 1.2, top, kz - 0.18]);
  for (let i = 0; i < 4; i++) still.add([paint.blue, paint.red, paint.black, paint.yellow][i], new CylinderGeometry(0.004, 0.004, 0.14, 10), [kx - 1.2 + Math.cos(i * 1.7) * 0.016, top + 0.085, kz - 0.18 + Math.sin(i * 1.7) * 0.016], [Math.sin(i * 1.7) * 0.2, 0, -Math.cos(i * 1.7) * 0.2]);

  // ---- workbench against the right wall: worn bearing, caliper, tools on a board
  const [bx, bz] = [ROOM.x - 0.4, 4.15];
  still.add(paint.wood, box(0.74, 0.05, 1.9, 0.006), [bx, 0.9, bz]);
  for (const x of [-0.31, 0.31]) for (const z of [-0.88, 0.88]) still.add(paint.blue, box(0.05, 0.875, 0.05, 0.004), [bx + x, 0.4375, bz + z]);
  still.add(paint.blue, box(0.64, 0.004, 1.78, 0.001), [bx, 0.22, bz]).add(paint.blue, box(0.03, 0.09, 1.78, 0.003), [bx - 0.31, 0.83, bz]);
  for (let i = 0; i < 3; i++) still.add(paint.rack, box(0.5, 0.15, 0.46, 0.004), [bx - 0.02, 0.78 - i * 0.16, bz + 0.62]).add(paint.steel, box(0.012, 0.014, 0.2, 0.004), [bx - 0.285, 0.8 - i * 0.16, bz + 0.62]);
  still.add(paint.cardboard, box(0.36, 0.26, 0.4, 0.003), [bx, 0.353, bz - 0.2]).add(paint.black, box(0.3, 0.2, 0.3, 0.01), [bx, 0.323, bz - 0.62]);
  walls.push({ x0: bx - 0.38, x1: ROOM.x, z0: bz - 0.96, z1: bz + 0.96 });
  const deck = 0.925;
  const holes = canvas(256, 256, (g) => {
    g.fillStyle = "#c9cfd3"; g.fillRect(0, 0, 256, 256);
    g.fillStyle = "#23272b";
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.beginPath(); g.arc(32 + x * 64, 32 + y * 64, 11, 0, 7); g.fill(); }
  });
  const peg = bag.keep(new MeshStandardMaterial({ map: texture(bag, holes, { repeat: [17, 7] }), roughness: 0.6 }));
  still.add(peg, new PlaneGeometry(1.8, 0.75), [ROOM.x - 0.02, 1.5, bz], [0, -Math.PI / 2, 0]);
  const wallX = ROOM.x - 0.04;
  for (let i = 0; i < 6; i++) {
    // spanners, small to large
    const [len, z] = [0.14 + i * 0.022, bz - 0.78 + i * 0.075];
    still.add(paint.steel, box(0.006, len, 0.012, 0.002), [wallX, 1.7 - len / 2, z]).add(paint.steel, new TorusGeometry(0.011 + i * 0.001, 0.0042, 8, 20), [wallX, 1.71, z], [0, Math.PI / 2, 0]).add(paint.steel, new TorusGeometry(0.012 + i * 0.001, 0.0045, 8, 20, 4.6), [wallX, 1.69 - len, z], [2.4, Math.PI / 2, 0, ]);
  }
  for (let i = 0; i < 5; i++) {
    const z = bz - 0.22 + i * 0.075;
    still.add(i % 2 ? paint.red : paint.yellow, turned([[0, 0], [0.012, 0.004], [0.0145, 0.03], [0.011, 0.07], [0.0135, 0.09], [0.008, 0.1], [0, 0.1]], 20), [wallX - 0.01, 1.62, z]).add(paint.steel, new CylinderGeometry(0.0032, 0.0032, 0.13, 10), [wallX - 0.01, 1.56, z]);
  }
  still.add(paint.wood, new CylinderGeometry(0.012, 0.015, 0.3, 16), [wallX - 0.01, 1.52, bz + 0.3]).add(paint.steel, box(0.03, 0.032, 0.11, 0.006), [wallX - 0.01, 1.68, bz + 0.3]);
  still.add(paint.black, new TorusGeometry(0.09, 0.011, 10, 48), [wallX - 0.01, 1.55, bz + 0.52], [0, Math.PI / 2, 0]).add(paint.black, new TorusGeometry(0.082, 0.011, 10, 48), [wallX - 0.026, 1.54, bz + 0.53], [0, Math.PI / 2, 0]);
  // the vice
  still.add(paint.blue, box(0.12, 0.07, 0.16, 0.012), [bx - 0.18, deck + 0.035, bz + 0.68]).add(paint.blue, box(0.06, 0.09, 0.14, 0.01), [bx - 0.12, deck + 0.11, bz + 0.68]).add(paint.blue, box(0.045, 0.09, 0.14, 0.01), [bx - 0.235, deck + 0.11, bz + 0.68]);
  still.add(paint.steel, box(0.012, 0.035, 0.145, 0.002), [bx - 0.156, deck + 0.14, bz + 0.68]).add(paint.steel, box(0.012, 0.035, 0.145, 0.002), [bx - 0.206, deck + 0.14, bz + 0.68]).add(paint.steel, new CylinderGeometry(0.013, 0.013, 0.16, 20), [bx - 0.31, deck + 0.08, bz + 0.68], [0, 0, Math.PI / 2]).add(paint.steel, new CylinderGeometry(0.005, 0.005, 0.18, 12), [bx - 0.385, deck + 0.08, bz + 0.68], [0.6, 0, 0]);
  // oil can, cloth and the bench mat
  still.add(paint.red, turned([[0, 0], [0.035, 0], [0.036, 0.004], [0.036, 0.075], [0.012, 0.1], [0.01, 0.112], [0, 0.112]], 32), [bx + 0.2, deck, bz + 0.33]).add(paint.steel, new CylinderGeometry(0.0015, 0.004, 0.16, 10), [bx + 0.165, deck + 0.17, bz + 0.33], [0, 0, 0.45]);
  still.add(paint.rubber, box(0.42, 0.004, 0.6, 0.002), [bx - 0.09, deck + 0.002, bz - 0.25]);
  const spot = bearing(s.code);
  const half = spot.width / 2000;
  const worn = new Group();
  const wornModel = bearingModel(bag, paint, spot, true);
  worn.add(wornModel);
  add(worn, [bx - 0.14, deck + 0.004 + half, bz - 0.25], -Math.PI / 2);
  things.push({ id: "worn", name: "Worn bearing", object: worn, at: [bx - 0.14, deck + 0.02, bz - 0.25], stand: [bx - 0.85, bz - 0.25] });
  const caliper = caliperModel(bag, paint);
  const rest = { at: new Vector3(bx - 0.03, deck + 0.0095, bz - 0.32), turn: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -Math.PI / 2).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2)) };
  caliper.group.position.copy(rest.at);
  caliper.group.quaternion.copy(rest.turn);
  scene.add(caliper.group);

  // ---- trolley beside rack B, with the red bin for damaged stock
  const [tx, tz] = [4.35, -2.75];
  for (const y of [0.22, 0.86]) {
    still.add(paint.zinc, box(0.7, 0.004, 0.45, 0.001), [tx, y, tz]);
    for (const k of [-1, 1]) still.add(paint.zinc, box(0.7, 0.05, 0.004, 0.001), [tx, y + 0.02, tz + k * 0.225]).add(paint.zinc, box(0.004, 0.05, 0.45, 0.001), [tx + k * 0.35, y + 0.02, tz]);
  }
  for (const x of [-0.35, 0.35]) for (const z of [-0.22, 0.22]) {
    still.add(paint.steel, new CylinderGeometry(0.012, 0.012, 0.86, 16), [tx + x, 0.53, tz + z]);
    still.add(paint.rubber, new CylinderGeometry(0.05, 0.05, 0.028, 28), [tx + x, 0.05, tz + z], [Math.PI / 2, 0, 0.3]).add(paint.steel, box(0.035, 0.05, 0.044, 0.004), [tx + x, 0.09, tz + z]);
  }
  still.add(paint.steel, new CylinderGeometry(0.012, 0.012, 0.45, 16), [tx - 0.4, 0.98, tz], [Math.PI / 2, 0, 0]);
  for (const k of [-1, 1]) still.add(paint.steel, new CylinderGeometry(0.01, 0.01, 0.1, 12), [tx - 0.375, 0.96, tz + k * 0.215], [0, 0, 0.9]);
  walls.push({ x0: tx - 0.42, x1: tx + 0.4, z0: tz - 0.25, z1: tz + 0.25 });
  const red = new Group();
  const rb = new Batch(bag);
  rb.add(paint.binRed, box(0.4, 0.005, 0.32, 0.002), [0, 0.003, 0]);
  for (const k of [-1, 1]) {
    rb.add(paint.binRed, box(0.42, 0.18, 0.005, 0.002), [0, 0.09, k * 0.165], [k * 0.06, 0, 0]).add(paint.binRed, box(0.005, 0.18, 0.32, 0.002), [k * 0.205, 0.09, 0], [0, 0, -k * 0.06]);
    rb.add(paint.binRed, box(0.45, 0.014, 0.018, 0.004), [0, 0.18, k * 0.176]).add(paint.binRed, box(0.018, 0.014, 0.36, 0.004), [k * 0.217, 0.18, 0]);
  }
  rb.into(red);
  add(sign(bag, 0.3, 0.1, (g, W, H) => {
    g.fillStyle = "#fff";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#b5161d";
    g.font = `800 ${H * 0.42}px ${SANS}`;
    g.textAlign = "center";
    g.fillText("DAMAGED", W / 2, H * 0.45);
    g.fillStyle = "#14181c";
    g.font = `700 ${H * 0.27}px ${SANS}`;
    g.fillText("Do not use", W / 2, H * 0.84);
  }, 2200), [0, 0.095, 0.1735], 0, red).rotation.x = 0.06;
  add(red, [tx + 0.08, 0.864, tz]);
  things.push({ id: "red", name: "Red bin for damaged stock", object: red, at: [tx + 0.08, 0.95, tz], stand: [3.6, -2.7] });

  // ---- what every store collects: extinguisher, clock, ladder, a wrapped pallet, a waste bin
  const ex = lx + 0.1;
  still.add(paint.red, turned([[0, 0], [0.07, 0], [0.078, 0.012], [0.078, 0.4], [0.066, 0.45], [0.026, 0.485], [0.022, 0.5], [0, 0.5]], 40), [ex, 0.75, 1.75]).add(paint.steel, new CylinderGeometry(0.02, 0.024, 0.04, 20), [ex, 1.265, 1.75]).add(paint.black, box(0.02, 0.014, 0.13, 0.004), [ex, 1.3, 1.78], [-0.25, 0, 0]).add(paint.black, new TorusGeometry(0.13, 0.009, 10, 30, 2.2), [ex + 0.02, 1.13, 1.79], [0, Math.PI / 2, 0]).add(paint.black, new CylinderGeometry(0.009, 0.02, 0.14, 16), [ex + 0.02, 1.0, 1.89]);
  add(sign(bag, 0.14, 0.17, (g, W, H) => {
    g.fillStyle = "#f3f3ee"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#b5161d"; g.fillRect(0, 0, W, H * 0.24);
    g.fillStyle = "#fff"; g.font = `800 ${H * 0.12}px ${SANS}`; g.fillText("ABC POWDER", W * 0.08, H * 0.17);
    g.fillStyle = "#222"; g.font = `600 ${H * 0.065}px ${SANS}`;
    ["1  Pull the pin", "2  Aim at the base", "3  Squeeze", "4  Sweep side to side"].forEach((t, i) => g.fillText(t, W * 0.08, H * (0.4 + i * 0.15)));
  }, 2200), [ex + 0.0795, 1.02, 1.75], Math.PI / 2).scale.set(0.6, 1, 1);
  add(sign(bag, 0.2, 0.2, (g, W, H) => {
    g.fillStyle = "#c4161d"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#fff"; g.font = `800 ${H * 0.17}px ${SANS}`; g.textAlign = "center";
    g.fillText("FIRE", W / 2, H * 0.45); g.fillText("EXTINGUISHER", W / 2, H * 0.66, W * 0.86);
  }, 1600), [lx + 0.012, 1.85, 1.75], Math.PI / 2);
  still.add(paint.black, turned([[0, 0], [0.16, 0], [0.165, 0.01], [0.165, 0.035], [0.15, 0.04], [0.148, 0.02], [0, 0.02]], 56), [0.9, 2.55, fz], [-Math.PI / 2, 0, 0]);
  const clock = sign(bag, 0.296, 0.296, (g, W) => {
    g.fillStyle = "#fcfcfa"; g.beginPath(); g.arc(W / 2, W / 2, W / 2, 0, 7); g.fill();
    g.translate(W / 2, W / 2);
    g.fillStyle = "#15181b"; g.font = `700 ${W * 0.1}px ${SANS}`; g.textAlign = "center"; g.textBaseline = "middle";
    for (let i = 1; i <= 60; i++) { const a = (i * Math.PI) / 30; g.save(); g.rotate(a); g.fillRect(-W * (i % 5 ? 0.002 : 0.005), -W * 0.485, W * (i % 5 ? 0.004 : 0.01), W * (i % 5 ? 0.02 : 0.035)); g.restore(); if (i % 5 === 0) g.fillText(String(i / 5), Math.sin(a) * W * 0.385, -Math.cos(a) * W * 0.385); }
    const now = new Date();
    const hand = (a: number, l: number, t: number) => { g.save(); g.rotate(a); g.fillRect(-t / 2, -l, t, l * 1.15); g.restore(); };
    hand(((now.getHours() % 12) + now.getMinutes() / 60) * (Math.PI / 6), W * 0.25, W * 0.022);
    hand(now.getMinutes() * (Math.PI / 30), W * 0.38, W * 0.014);
  }, 1800);
  (clock.material as MeshStandardMaterial).alphaTest = 0.5;
  add(clock, [0.9, 2.55, fz - 0.022], Math.PI);
  // step ladder in the side aisle
  const lad = new Batch(bag);
  for (const k of [-1, 1]) lad.add(paint.steel, box(0.05, 1.3, 0.022, 0.003), [k * 0.22, 0.63, 0.16], [-0.26, 0, 0]).add(paint.steel, box(0.03, 1.12, 0.02, 0.003), [k * 0.2, 0.55, -0.2], [0.2, 0, 0]);
  for (let i = 0; i < 4; i++) lad.add(paint.rubber, box(0.42, 0.018, 0.13 + (i === 3 ? 0.14 : 0), 0.004), [0, 0.26 + i * 0.27, 0.26 - i * 0.071 - (i === 3 ? 0.05 : 0)]);
  lad.add(paint.yellow, box(0.45, 0.03, 0.03, 0.006), [0, 1.27, -0.01]);
  const ladder = new Group();
  lad.into(ladder);
  add(ladder, [-5.45, 0, -2.0], 1.2);
  walls.push({ x0: -5.75, x1: -5.1, z0: -2.3, z1: -1.7 });
  // pallet with cartons under stretch wrap
  const pal = new Batch(bag);
  for (let i = 0; i < 7; i++) pal.add(paint.wood, box(1.0, 0.02, 0.095, 0.002), [0, 0.134, -0.36 + i * 0.12]);
  for (const z of [-0.36, 0, 0.36]) { pal.add(paint.wood, box(1.0, 0.02, 0.095, 0.002), [0, 0.01, z]); for (const x of [-0.44, 0, 0.44]) pal.add(paint.wood, box(0.11, 0.095, 0.095, 0.002), [x, 0.067, z]); }
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) for (let z = 0; z < 2; z++) if (y < 2 || x + z < 3) pal.add(paint.cardboard, box(0.305, 0.27, 0.37, 0.003), [(x - 1) * 0.312 + (r() - 0.5) * 0.008, 0.285 + y * 0.275, (z - 0.5) * 0.38]);
  pal.add(ship, new PlaneGeometry(0.11, 0.078), [-0.3, 0.62, 0.378]).add(ship, new PlaneGeometry(0.11, 0.078), [0.02, 0.34, 0.378]).add(ship, new PlaneGeometry(0.11, 0.078), [0.33, 0.62, 0.378]);
  pal.add(paint.wrap, box(0.965, 0.84, 0.79, 0.02), [0, 0.57, 0]);
  const pallet = new Group();
  pal.into(pallet);
  add(pallet, [-0.35, 0, 4.7], Math.PI + 0.06);
  walls.push({ x0: -0.9, x1: 0.2, z0: 4.2, z1: 5.3 });
  still.add(paint.dark, turned([[0, 0], [0.15, 0], [0.19, 0.55], [0.2, 0.56], [0.195, 0.57], [0.18, 0.555], [0.142, 0.012], [0, 0.012]], 40), [4.75, 0, 5.1]);
  walls.push({ x0: 4.55, x1: 4.95, z0: 4.9, z1: 5.3 });
  // switch box and conduit
  still.add(paint.pale, box(0.09, 0.09, 0.03, 0.006), [door + 0.85, 1.2, fz - 0.015]).add(paint.pale, box(0.034, 0.05, 0.012, 0.004), [door + 0.85, 1.2, fz - 0.034], [0.12, 0, 0]).add(paint.zinc, new CylinderGeometry(0.01, 0.01, 2.2, 12), [door + 0.85, 2.35, fz - 0.015]);
  still.add(paint.rack, box(0.5, 0.75, 0.16, 0.006), [lx + 0.08, 1.6, 0.2], [0, Math.PI / 2, 0]).add(paint.black, box(0.03, 0.09, 0.03, 0.005), [lx + 0.17, 1.6, 0.0]);

  still.into(scene);

  const lights: SpotLight[] = [];
  // ---- light: soft pools from the ceiling, the rest is bounced (see the environment picture in world.ts)
  for (const [x, z] of [[-3, -2.6], [3, -2.6], [-3.3, 3.2], [3, 3.6]]) {
    const l = new SpotLight("#f6f9ff", 30, 10, 1.42, 1, 1.6);
    l.position.set(x, 3.15, z);
    l.target.position.set(x * 0.97, 0, z - 0.05);
    l.castShadow = true;
    l.shadow.mapSize.set(2048, 2048);
    l.shadow.camera.near = 0.3;
    l.shadow.bias = -0.0004;
    l.shadow.normalBias = 0.012;
    l.shadow.radius = 5;
    l.shadow.autoUpdate = false;
    lights.push(l);
    scene.add(l, l.target);
    bag.keep(l);
  }

  return { paint, spots, walls, things, binMesh, labels, binGroups, boxes, setBin, caliper, worn, wornModel, rest, red, tray, lights };
}
export type Built = ReturnType<typeof buildRoom>;
