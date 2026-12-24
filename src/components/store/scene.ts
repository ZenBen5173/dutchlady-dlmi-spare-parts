import {
  BoxGeometry,
  CanvasTexture,
  InstancedBufferAttribute,
  Color,
  DirectionalLight,
  EdgesGeometry,
  HemisphereLight,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  Scene,
  ShadowMaterial,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { ACROSS, BAY_WIDTH, LEVEL_HEIGHT, type BinLook, type Room, type Spot } from "@/lib/storeRoom";

/** What each bin shows. A bin left out of the map holds nothing and is not drawn. */
export type Looks = Map<string, BinLook & { dim?: boolean }>;

export interface StoreScene {
  /** `chosen`: the bins in focus; the camera flies to the first one. Without any it shows `rack`, or the whole room. */
  show(looks: Looks, chosen: string[], rack?: string | null): void;
  zoom(by: number): void;
  overview(): void;
  setDark(dark: boolean): void;
  dispose(): void;
}

const FOV = 32;
const FLOOR = { light: ["#0a5cab", "#2f80cc"], dark: ["#0a2745", "#12406f"] } as const;
const PAINT = { ok: "#a9d0ef", unknown: "#c9ced6", few: "#ffe7a8", many: "#ffb000", out: "#ee1c25", here: "#2fc072", quiet: "#86b3df" };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Draws the room into `host`. Throws when the device has no WebGL. Only draws while something moves. */
export function createStoreScene(
  host: HTMLElement,
  room: Room,
  on: { pick: (code: string) => void; pickRack: (name: string) => void; tag: (at: { code: string; x: number; y: number }[]) => void },
  opts: { dark: boolean; calm: boolean },
): StoreScene {
  const renderer = new WebGLRenderer({ antialias: true });
  const canvas = renderer.domElement;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  Object.assign(canvas.style, { position: "absolute", inset: "0", width: "100%", height: "100%", touchAction: "pan-y", cursor: "grab" });
  host.prepend(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 500);
  const w = room.width + 3;
  const d = room.depth + 7;

  scene.add(new HemisphereLight(0xffffff, 0x5b93c8, 2.3));
  const sun = new DirectionalLight(0xffffff, 2.3);
  sun.position.set(-16, 30, 22);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -w / 1.7, right: w / 1.7, top: d, bottom: -d, near: 1, far: 110 });
  sun.shadow.bias = -0.0008;
  scene.add(sun);

  const ground = new Mesh(new PlaneGeometry(400, 400), new ShadowMaterial({ opacity: 0.24 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  const box = new BoxGeometry(1, 1, 1);
  const padPaint = new MeshLambertMaterial();
  const pad = new Mesh(box, padPaint);
  pad.scale.set(w, 0.1, d);
  pad.position.y = -0.06;
  pad.receiveShadow = true;
  scene.add(ground, pad);
  const lanePaint = new MeshBasicMaterial({ color: "#ffc42e" });
  for (const x of [-1.25, 1.25]) {
    const lane = new Mesh(box, lanePaint);
    lane.scale.set(0.12, 0.02, d - 1);
    lane.position.set(x, 0.01, 0);
    scene.add(lane);
  }

  // white frames: posts at both ends of each bay, and a board under every level and on top
  const m4 = new Matrix4();
  const flat = new Quaternion();
  const v3 = (x: number, y: number, z: number) => new Vector3(x, y, z);
  const tall = room.levels * LEVEL_HEIGHT + 0.35;
  const bars: number[][] = [];
  for (const r of room.racks)
    for (let b = 0; b < room.bays; b++) {
      const x = r.x + b * BAY_WIDTH;
      for (const dx of [-0.05, ACROSS + 0.05]) for (const dz of [-0.55, 0.5]) bars.push([x + dx, tall / 2, r.z + dz, 0.1, tall, 0.1]);
      for (let l = 0; l <= room.levels; l++) bars.push([x + ACROSS / 2, 0.22 + l * LEVEL_HEIGHT, r.z, ACROSS + 0.1, 0.08, 1.15]);
    }
  const white = new MeshLambertMaterial({ color: 0xffffff });
  const frames = new InstancedMesh(box, white, bars.length);
  bars.forEach(([x, y, z, sx, sy, sz], i) => frames.setMatrixAt(i, m4.compose(v3(x, y, z), flat, v3(sx, sy, sz))));
  frames.castShadow = frames.receiveShadow = true;

  const { spots } = room;
  const bins = new InstancedMesh(box, new MeshLambertMaterial(), spots.length);
  // each bin carries its code: one picture with every code, and each plate shows its own piece of it
  const cols = 16;
  const rows = Math.ceil(spots.length / cols);
  const print = document.createElement("canvas");
  print.width = cols * 128;
  print.height = rows * 52;
  const ink = print.getContext("2d")!;
  ink.fillStyle = "#fff";
  ink.fillRect(0, 0, print.width, print.height);
  ink.fillStyle = "#0b2340";
  ink.font = "700 36px system-ui, sans-serif";
  ink.textAlign = "center";
  ink.textBaseline = "middle";
  const cells = new Float32Array(spots.length * 2);
  spots.forEach((s, i) => {
    const [cx, cy] = [i % cols, Math.floor(i / cols)];
    ink.fillText(s.code, cx * 128 + 64, cy * 52 + 28);
    cells.set([cx / cols, 1 - (cy + 1) / rows], i * 2);
  });
  const printed = new CanvasTexture(print);
  printed.colorSpace = SRGBColorSpace;
  printed.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const plateShape = new PlaneGeometry(1, 1);
  plateShape.setAttribute("cell", new InstancedBufferAttribute(cells, 2));
  const platePaint = new MeshBasicMaterial({ map: printed });
  platePaint.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 cell;")
      .replace("#include <uv_vertex>", `#include <uv_vertex>\nvMapUv = uv * vec2(${(1 / cols).toFixed(6)}, ${(1 / rows).toFixed(6)}) + cell;`);
  };
  const plates = new InstancedMesh(plateShape, platePaint, spots.length);
  bins.castShadow = true;
  frames.frustumCulled = bins.frustumCulled = plates.frustumCulled = false;
  scene.add(frames, bins, plates);

  const signs = room.racks.map((r) => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff";
    g.arc(64, 64, 60, 0, 7);
    g.fill();
    g.fillStyle = "#0a5cab";
    g.font = "800 80px system-ui, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(r.name, 64, 70);
    const map = new CanvasTexture(c);
    map.colorSpace = SRGBColorSpace;
    const s = new Sprite(new SpriteMaterial({ map }));
    s.scale.set(1.7, 1.7, 1);
    s.position.set(r.x + (room.bays * BAY_WIDTH) / 2, tall + 1.05, r.z);
    s.name = r.name;
    scene.add(s);
    return s;
  });

  const edge = new EdgesGeometry(box);
  const edgePaint = new LineBasicMaterial({ color: 0xffffff, depthTest: false });
  let rings: LineSegments[] = [];

  const paint = Object.fromEntries(Object.entries(PAINT).map(([k, c]) => [k, new Color(c)])) as Record<keyof typeof PAINT, Color>;
  const byCode = new Map(spots.map((s) => [s.code, s]));
  const indexOf = new Map(spots.map((s, i) => [s.code, i]));
  // how far each bin is pulled out, how big it is, and its colour now; they glide to `aim`
  const now = spots.map(() => ({ out: 0, size: 0, c: new Color(PAINT.ok) }));
  const aim = spots.map(() => ({ out: 0, size: 0, c: new Color(PAINT.ok) }));
  let chosen: Spot[] = [];
  let inRack: string | null = null;
  let hovered: number | null = null;

  const eye = { t: v3(0, 0.8, 0), a: -0.32, e: 0.68, r: 60 };
  const want = { t: v3(0, 0.8, 0), a: -0.32, e: 0.68, r: 60 };
  let placed = false;
  /** the first look at the whole room, before flying to a bin */
  let holdUntil = 0;
  let dirty = true;

  const overview = () => {
    const h = Math.tan((FOV / 2) * (Math.PI / 180));
    want.t.set(0, 0.8, 0);
    want.a = -0.32;
    want.e = 0.68;
    want.r = Math.max((d + 2) / (2 * h * 1.3), (w + 4) / (2 * h * camera.aspect));
    dirty = true;
  };
  const flyToRack = (name: string) => {
    const r = room.racks.find((x) => x.name === name);
    if (!r) return overview();
    const h = Math.tan((FOV / 2) * (Math.PI / 180));
    want.t.set(r.x + (room.bays * BAY_WIDTH) / 2, tall / 2, r.z);
    want.a = -0.08;
    want.e = 0.5;
    want.r = Math.max(13, (room.bays * BAY_WIDTH + 1.5) / (2 * h * camera.aspect));
    dirty = true;
  };
  const aimCamera = () => (chosen.length ? flyTo(chosen[0]) : inRack ? flyToRack(inRack) : overview());
  const flyTo = (s: Spot) => {
    want.t.set(s.x, s.y, s.z);
    want.a = -0.15;
    want.e = 0.42;
    want.r = 8.5;
    dirty = true;
  };

  function setDark(dark: boolean) {
    const [far, near] = FLOOR[dark ? "dark" : "light"];
    scene.background = new Color(far);
    padPaint.color.set(near);
    dirty = true;
  }
  setDark(opts.dark);

  const size = new ResizeObserver(() => {
    const { clientWidth: cw, clientHeight: ch } = host;
    if (!cw || !ch) return;
    renderer.setSize(cw, ch, false);
    camera.aspect = cw / ch;
    camera.updateProjectionMatrix();
    if (!placed) {
      // start with the whole room, so the flight shows where the bin is
      overview();
      if (opts.calm) aimCamera();
      eye.t.copy(want.t);
      eye.a = want.a;
      eye.e = want.e;
      eye.r = want.r;
      holdUntil = performance.now() + (opts.calm ? 0 : 500);
      placed = true;
    }
    aimCamera();
    dirty = true;
  });
  size.observe(host);

  let frame = 0;
  let last = performance.now();
  function draw(t: number) {
    frame = requestAnimationFrame(draw);
    // the same speed on every screen, however often it refreshes
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    if (!dirty || !placed) return;
    const wait = t < holdUntil;
    const ease = opts.calm ? 1 : wait ? 0 : 1 - Math.exp(-dt * 3.6);
    const quick = opts.calm ? 1 : 1 - Math.exp(-dt * 12);
    let moving = 0;
    for (const k of ["a", "e", "r"] as const) {
      const gap = want[k] - eye[k];
      eye[k] += gap * ease;
      moving += Math.abs(gap);
    }
    moving += eye.t.distanceTo(want.t);
    eye.t.lerp(want.t, ease);
    // the bin slides out once the camera is there to see it
    const there = eye.t.distanceTo(want.t) < 1.2;

    spots.forEach((s, i) => {
      const n = now[i];
      const g = aim[i];
      const out = (chosen.includes(s) && !there ? 0 : g.out) + (i === hovered && g.size ? 0.18 : 0);
      moving += Math.abs(out - n.out) + Math.abs(g.size - n.size) + Math.abs(g.c.r - n.c.r) + Math.abs(g.c.g - n.c.g) + Math.abs(g.c.b - n.c.b);
      n.out += (out - n.out) * quick;
      n.size += (g.size - n.size) * quick;
      n.c.lerp(g.c, quick);
      const z = s.z + n.out;
      const k = Math.max(n.size, 0.0001);
      bins.setMatrixAt(i, m4.compose(v3(s.x, s.y, z), flat, v3(0.84 * k, 0.66 * k, 0.92 * k)));
      bins.setColorAt(i, n.c);
      plates.setMatrixAt(i, m4.compose(v3(s.x, s.y - 0.1 * k, z + 0.47 * k), flat, v3(0.62 * k, 0.25 * k, 1)));
    });
    bins.instanceMatrix.needsUpdate = plates.instanceMatrix.needsUpdate = true;
    if (bins.instanceColor) bins.instanceColor.needsUpdate = true;
    bins.boundingSphere = null; // or a click still looks for the bins where they were

    camera.position.set(eye.t.x + eye.r * Math.sin(eye.a) * Math.cos(eye.e), eye.t.y + eye.r * Math.sin(eye.e), eye.t.z + eye.r * Math.cos(eye.a) * Math.cos(eye.e));
    camera.lookAt(eye.t);
    camera.updateMatrixWorld();
    signs.forEach((s) => (s.visible = (!chosen.length && !inRack) || eye.r > 32));
    chosen.forEach((s, i) => {
      rings[i].position.set(s.x, s.y, s.z + now[indexOf.get(s.code)!].out);
    });

    // an open bin already shows its code
    const named = hovered !== null && !chosen.includes(spots[hovered]) ? [spots[hovered]] : [];
    on.tag(
      named.flatMap((s) => {
        const p = v3(s.x, s.y + 0.42, s.z + now[indexOf.get(s.code)!].out + 0.4).project(camera);
        return p.z < 1 ? [{ code: s.code, x: ((p.x + 1) / 2) * host.clientWidth, y: ((1 - p.y) / 2) * host.clientHeight }] : [];
      }),
    );
    renderer.render(scene, camera);
    dirty = wait || moving > 0.004;
  }
  frame = requestAnimationFrame(draw);

  const ray = new Raycaster();
  const aimRay = (e: PointerEvent) => {
    const b = canvas.getBoundingClientRect();
    ray.setFromCamera(new Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), camera);
  };
  const signAt = (e: PointerEvent) => {
    aimRay(e);
    return ray.intersectObjects(signs.filter((s) => s.visible))[0]?.object.name ?? null;
  };
  const at = (e: PointerEvent) => {
    aimRay(e);
    const hit = ray.intersectObjects([bins, frames])[0];
    if (!hit) return null;
    if (hit.object === bins && aim[hit.instanceId!].size) return hit.instanceId!;
    // a tap on the rack between two bins means the nearest one
    let best: number | null = null;
    let near = 0.85;
    spots.forEach((s, i) => {
      const gap = Math.hypot(s.x - hit.point.x, s.y - hit.point.y, s.z + 0.46 - hit.point.z);
      if (aim[i].size && gap < near) [best, near] = [i, gap];
    });
    return best;
  };
  const hover = (i: number | null) => {
    if (i === hovered) return;
    hovered = i;
    canvas.style.cursor = i === null ? "grab" : "pointer";
    dirty = true;
  };

  const zoom = (by: number) => {
    want.r = clamp(want.r * by, 6, 130);
    dirty = true;
  };
  // one finger turns the room, two pinch. Up and down with one finger still scrolls the page on a phone.
  const fingers = new Map<number, PointerEvent>();
  let turn: { x: number; y: number; a: number; e: number; far: boolean } | null = null;
  const spread = () => {
    const [p, q] = [...fingers.values()];
    return Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY);
  };
  const down = (e: PointerEvent) => {
    if (e.button) return;
    fingers.set(e.pointerId, e);
    canvas.setPointerCapture(e.pointerId);
    turn = fingers.size === 1 ? { x: e.clientX, y: e.clientY, a: want.a, e: want.e, far: false } : null;
  };
  const move = (e: PointerEvent) => {
    if (!fingers.has(e.pointerId)) {
      if (e.pointerType !== "mouse") return;
      const sign = signAt(e);
      hover(sign ? null : at(e));
      if (sign) canvas.style.cursor = "pointer";
      else if (hovered === null) canvas.style.cursor = "grab";
      return;
    }
    if (fingers.size === 2) {
      const before = spread();
      fingers.set(e.pointerId, e);
      zoom(before / Math.max(1, spread()));
      return;
    }
    fingers.set(e.pointerId, e);
    if (!turn) return;
    const dx = e.clientX - turn.x;
    const dy = e.clientY - turn.y;
    if (!turn.far && Math.hypot(dx, dy) < 6) return;
    turn.far = true;
    hover(null);
    canvas.style.cursor = "grabbing";
    want.a = clamp(turn.a - dx * 0.006, -1.2, 1.2);
    want.e = clamp(turn.e + dy * 0.005, 0.1, 1.45);
    dirty = true;
  };
  const up = (e: PointerEvent) => {
    fingers.delete(e.pointerId);
    const tapped = turn && !turn.far && e.type === "pointerup";
    turn = null;
    canvas.style.cursor = "grab";
    if (!tapped) return;
    const sign = signAt(e);
    if (sign) return on.pickRack(sign);
    const i = at(e);
    if (i !== null) on.pick(spots[i].code);
  };
  const leave = () => hover(null);
  // the plain wheel keeps scrolling the page; Ctrl + wheel and a trackpad pinch zoom
  const wheel = (e: WheelEvent) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    zoom(Math.exp(e.deltaY * 0.004));
  };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("pointerleave", leave);
  canvas.addEventListener("wheel", wheel, { passive: false });

  return {
    show(looks, codes, rack = null) {
      const picked = codes.flatMap((c) => byCode.get(c) ?? []);
      const moved = picked.map((s) => s.code).join() !== chosen.map((s) => s.code).join();
      spots.forEach((s, i) => {
        const look = looks.get(s.code);
        const g = aim[i];
        g.size = look ? 1 : 0;
        if (!look) return;
        const mine = picked.includes(s);
        if (look.status === "risk") g.c.copy(paint.few).lerp(paint.many, look.share);
        else g.c.copy(paint[mine && look.status === "ok" ? "here" : look.status]);
        const quiet = !mine && (look.dim || picked.length > 0 || (!!rack && s.rack !== rack));
        if (quiet) g.c.copy(paint.quiet);
        // out of stock also stands out from the rack, so it does not depend on seeing red
        g.out = mine ? 0.7 : look.status === "out" && !quiet ? 0.6 : 0;
      });
      const turned = rack !== inRack;
      inRack = rack;
      if (moved) {
        rings.forEach((r) => scene.remove(r));
        rings = picked.map((s) => {
          const r = new LineSegments(edge, edgePaint);
          r.scale.set(0.96, 0.78, 1.04);
          r.renderOrder = 9;
          r.position.set(s.x, s.y, s.z);
          scene.add(r);
          return r;
        });
        chosen = picked;
      }
      if ((moved || turned) && placed) aimCamera();
      dirty = true;
    },
    zoom,
    overview,
    setDark,
    dispose() {
      cancelAnimationFrame(frame);
      size.disconnect();
      signs.forEach((s) => {
        s.material.map?.dispose();
        s.material.dispose();
      });
      printed.dispose();
      [box, edge, plateShape, ground.geometry].forEach((g) => g.dispose());
      [ground.material, padPaint, lanePaint, white, platePaint, bins.material, edgePaint].forEach((m) => m.dispose());
      [frames, bins, plates].forEach((m) => m.dispose());
      sun.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
