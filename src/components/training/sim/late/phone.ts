import { BufferAttribute, BufferGeometry, CatmullRomCurve3, CylinderGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, TubeGeometry, Vector3, type Object3D } from "three";
import { Batch, box, canvas, join, plate, texture, turned, type Bag } from "../kit";
import type { Paint } from "../paint";
import { live, SANS, text, type Draw } from "./live";

/** A coiled cord between two points that hangs through a little and stretches with the handset. */
function coil(bag: Bag, mat: MeshStandardMaterial) {
  const [TURNS, SEG, SIDES] = [30, 9, 5];
  const n = TURNS * SEG + 1;
  const pos = new Float32Array(n * SIDES * 3);
  const nor = new Float32Array(n * SIDES * 3);
  const idx: number[] = [];
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < SIDES; k++) {
      const [a, b, c, d] = [i * SIDES + k, i * SIDES + ((k + 1) % SIDES), (i + 1) * SIDES + k, (i + 1) * SIDES + ((k + 1) % SIDES)];
      idx.push(a, b, c, b, d, c);
    }
  const geo = bag.keep(new BufferGeometry());
  geo.setAttribute("position", new BufferAttribute(pos, 3));
  geo.setAttribute("normal", new BufferAttribute(nor, 3));
  geo.setIndex(idx);
  const mesh = new Mesh(geo, mat);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const [p, t, u, v, o, q] = Array.from({ length: 6 }, () => new Vector3());
  return {
    mesh,
    /** from the body `a` through a low point `m` to the handset `b` */
    set(a: Vector3, m: Vector3, b: Vector3) {
      for (let i = 0; i < n; i++) {
        const s = i / (n - 1);
        p.copy(a).multiplyScalar((1 - s) ** 2).addScaledVector(m, 2 * s * (1 - s)).addScaledVector(b, s * s);
        t.copy(m).sub(a).multiplyScalar(1 - s).addScaledVector(q.copy(b).sub(m), s).normalize();
        u.set(0, 1, 0).cross(t).normalize();
        v.copy(t).cross(u);
        const turn = (i / SEG) * Math.PI * 2;
        // straight for the last bit, where it goes into its plug
        const R = 0.0042 * Math.min(1, Math.min(i, n - 1 - i) / 12);
        o.copy(u).multiplyScalar(Math.cos(turn)).addScaledVector(v, Math.sin(turn));
        for (let k = 0; k < SIDES; k++) {
          const f = (k / SIDES) * Math.PI * 2;
          q.copy(o).multiplyScalar(Math.cos(f)).addScaledVector(t, Math.sin(f));
          const at = (i * SIDES + k) * 3;
          q.toArray(nor, at);
          pos[at] = p.x + o.x * R + q.x * 0.0013;
          pos[at + 1] = p.y + o.y * R + q.y * 0.0013;
          pos[at + 2] = p.z + o.z * R + q.z * 0.0013;
        }
      }
      geo.getAttribute("position").needsUpdate = geo.getAttribute("normal").needsUpdate = true;
    },
  };
}

export const LINES = ["SELAT BEARINGS", "MAINTENANCE", "PRODUCTION"] as const;

/** A desk phone: handset with its cord, display, keypad, three keys with paper names, and the red ring light. */
export function phoneModel(bag: Bag, paint: Paint) {
  const [W, D, FRONT, BACK] = [0.222, 0.226, 0.02, 0.07];
  const phone = new Group();
  const std = (color: string, roughness: number) => bag.keep(new MeshStandardMaterial({ color, roughness }));
  const shell = std("#3a3f46", 0.5);
  const soft = std("#1d2024", 0.42);
  const cap = std("#d6d9dc", 0.45);
  const grey = std("#7d848c", 0.45);
  const tilt = Math.atan2(BACK - FRONT, D);

  // the wedge, seen from its side
  const h = D / 2;
  // the bevel adds 2.5 mm, so the outline stays that much under the face
  const top = (x: number) => FRONT + (x + h) * Math.tan(tilt) - 0.0014;
  const body = new Batch(bag);
  body.add(shell, plate([[-h, 0.004], [h, 0.004], [h, BACK - 0.012], [h - 0.012, top(h - 0.012)], [-h + 0.008, top(-h + 0.008)], [-h, FRONT - 0.007]], W, [], 0.0025), [0, 0, 0], [0, Math.PI / 2, 0]);
  for (const x of [-0.09, 0.09]) for (const z of [-0.09, 0.09]) body.add(paint.rubber, new CylinderGeometry(0.008, 0.009, 0.005, 16), [x, 0.0025, z]);
  // the line to the wall
  const wire = new CatmullRomCurve3([[0.06, 0.012, -h], [0.066, 0.004, -h - 0.03], [0.1, 0.0026, -h - 0.08], [0.18, 0.0026, -h - 0.1], [0.24, 0.0026, -h - 0.16], [0.25, 0.0026, -h - 0.3]].map(([x, y, z]) => new Vector3(x, y, z)));
  body.add(paint.black, new TubeGeometry(wire, 40, 0.0022, 7));
  body.into(phone);

  // everything on the sloped face; here y is away from the face and z is down the face
  const face = new Group();
  face.position.set(0, (FRONT + BACK) / 2 + 0.0016, 0);
  face.rotation.x = tilt;
  phone.add(face);
  const b = new Batch(bag);
  const HX = -0.074;
  // the two wells the handset rests in, and the hook
  for (const z of [-0.076, 0.076]) b.add(soft, turned([[0.0285, 0], [0.0295, 0.0035], [0.027, 0.004], [0.0245, 0.0005], [0, 0.0005]], 28), [HX, 0, z]);
  b.add(soft, box(0.012, 0.006, 0.01, 0.002), [HX, 0.003, -0.044]);
  // frame of the display
  b.add(soft, box(0.13, 0.008, 0.058, 0.003), [0.036, 0.003, -0.078]);
  const KX = [0.0, 0.028, 0.056];
  const KZ = [0.03, 0.0485, 0.067, 0.0855];
  for (const z of KZ) for (const x of KX) b.add(cap, box(0.0225, 0.006, 0.013, 0.0022), [x, 0.003, z]);
  for (const z of KZ) b.add(grey, box(0.018, 0.006, 0.011, 0.0022), [0.087, 0.003, z]);
  // speaker slots
  for (let i = 0; i < 5; i++) b.add(paint.black, box(0.05, 0.0008, 0.0016, 0.0003), [0.036, 0.0003, 0.0985 + i * 0.0001 - 0.004 + i * 0.0032]);
  b.into(face);
  // what is printed on the keys: one picture, one shape
  const marks = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#", "R", "+", "–", "M"];
  const under = ["", "ABC", "DEF", "GHI", "JKL", "MNO", "PQRS", "TUV", "WXYZ", "", "", "", "", "", "", ""];
  const atlas = texture(bag, canvas(512, 512, (g) => {
    marks.forEach((m, i) => {
      const [x, y] = [(i % 4) * 128, Math.floor(i / 4) * 128];
      g.fillStyle = i < 12 ? "#d6d9dc" : "#7d848c";
      g.fillRect(x, y, 128, 128);
      text(g, m, x + (under[i] ? 38 : 64), y + 92, 78, { bold: 800, align: "center", color: i < 12 ? "#14181c" : "#fff" });
      if (under[i]) text(g, under[i], x + 66, y + 84, 24, { bold: 700, color: "#3b4148" });
    });
  }));
  const quads = marks.map((_, i) => {
    const key = i < 12;
    const q = new PlaneGeometry(key ? 0.019 : 0.014, key ? 0.0105 : 0.0085);
    const uv = q.getAttribute("uv");
    for (let k = 0; k < 4; k++) uv.setXY(k, ((i % 4) + 0.04 + uv.getX(k) * 0.92) / 4, 1 - (Math.floor(i / 4) + 0.2 + (1 - uv.getY(k)) * 0.64) / 4);
    q.rotateX(-Math.PI / 2);
    q.translate(key ? KX[i % 3] : 0.087, 0.0062, key ? KZ[Math.floor(i / 3)] : KZ[i - 12]);
    return q;
  });
  face.add(new Mesh(bag.keep(join(quads)), bag.keep(new MeshStandardMaterial({ map: atlas, roughness: 0.5 }))));

  // three keys with a paper name beside each
  const keys: Object3D[] = LINES.map((name, i) => {
    const g = new Group();
    g.position.set(0.036, 0, -0.0385 + i * 0.0185);
    new Batch(bag).add(cap, box(0.02, 0.006, 0.0125, 0.002), [-0.051, 0.003, 0]).add(grey, box(0.098, 0.002, 0.0155, 0.001), [0.014, 0.001, 0]).into(g);
    const paper = live(bag, 0.094, 0.0125, (c, w, k) => {
      c.fillStyle = "#fbfaf4";
      c.fillRect(0, 0, w, k);
      text(c, name, w * 0.04, k * 0.72, k * 0.62, { bold: 800, max: w * 0.92 });
    }, 6500, { roughness: 0.8 }).mesh;
    paper.rotation.x = -Math.PI / 2;
    paper.position.set(0.014, 0.0023, 0);
    g.add(paper);
    face.add(g);
    return g;
  });

  const idle: Draw = (g, w, k) => {
    g.fillStyle = "#cfe0d4";
    g.fillRect(0, 0, w, k);
    text(g, "SPARE PARTS STORE", w * 0.05, k * 0.36, k * 0.2, { bold: 700, color: "#1d2b22" });
    text(g, "Ext. 214", w * 0.05, k * 0.76, k * 0.2, { bold: 500, color: "#1d2b22" });
  };
  const lcd = live(bag, 0.116, 0.044, idle, 5200, { roughness: 0.25, glow: 0.35 });
  lcd.mesh.rotation.x = -Math.PI / 2;
  lcd.mesh.position.set(0.036, 0.0075, -0.078);
  face.add(lcd.mesh);

  const glow = bag.keep(new MeshStandardMaterial({ color: "#7a1218", roughness: 0.3, emissive: "#ff1a1a", emissiveIntensity: 0 }));
  const lamp = new Mesh(bag.keep(box(0.05, 0.006, 0.008, 0.003)), glow);
  lamp.position.set(0.075, 0.002, -0.109);
  face.add(lamp);

  // the handset: a bowed grip and two cups, lying face down. Its own z runs from the ear end to the mouth end.
  const handset = new Group();
  const hs = new Batch(bag);
  const bow: [number, number][] = [];
  const arc = 14;
  for (let i = 0; i <= arc; i++) bow.push([-0.098 + (i / arc) * 0.196, 0.02 + Math.sin((i / arc) * Math.PI) * 0.014]);
  for (let i = arc; i >= 0; i--) bow.push([-0.094 + (i / arc) * 0.188, 0.008 + Math.sin((i / arc) * Math.PI) * 0.012]);
  hs.add(soft, plate(bow, 0.036, [], 0.005), [0, 0, 0], [0, -Math.PI / 2, 0]);
  for (const z of [-0.076, 0.076]) hs.add(soft, turned([[0, -0.002], [0.019, -0.002], [0.0235, 0.001], [0.0255, 0.008], [0.0245, 0.018], [0.017, 0.0245], [0, 0.026]], 30), [0, 0, z]);
  for (const z of [-0.076, 0.076]) for (let i = 0; i < 7; i++) hs.add(paint.black, new CylinderGeometry(0.0014, 0.0014, 0.0008, 8), [i ? Math.cos(i) * 0.008 : 0, -0.0023, z + (i ? Math.sin(i) * 0.008 : 0)]);
  hs.add(grey, box(0.013, 0.0012, 0.03, 0.0005), [0, 0.0394, 0]).add(soft, new CylinderGeometry(0.004, 0.005, 0.014, 12), [0, 0.012, 0.106], [Math.PI / 2, 0, 0]);
  hs.into(handset);
  const rest = { p: new Vector3(HX, 0.0045, 0).applyQuaternion(face.quaternion).add(face.position), q: face.quaternion.clone() };
  handset.position.copy(rest.p);
  handset.quaternion.copy(rest.q);
  phone.add(handset);

  const cord = coil(bag, soft);
  phone.add(cord.mesh);
  const [a, m, z] = [new Vector3(-W / 2 - 0.002, 0.012, 0.07), new Vector3(), new Vector3()];
  const hang = () => {
    z.set(0, 0.012, 0.114).applyQuaternion(handset.quaternion).add(handset.position);
    m.copy(a).add(z).multiplyScalar(0.5);
    const lifted = Math.max(0, z.y - 0.05);
    m.x -= 0.1 - lifted * 0.3;
    m.z += 0.05;
    m.y = Math.max(0.006, m.y - 0.05) + (lifted ? 0 : 0.0);
    cord.set(a, m, z);
  };
  hang();
  const up = { p: new Vector3(-0.17, 0.1, 0.09), q: new Quaternion().setFromAxisAngle(new Vector3(0.2, -0.5, 0.85).normalize(), 1.1) };
  return { phone, handset, rest, up, hang, keys, lamp: glow, show: (d?: Draw) => lcd.draw(d ?? idle), font: SANS };
}
