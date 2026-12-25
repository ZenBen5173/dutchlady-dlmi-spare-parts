import {
  ACESFilmicToneMapping, Box3, DepthTexture, Group, HalfFloatType, Mesh, Object3D, PCFShadowMap, PerspectiveCamera, PMREMGenerator, Quaternion, Ray, Raycaster, Scene, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget, type Material,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { CornerShade } from "./ao";
import { Bag } from "./kit";
import { BIN, cartonModel } from "./models";
import { buildRoom, EYE, ROOM, type BinSpot } from "./room";
import { makeSound } from "./sound";
import { makeWalker, type Spot2 } from "./walk";
import { bearing, type Dim, type Ppe, type Scenario } from "@/lib/training/pick";

export type Use =
  | { on: "thing"; id: string }
  | { on: "bin"; code: string }
  | { on: "box"; id: string };
/** What the camera is close to. `null` is walking around. */
export type Focus = null | "job" | "worn" | "tray" | `bin:${string}` | `box:${string}`;

export interface World {
  focus(f: Focus): void;
  /** Turns on the ring that shows where to go next. */
  guide(at: string | null): void;
  wear(item: Ppe): void;
  measure(dim: Dim | null): void;
  take(box: string, qty: number): void;
  putBack(): void;
  aside(box: string): void;
  hand(): void;
  /** The guide marker was pressed: turn to the thing when it is out of view, otherwise go and use it. */
  follow(): void;
  /** Space the panels cover, so the thing being looked at stays in the free part. */
  cover(right: number, bottom: number): void;
  mute(quiet: boolean): void;
  refuse(): void;
  beep(): void;
  dispose(): void;
}
interface On {
  use(u: Use): void;
  enter(): void;
  ready(): void;
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const UP = new Vector3(0, 1, 0);
const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);
const turn = (axis: Vector3, a: number) => new Quaternion().setFromAxisAngle(axis, a);

/**
 * The store room as a place to walk through. Drag to look, click the floor to walk, click a thing to go to it and use
 * it; W A S D and the arrow keys work too. It reports what was used; the rules live in lib/training/pick.ts.
 */
export async function createWorld(host: HTMLElement, tag: HTMLElement, marker: HTMLElement, s: Scenario, on: On, opts: { calm: boolean; stop: AbortSignal }): Promise<World> {
  // the work is cut into pieces, so the page keeps moving while the room is built
  const breathe = () => new Promise<void>((r) => setTimeout(r, 30));
  await breathe();
  const bag = new Bag();
  const renderer = new WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
  const canvas = renderer.domElement;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  Object.assign(canvas.style, { position: "absolute", inset: "0", width: "100%", height: "100%", touchAction: "none", cursor: "grab" });
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "3D store room");
  host.prepend(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(62, 1, 0.02, 30);
  scene.add(camera);
  const room = buildRoom(bag, scene, s);
  const sound = makeSound();

  // Light that bounces: photograph the lit room from its middle and use that as the light from all sides. Twice, so
  // the second picture already has the first bounce in it.
  const pmrem = new PMREMGenerator(renderer);
  const studio = new RoomEnvironment();
  let sky = pmrem.fromScene(studio, 0.04);
  scene.environment = sky.texture;
  scene.environmentIntensity = 0.45;
  room.lights.forEach((l) => (l.shadow.needsUpdate = true));
  await breathe();
  if (!opts.stop.aborted) await renderer.compileAsync(scene, camera).catch(() => {});
  await breathe();
  if (opts.stop.aborted) {
    bag.dispose();
    sound.dispose();
    sky.dispose();
    pmrem.dispose();
    renderer.dispose();
    canvas.remove();
    throw new DOMException("Closed while loading", "AbortError");
  }
  for (let i = 0; i < 2; i++) {
    const next = pmrem.fromScene(scene, 0.015, 0.05, 30, { size: 256, position: new Vector3(0.1, 1.9, 1.6) });
    sky.dispose();
    sky = next;
    scene.environment = sky.texture;
    scene.environmentIntensity = 1.3;
  }
  studio.dispose();
  pmrem.dispose();

  const target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 4, depthTexture: new DepthTexture(4, 4) });
  const composer = new EffectComposer(renderer, target);
  const ao = new CornerShade(camera);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(ao);
  composer.addPass(new OutputPass());

  // ---- where the person is
  const area = { x0: -ROOM.x, x1: ROOM.x, z0: ROOM.back, z1: ROOM.front };
  const walker = makeWalker(room.walls, area);
  const me = { x: 0.55, z: 4.45, yaw: -0.07, pitch: -0.1 };
  let route: Spot2[] = [];
  let arrive: (() => void) | null = null;
  let faceTo: Vector3 | null = null;
  let stride = 0;
  let inside = false;
  const keys = new Set<string>();
  let focus: Focus = null;
  /** how quickly the camera follows: slow for a move to a close-up, at once while walking */
  let glide = 1;
  const cam = { p: new Vector3(me.x, EYE, me.z), q: new Quaternion(), fov: 62 };
  const goal = { p: new Vector3(), q: new Quaternion(), fov: 62 };
  let dirty = 3;
  const wake = (n = 3) => (dirty = Math.max(dirty, n));

  /** Shadows stay as drawn until something moves, and then only the lamp nearest to it draws again. */
  const reshade = () => {
    const near = room.lights.reduce((a, b) => (Math.hypot(b.position.x - me.x, b.position.z - me.z) < Math.hypot(a.position.x - me.x, a.position.z - me.z) ? b : a));
    near.shadow.needsUpdate = true;
  };

  // ---- things that move
  type Move = { t: number; len: number; step: (k: number) => void; end?: () => void };
  let moves: Move[] = [];
  const play = (len: number, step: (k: number) => void, end?: () => void) => {
    if (opts.calm || !len) {
      step(1);
      end?.();
      reshade();
      return wake();
    }
    moves.push({ t: 0, len, step, end });
    wake();
  };
  const fly = (o: Object3D, p: Vector3, q: Quaternion, len = 0.55, lift = 0, end?: () => void) => {
    const [p0, q0] = [o.position.clone(), o.quaternion.clone()];
    play(len, (k) => {
      o.position.lerpVectors(p0, p, ease(k));
      o.position.y += Math.sin(k * Math.PI) * lift;
      o.quaternion.slerpQuaternions(q0, q, ease(k));
    }, end);
  };
  const hands = new Group();
  camera.add(hands);
  let held: Object3D[] = [];
  const gone = new Set<string>();
  const homes = new Map<string, { p: Vector3; q: Quaternion; parent: Object3D }>();
  room.boxes.forEach((o, id) => homes.set(id, { p: o.position.clone(), q: o.quaternion.clone(), parent: o.parent! }));
  let lifted: string | null = null;
  const spin = { a: 0, b: 0 };
  /** a box is first held a little tilted, so its front shows as well as its label */
  const TILT = -0.42;
  const slide = new Map<string, number>();

  const spotOf = (code: string) => room.spots.find((b) => b.code === code)!;
  const pull = (code: string, out: number) => {
    const b = spotOf(code);
    const from = slide.get(code) ?? 0;
    if (from === out) return;
    slide.set(code, out);
    sound.plastic();
    play(0.5, (k) => {
      const z = from + (out - from) * ease(k);
      room.setBin(b, z);
      room.binGroups.get(code)?.position.setZ(b.at[2] + z);
    });
  };
  const wornHome = room.worn.position.clone();
  const wornTurn = room.worn.quaternion.clone();
  const size = bearing(s.code);
  let measuring: Dim | null = null;

  const standAt = (b: BinSpot): Spot2 => [b.at[0], b.at[2] + 0.98];
  const looking = (p: Vector3, t: Vector3) => {
    const o = new Object3D();
    o.position.copy(p);
    // an Object3D looks along +z, a camera along -z
    o.lookAt(p.clone().multiplyScalar(2).sub(t));
    return o.quaternion;
  };
  const OUT = 0.21;

  function aim() {
    const close = (p: Vector3, t: Vector3, fov: number) => {
      goal.p.copy(p);
      goal.q.copy(looking(p, t));
      goal.fov = camera.aspect < 0.8 ? fov * (focus === "worn" ? 1.85 : 1.35) : fov;
    };
    if (!focus) {
      goal.p.set(me.x, EYE + (opts.calm ? 0 : Math.abs(Math.sin(stride * Math.PI)) * 0.018), me.z);
      goal.q.copy(turn(UP, me.yaw)).multiply(turn(X, me.pitch));
      goal.fov = camera.aspect < 0.8 ? 74 : 62;
    } else if (focus === "job") {
      const t = new Vector3(...room.things.find((x) => x.id === "job")!.at);
      close(t.clone().add(new Vector3(0.03, 0.52, 0.2)), t.clone().add(new Vector3(0, 0, 0.005)), 42);
    } else if (focus === "tray") {
      const t = new Vector3(...room.things.find((x) => x.id === "tray")!.at);
      close(t.clone().add(new Vector3(0, 0.5, 0.55)), t, 46);
    } else if (focus === "worn") {
      const t = wornHome.clone().add(new Vector3(0, measuring ? 0.022 : 0.05, measuring === "bore" ? -0.045 : measuring ? 0.035 : 0));
      if (!measuring) t.x += 0.028; // leaves the caliper clear of the instructions
      close(t.clone().add(measuring ? new Vector3(-0.25, 0.14, 0) : new Vector3(-0.14, 0.215, 0)), t, 34);
    } else {
      const code = focus.startsWith("bin:") ? focus.slice(4) : bearing(s.boxes.find((b) => b.id === focus!.slice(4))!.code).bin;
      const t = new Vector3(...spotOf(code).at).add(new Vector3(0, 0.07, OUT + 0.08));
      close(t.clone().add(new Vector3(0, 0.4, 0.27)), t, 42);
    }
  }

  function look(f: Focus) {
    if (f === focus) return;
    const binOf = (x: Focus) => (x?.startsWith("bin:") ? x.slice(4) : x?.startsWith("box:") ? bearing(s.boxes.find((b) => b.id === x!.slice(4))!.code).bin : null);
    const [was, now] = [binOf(focus), binOf(f)];
    if (was && was !== now) pull(was, 0);
    if (now && was !== now) pull(now, OUT);
    // a box in the hand goes back before anything else is picked up
    if (lifted && f !== `box:${lifted}`) {
      const [id, o] = [lifted, room.boxes.get(lifted)!];
      lifted = null;
      const home = homes.get(id)!;
      if (!gone.has(id)) {
        home.parent.attach(o);
        fly(o, home.p, home.q, 0.45, 0.03);
      }
      sound.card();
    }
    if (focus === "worn" && f !== "worn") api.measure(null);
    focus = f;
    glide = 0;
    spin.a = spin.b = 0;
    aim();
    if (f === "worn") fly(room.worn, wornHome.clone().add(new Vector3(0, 0.05, 0)), wornTurn, 0.5);
    else if (room.worn.position.y !== wornHome.y) fly(room.worn, wornHome, wornTurn, 0.4);
    if (f?.startsWith("box:")) {
      lifted = f.slice(4);
      const o = room.boxes.get(lifted)!;
      scene.attach(o);
      fly(o, ...boxPose(), 0.55, 0.02);
      sound.card();
    }
    reshade();
    wake();
  }
  const boxPose = (): [Vector3, Quaternion] => {
    const ahead = new Vector3(0, 0, -1).applyQuaternion(goal.q);
    const q = turn(UP, spin.a).multiply(turn(X, spin.b + TILT));
    return [goal.p.clone().addScaledVector(ahead, 0.27), goal.q.clone().multiply(q).multiply(turn(X, Math.PI / 2))];
  };

  // ---- finding what the pointer is on
  const ray = new Raycaster();
  const racks = room.walls.slice(0, 6).map((w) => new Box3(new Vector3(w.x0, 0, w.z0), new Vector3(w.x1, 2.25, w.z1)));
  const lows = room.walls.slice(6).map((w) => new Box3(new Vector3(w.x0, 0, w.z0), new Vector3(w.x1, 1, w.z1)));
  /** Is a rack between the eye and this point? */
  const hidden = (p: Vector3) => {
    const to = p.clone().sub(ray.ray.origin);
    const far = to.length();
    const r = new Ray(ray.ray.origin, to.normalize());
    const hit = new Vector3();
    return racks.some((b) => r.intersectBox(b, hit) && hit.distanceTo(r.origin) < far - 0.32);
  };
  type Hit = { use: Use; name: string; at: Vector3 } | null;
  function find(px: number, py: number): Hit {
    const b = canvas.getBoundingClientRect();
    ray.setFromCamera(new Vector2(((px - b.left) / b.width) * 2 - 1, 1 - ((py - b.top) / b.height) * 2), camera);
    if (focus?.startsWith("bin:")) {
      const list = s.boxes.filter((x) => bearing(x.code).bin === focus!.slice(4) && !gone.has(x.id));
      const h = ray.intersectObjects(list.map((x) => room.boxes.get(x.id)!), false)[0];
      return h ? { use: { on: "box", id: h.object.name }, name: `Pick up ${h.object.name}`, at: h.point } : null;
    }
    if (focus) return null;
    let best: Hit = null;
    let near = 14;
    for (const t of room.things) {
      if (!t.object.visible) continue;
      const h = ray.intersectObject(t.object, true)[0];
      if (h && h.distance < near && !hidden(h.point)) [best, near] = [{ use: { on: "thing", id: t.id }, name: t.name, at: new Vector3(...t.at) }, h.distance];
    }
    const h = ray.intersectObjects([room.labels, room.binMesh], false)[0];
    if (h && h.distance < near && !hidden(h.point)) {
      const spot = room.spots[h.instanceId!];
      best = { use: { on: "bin", code: spot.code }, name: `Scan ${spot.code}`, at: new Vector3(spot.at[0], spot.at[1] + 0.04, spot.at[2] + BIN.d / 2) };
    }
    return best;
  }

  function goTo(to: Spot2, face: Vector3 | null, then: (() => void) | null) {
    route = walker.path([me.x, me.z], to);
    faceTo = face;
    arrive = then;
    if (opts.calm && route.length) {
      [me.x, me.z] = route[route.length - 1];
      route = [];
    }
    wake();
  }
  function openHit(h: NonNullable<Hit>) {
    if (h.use.on === "box") return on.use(h.use);
    const to = h.use.on === "bin" ? standAt(spotOf(h.use.code)) : room.things.find((t) => t.id === (h.use as { id: string }).id)!.stand;
    goTo(to, h.at, () => on.use(h.use));
  }

  // ---- pointer and keys
  let hover: Hit = null;
  let pointer: { x: number; y: number } | null = null;
  let drag: { id: number; x: number; y: number; far: boolean } | null = null;
  const down = (e: PointerEvent) => {
    if (e.button || drag) return;
    sound.start();
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, far: false };
  };
  const move = (e: PointerEvent) => {
    pointer = { x: e.clientX, y: e.clientY };
    if (!drag) return wake(1);
    if (e.pointerId !== drag.id) return;
    const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y];
    if (!drag.far && Math.hypot(dx, dy) < 7) return;
    drag.far = true;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (!focus) {
      faceTo = null;
      const k = (camera.fov * Math.PI) / 180 / host.clientHeight;
      me.yaw += dx * k * 1.2;
      me.pitch = Math.min(1.1, Math.max(-1.25, me.pitch + dy * k * 1.2));
    } else if (lifted || (focus === "worn" && !measuring)) {
      spin.a += dx * 0.009;
      spin.b = Math.min(1.7, Math.max(-1.7, spin.b + dy * 0.009));
      if (moves.length) return;
      if (lifted) {
        const o = room.boxes.get(lifted)!;
        const [p, q] = boxPose();
        o.position.copy(p);
        o.quaternion.copy(q);
      } else room.worn.quaternion.copy(turn(Z, -spin.b)).multiply(turn(UP, spin.a)).multiply(wornTurn);
      reshade();
    }
    wake();
  };
  const up = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const tap = !drag.far && e.type === "pointerup";
    drag = null;
    wake();
    if (!tap) return;
    const h = find(e.clientX, e.clientY);
    if (h) return openHit(h);
    if (focus) return;
    // the floor, or the foot of whatever was tapped
    const o = ray.ray.origin;
    const v = ray.ray.direction;
    let far = v.y < -0.02 ? -o.y / v.y : 6;
    const hit = new Vector3();
    for (const b of [...racks, ...lows]) if (ray.ray.intersectBox(b, hit)) far = Math.min(far, hit.distanceTo(o));
    goTo([o.x + v.x * far, o.z + v.z * far], null, null);
  };
  const leave = () => {
    pointer = null;
    wake(1);
  };
  const WALK: Record<string, [number, number]> = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], KeyD: [1, 0] };
  const typing = (e: KeyboardEvent) => (e.target as HTMLElement | null)?.closest?.("input, textarea, select, button, [contenteditable]");
  const keyDown = (e: KeyboardEvent) => {
    if (focus || e.ctrlKey || e.metaKey || e.altKey || typing(e)) return;
    if (!(e.code in WALK) && e.code !== "ArrowLeft" && e.code !== "ArrowRight") return;
    e.preventDefault();
    sound.start();
    keys.add(e.code);
    route = [];
    arrive = faceTo = null;
    wake();
  };
  const keyUp = (e: KeyboardEvent) => void keys.delete(e.code);
  const blur = () => keys.clear();
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("pointerleave", leave);
  window.addEventListener("keydown", keyDown);
  window.addEventListener("keyup", keyUp);
  window.addEventListener("blur", blur);

  // ---- size and quality. A slow device first loses sharpness, then the soft corner shadows.
  let level = 0;
  /** nothing has moved for a moment: one picture at full quality, however slow the device is */
  let sharp = false;
  let rested = 0;
  const pad = { right: 0, bottom: 0 };
  const fit = () => {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio, sharp ? 1.75 : [1.75, 1.2, 1, 0.85][level]);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(dpr);
    composer.setSize(w, h);
    ao.enabled = sharp || level < 3;
    camera.aspect = w / h;
    if (pad.right || pad.bottom) camera.setViewOffset(w, h, pad.right / 2, pad.bottom / 2, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    aim();
    wake();
  };
  const watch = new ResizeObserver(fit);
  watch.observe(host);
  let slow = 0;

  // ---- each frame
  let guideAt: Vector3 | null = null;
  let guideTo: string | null = null;
  const v = new Vector3();
  let first = true;
  let last = performance.now();
  let frame = requestAnimationFrame(tick);
  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    const gap = now - last;
    // the first frame can be stamped before the room was finished
    const dt = Math.min(0.05, Math.max(0, gap / 1000));
    last = now;
    if (!first && dirty > 1 && gap < 400) {
      slow = gap > 52 ? slow + 1 : Math.max(0, slow - 0.5);
      if (slow > 22 && level < 3) {
        level++;
        slow = 0;
        fit();
      }
    }

    // walking
    let going = false;
    if (!focus) {
      const speed = 1.75;
      if (route.length) {
        going = true;
        let left = speed * dt;
        while (left > 0 && route.length) {
          const [tx, tz] = route[0];
          const d = Math.hypot(tx - me.x, tz - me.z);
          if (d <= left) {
            [me.x, me.z] = route.shift()!;
            left -= d;
          } else {
            me.x += ((tx - me.x) / d) * left;
            me.z += ((tz - me.z) / d) * left;
            left = 0;
          }
        }
        if (route.length && !drag) swing(Math.atan2(-(route[0][0] - me.x), -(route[0][1] - me.z)), -0.12, dt * 4);
      } else if (keys.size) {
        if (keys.has("ArrowLeft")) me.yaw += dt * 1.7;
        if (keys.has("ArrowRight")) me.yaw -= dt * 1.7;
        let [side, on2] = [0, 0];
        for (const k of keys) {
          side += WALK[k]?.[0] ?? 0;
          on2 += WALK[k]?.[1] ?? 0;
        }
        going = !!(side || on2);
        const n = Math.hypot(side, on2) || 1;
        const dx = ((-Math.sin(me.yaw) * on2 + Math.cos(me.yaw) * side) / n) * speed * dt;
        const dz = ((-Math.cos(me.yaw) * on2 - Math.sin(me.yaw) * side) / n) * speed * dt;
        // slide along a rack instead of stopping dead
        if (walker.free(me.x + dx, me.z)) me.x += dx;
        if (walker.free(me.x, me.z + dz)) me.z += dz;
        wake();
      } else if (faceTo || arrive) {
        const done = !faceTo || swing(Math.atan2(-(faceTo.x - me.x), -(faceTo.z - me.z)), Math.atan2(faceTo.y - EYE, Math.hypot(faceTo.x - me.x, faceTo.z - me.z)), opts.calm ? 1 : dt * 9);
        wake();
        if (done) {
          faceTo = null;
          const f = arrive;
          arrive = null;
          f?.();
        }
      }
      if (going) {
        const before = Math.floor(stride);
        stride += (speed * dt) / 0.72;
        if (Math.floor(stride) !== before) sound.step();
        wake();
      }
      const past = me.z < 1.3;
      if (past && !inside) on.enter();
      inside = past;
    }

    if (moves.length) {
      const list = moves;
      moves = [];
      for (const m of list) {
        m.t += dt;
        const k = Math.min(1, m.t / m.len);
        m.step(k);
        if (k < 1) moves.push(m);
        else m.end?.();
      }
      reshade();
      wake();
    }
    if (dirty <= 0) {
      rested += dt;
      if (sharp || !level || rested < 0.25) return;
      sharp = true;
      fit();
      dirty = 1;
    } else {
      rested = 0;
      if (sharp && dirty > 1) {
        sharp = false;
        fit();
      }
    }
    dirty--;

    aim();
    glide = Math.min(1, glide + dt / 0.9);
    const k = opts.calm ? 1 : glide < 1 ? 1 - Math.exp(-dt * (4 + glide * 9)) : focus ? 1 - Math.exp(-dt * 12) : 1;
    const apart = cam.p.distanceTo(goal.p) + cam.q.angleTo(goal.q) + Math.abs(cam.fov - goal.fov) * 0.01;
    cam.p.lerp(goal.p, k);
    cam.q.slerp(goal.q, k);
    cam.fov += (goal.fov - cam.fov) * k;
    if (apart > 0.0006 || glide < 1) wake();
    camera.position.copy(cam.p);
    camera.quaternion.copy(cam.q);
    if (Math.abs(camera.fov - cam.fov) > 0.01) {
      camera.fov = cam.fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    hands.position.set(-0.115 * Math.min(1, camera.aspect), -0.1 - Math.abs(Math.sin(stride * Math.PI)) * (going ? 0.004 : 0), -0.34);
    hands.visible = !focus || focus === "tray";

    if (!drag) {
      hover = pointer && !going ? find(pointer.x, pointer.y) : null;
      canvas.style.cursor = hover ? "pointer" : "grab";
    } else canvas.style.cursor = drag.far ? "grabbing" : "grab";
    pin(tag, hover?.at ?? null, false);
    if (hover) tag.textContent = hover.name;
    pin(marker, focus || going ? null : guideAt, true);

    composer.render(dt);
    if (first) {
      first = false;
      on.ready();
    }
  }
  /** Turns the head a bit towards a direction. True once it is there. */
  function swing(yaw: number, pitch: number, k: number) {
    let d = (yaw - me.yaw) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    const f = Math.min(1, k);
    me.yaw += d * f;
    me.pitch += (pitch - me.pitch) * f;
    return Math.abs(d) < 0.03 && Math.abs(pitch - me.pitch) < 0.03;
  }
  function hide(el: HTMLElement) {
    el.style.opacity = "0";
    el.style.visibility = "hidden";
  }
  /** Puts a label over a place in the room. Out of view, a marker waits at the edge on the side to turn to. */
  function pin(el: HTMLElement, at: Vector3 | null, edge: boolean) {
    if (!at) return hide(el);
    v.copy(at).applyMatrix4(camera.matrixWorldInverse);
    const behind = v.z > 0;
    v.copy(at).project(camera);
    const [w, h] = [host.clientWidth, host.clientHeight];
    let x = ((v.x + 1) / 2) * w;
    let y = ((1 - v.y) / 2) * h;
    const off = behind || x < 24 || x > w - pad.right - 24 || y < 60 || y > h - pad.bottom - 30;
    if (off && !edge) return hide(el);
    if (off) {
      const right = behind ? v.x < 0 : x > w / 2;
      if (behind || x < 24 || x > w - pad.right - 24) x = right ? w - pad.right - 44 : 44;
      y = Math.min(h - pad.bottom - 80, Math.max(110, behind ? h * 0.45 : y));
      el.dataset.edge = right ? "right" : "left";
    } else delete el.dataset.edge;
    el.style.opacity = "1";
    el.style.visibility = "visible";
    el.style.transform = `translate(${x}px, ${y}px)`;
  }

  const api: World = {
    focus: look,
    guide(at) {
      guideTo = at;
      if (!at) guideAt = null;
      else if (at.startsWith("bin:")) guideAt = new Vector3(...spotOf(at.slice(4)).at).add(new Vector3(0, 0.12, BIN.d / 2));
      else guideAt = new Vector3(...room.things.find((t) => t.id === at)!.at).add(new Vector3(0, 0.1, 0));
      wake();
    },
    follow() {
      if (!guideAt || !guideTo || focus) return;
      if (marker.dataset.edge) {
        faceTo = guideAt;
        return wake();
      }
      openHit({ use: guideTo.startsWith("bin:") ? { on: "bin", code: guideTo.slice(4) } : { on: "thing", id: guideTo }, name: "", at: guideAt });
    },
    wear(item) {
      const o = room.things.find((t) => t.id === item)!.object;
      sound.card();
      if (item === "gloves") return wake(); // a pair comes out of the box; the box stays
      const [p0, k0] = [o.position.clone(), o.scale.x];
      play(0.45, (k) => {
        o.position.z = p0.z + ease(k) * 0.5;
        o.scale.setScalar(Math.max(0.001, k0 * (1 - ease(k) * 0.5)));
      }, () => {
        o.visible = false;
      });
    },
    measure(dim) {
      if (dim === measuring) return;
      measuring = dim;
      glide = 0;
      spin.a = spin.b = 0;
      const c = room.caliper;
      if (!dim) {
        fly(c.group, rest.at, rest.turn, 0.5, 0.03);
        fly(room.worn, focus === "worn" ? wornHome.clone().add(new Vector3(0, 0.05, 0)) : wornHome, wornTurn, 0.5);
        play(0.4, (k) => c.set(reading * (1 - ease(k))));
        return;
      }
      sound.metal();
      const mm = 0.001;
      const across = turn(UP, -Math.PI / 2); // the beam runs left to right for someone at the bench
      const stood = dim === "width";
      const centre = wornHome.clone();
      if (stood) centre.y = wornHome.y - (size.width / 2) * mm + (size.outer / 2) * mm;
      fly(room.worn, centre, stood ? turn(X, Math.PI / 2).multiply(wornTurn) : wornTurn, 0.45);
      const real = size[dim];
      const q = dim === "bore" ? across.clone().multiply(turn(Z, Math.PI)) : across;
      // where the middle of the measured gap sits on the caliper, in its own millimetres
      const own = new Vector3(real / 2, dim === "bore" ? 26 : -33, 0);
      const to = centre.clone();
      if (stood) to.y += (size.outer / 2 - 5) * mm;
      const at = to.sub(own.multiplyScalar(mm).applyQuaternion(q));
      const open = dim === "bore" ? real - 7 : real + 9;
      const start = reading;
      reading = real + (dim === "bore" ? 0.01 : dim === "outer" ? -0.01 : 0);
      const above = at.clone().add(new Vector3(0, 0.055, 0));
      play(0.35, (k) => c.set(start + (open - start) * ease(k)));
      fly(c.group, above, q, 0.45, 0.02, () => fly(c.group, at, q, 0.35, 0, () => play(0.45, (k) => c.set(open + (reading - open) * ease(k)), () => sound.metal())));
    },
    take(id, qty) {
      const b = bearing(s.boxes.find((x) => x.id === id)!.code);
      const { mesh, h } = cartonModel(bag, b);
      held = Array.from({ length: qty }, (_, i) => {
        const m = i ? mesh.clone() : mesh;
        m.position.set(0, -0.1, -0.02);
        m.rotation.set(0.55, 0.35, 0);
        const end = new Vector3(0, (i % 4) * h * 0.97 - 0.02, i > 3 ? -(b.outer + 6) * 0.001 : 0).applyQuaternion(m.quaternion);
        hands.add(m);
        fly(m, end, m.quaternion.clone(), 0.4 + i * 0.08);
        return m;
      });
      sound.card();
    },
    putBack() {
      held.forEach((m) => hands.remove(m));
      held = [];
      sound.card();
      wake();
    },
    aside(id) {
      const o = room.boxes.get(id)!;
      const n = gone.size;
      gone.add(id);
      if (lifted === id) lifted = null;
      room.red.attach(o);
      fly(o, new Vector3(-0.12 + n * 0.075, 0.036, 0), turn(UP, 0.12 - n * 0.1), 1, 0.35);
      sound.card();
    },
    hand() {
      held.forEach((m, i) => {
        room.tray.attach(m);
        fly(m, new Vector3(-0.12 + (i % 3) * 0.085, 0.016 + Math.floor(i / 3) * 0.02, i % 2 ? 0.03 : -0.02), turn(UP, 0.1 * (i - 1)), 0.7, 0.08);
        m.scale.setScalar(1);
      });
      held = [];
      sound.card();
    },
    cover(right, bottom) {
      if (right === pad.right && bottom === pad.bottom) return;
      pad.right = right;
      pad.bottom = bottom;
      fit();
    },
    mute: sound.mute,
    refuse: sound.refuse,
    beep: sound.beep,
    dispose() {
      cancelAnimationFrame(frame);
      watch.disconnect();
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", blur);
      sound.dispose();
      bag.dispose();
      sky.dispose();
      ao.dispose();
      composer.dispose();
      target.dispose();
      scene.traverse((o) => o instanceof Mesh && [o.material].flat().forEach((m: Material) => m.dispose()));
      renderer.dispose();
      canvas.remove();
    },
  };
  const { rest } = room;
  let reading = 0;
  aim();
  cam.p.copy(goal.p);
  cam.q.copy(goal.q);
  fit();
  return api;
}
