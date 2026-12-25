import {
  ACESFilmicToneMapping, Box3, Frustum, Group, HalfFloatType, Matrix4, Mesh, Object3D, PCFShadowMap, PerspectiveCamera, PMREMGenerator, Quaternion, Ray, Raycaster, Scene, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget, type Material, type MeshStandardMaterial,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { roomFor } from "./crowd";
import { Bag } from "./kit";
import { BIN } from "./models";
import type { Paint } from "./paint";
import { makePicture } from "./picture";
import { buildRoom, EYE, ROOM, type BinSpot, type Built, type RoomOptions } from "./room";
import { rememberLight, startsLight, tier } from "./tier";
import { makeSound } from "./sound";
import { makeWalker, type Spot2 } from "./walk";
import type { Ppe } from "@/lib/training/sim";

// The part every simulation shares: the room, the light, walking and looking, finding what was clicked, moving the
// camera to a thing and back. What a topic adds is its stage (see Stage). The engine knows no rules.

export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const UP = new Vector3(0, 1, 0);
export const X = new Vector3(1, 0, 0);
export const Z = new Vector3(0, 0, 1);
export const turn = (axis: Vector3, a: number) => new Quaternion().setFromAxisAngle(axis, a);

/** Where the camera goes for a close-up. `tall` widens the view on a phone held upright (1.35 when left out). */
export interface View {
  from: Vector3;
  to: Vector3;
  fov: number;
  tall?: number;
}
/** What the camera is close to, named by the topic ("job", "bin:B2-2"). `null` is walking around. */
export type Focus = string | null;

/** What a topic adds to the room. */
export interface Stage {
  start?: { x: number; z: number; yaw: number; pitch: number };
  view(focus: string): View;
  /** Things that can be clicked while close to something. The click reports `use`. */
  reach?(focus: string): { object: Object3D; use: string; name: string }[];
  /** The camera is about to move from one thing to another. Put back what was in the hand, open the next bin. */
  moved?(to: Focus, from: Focus): void;
  /** A drag while close to something, to turn it in the hand. Say true when it did anything. */
  drag?(focus: string, dx: number, dy: number): boolean;
  /** Is what the person carries in view while close to this? */
  carries?(focus: string): boolean;
  dispose?(): void;
}
/** What a stage gets to work with. Everything is in metres; the room's +z is towards the door. */
export interface Engine {
  bag: Bag;
  scene: Scene;
  camera: PerspectiveCamera;
  room: Built;
  paint: Paint;
  sound: ReturnType<typeof makeSound>;
  /** what the person carries: children of this stay in the lower left of the view */
  hands: Group;
  /** where the camera will be once it has arrived */
  goal: { p: Vector3; q: Quaternion; fov: number };
  calm: boolean;
  /** Runs `step` from 0 to 1 over `len` seconds. */
  play(len: number, step: (k: number) => void, end?: () => void): void;
  /** Moves an object to a place and turn within its parent, `lift` metres higher half way. */
  fly(o: Object3D, p: Vector3, q: Quaternion, len?: number, lift?: number, end?: () => void): void;
  /** Something changed: draw again. */
  wake(): void;
  /** A shadow changed: draw the shadows near the person again. */
  reshade(): void;
  /** The camera should glide to a new view of the same thing. */
  glide(): void;
  focus(): Focus;
  busy(): boolean;
  spot(code: string): BinSpot;
}

export interface World<S extends Stage> {
  /** the topic's own moves */
  stage: S;
  focus(f: Focus): void;
  /** Turns on the marker that shows where to go next: the id of a thing, or `bin:B2-2`. */
  guide(at: string | null): void;
  /** The marker was pressed: turn to the thing when it is out of view, otherwise go and use it. */
  follow(): void;
  /** The mouse turns the head from now on (`true`), or is a cursor again (`false`). A touch screen ignores this. */
  aim(on: boolean): void;
  /** Takes a piece of safety gear off the wall. */
  wear(item: Ppe): void;
  /** Space the panels cover, so the thing being looked at stays in the free part. */
  cover(right: number, bottom: number): void;
  mute(quiet: boolean): void;
  refuse(): void;
  beep(): void;
  dispose(): void;
}
export interface On {
  /** A thing was used: its id, `bin:B2-2`, or what the stage named in `reach`. The person stands in front of it. */
  use(id: string): void;
  /** Someone walked past the yellow line. */
  enter(): void;
  ready(): void;
}

/**
 * Opens the store room as a place to walk through. With a mouse the view follows it, W A S D walk (Shift runs) and a
 * click uses whatever is under the dot in the middle; Tab, Esc or a close-up gives the cursor back. On a touch screen:
 * drag to look, tap the floor to walk, tap a thing to go to it and use it.
 */
export async function openWorld<S extends Stage>(
  host: HTMLElement, tag: HTMLElement, marker: HTMLElement, make: (e: Engine) => S, on: On, opts: { calm: boolean; stop: AbortSignal; room?: RoomOptions },
): Promise<World<S>> {
  // the work is cut into pieces, so the page keeps moving while the room is built
  const breathe = () => new Promise<void>((r) => setTimeout(r, 30));
  await breathe();
  const bag = new Bag();
  const renderer = new WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
  // asking for the notes of every shader makes the whole page wait for the graphics chip
  renderer.debug.checkShaderErrors = process.env.NODE_ENV === "development";
  const light = (tier.light = startsLight(renderer));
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
  const room = buildRoom(bag, scene, opts.room);
  const sound = makeSound();

  // ---- where the person is
  const me = { x: 0.55, z: 4.45, yaw: -0.07, pitch: -0.1 };
  let route: Spot2[] = [];
  let arrive: (() => void) | null = null;
  let faceTo: Vector3 | null = null;
  let stride = 0;
  let inside = false;
  const keys = new Set<string>();
  let quick = false;
  let focus: Focus = null;
  /** how quickly the camera follows: slow for a move to a close-up, at once while walking */
  let glide = 1;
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
      wake();
      return;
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
  const spotOf = (code: string) => room.spots.find((b) => b.code === code)!;
  const thingOf = (id: string) => room.things.find((t) => t.id === id)!;

  const stage = make({
    bag, scene, camera, room, paint: room.paint, sound, hands, goal, calm: opts.calm, play, fly, reshade,
    wake: () => void wake(),
    glide: () => {
      glide = 0;
      aim();
      wake();
    },
    focus: () => focus,
    busy: () => moves.length > 0,
    spot: spotOf,
  });
  Object.assign(me, stage.start);
  const cam = { p: new Vector3(me.x, EYE, me.z), q: new Quaternion(), fov: 62 };

  // Light that bounces: photograph the lit room from its middle and use that as the light from all sides. Twice, so
  // the second picture already has the first bounce in it.
  /** Leaves out what costs most and is seen least. Used when a room is already open on a computer that can't keep up. */
  const simplify = () => {
    renderer.shadowMap.enabled = false;
    room.lights.forEach((l) => (l.castShadow = false));
    room.crowds.forEach((c) => c.noShade());
    room.patches();
    scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      for (const m of [o.material].flat() as MeshStandardMaterial[]) {
        m.bumpMap = null;
        m.needsUpdate = true;
      }
    });
  };
  if (light) simplify();
  const pmrem = new PMREMGenerator(renderer);
  const studio = new RoomEnvironment();
  let sky = pmrem.fromScene(studio, 0.04);
  scene.environment = sky.texture;
  scene.environmentIntensity = 0.45;
  room.lights.forEach((l) => (l.shadow.needsUpdate = true));
  await breathe();
  // prepared for the kind of picture the room is really drawn into, otherwise all of it is done twice
  const kind = new WebGLRenderTarget(4, 4, { type: HalfFloatType });
  renderer.setRenderTarget(kind);
  if (!opts.stop.aborted) await renderer.compileAsync(scene, camera).catch(() => {});
  renderer.setRenderTarget(null);
  kind.dispose();
  await breathe();
  if (opts.stop.aborted) {
    stage.dispose?.();
    bag.dispose();
    sound.dispose();
    sky.dispose();
    pmrem.dispose();
    renderer.dispose();
    canvas.remove();
    throw new DOMException("Closed while loading", "AbortError");
  }
  for (let i = light ? 1 : 0; i < 2; i++) {
    const next = pmrem.fromScene(scene, 0.015, 0.05, 30, { size: 256, position: new Vector3(0.1, 1.9, 1.6) });
    sky.dispose();
    sky = next;
    scene.environment = sky.texture;
    scene.environmentIntensity = 1.3;
  }
  studio.dispose();
  pmrem.dispose();
  const picture = makePicture(renderer, scene, camera, light, () => {
    rememberLight();
    simplify();
  });
  const walker = makeWalker(room.walls, { x0: -ROOM.x, x1: ROOM.x, z0: ROOM.back, z1: ROOM.front });

  const standAt = (b: BinSpot): Spot2 => [b.at[0], b.at[2] + 0.98];
  const looking = (p: Vector3, t: Vector3) => {
    const o = new Object3D();
    o.position.copy(p);
    // an Object3D looks along +z, a camera along -z
    o.lookAt(p.clone().multiplyScalar(2).sub(t));
    return o.quaternion;
  };
  function aim() {
    const tall = camera.aspect < 0.8;
    if (!focus) {
      goal.p.set(me.x, EYE + (opts.calm ? 0 : Math.abs(Math.sin(stride * Math.PI)) * 0.018), me.z);
      goal.q.copy(turn(UP, me.yaw)).multiply(turn(X, me.pitch));
      goal.fov = tall ? 74 : 62;
      return;
    }
    const c = stage.view(focus);
    goal.p.copy(c.from);
    goal.q.copy(looking(c.from, c.to));
    goal.fov = tall ? c.fov * (c.tall ?? 1.35) : c.fov;
  }
  function look(f: Focus) {
    if (f === focus) return;
    const was = focus;
    focus = f;
    // a close-up is worked with the cursor; stepping back gives the view to the mouse again
    if (f && locked()) {
      release();
      again = true;
    }
    if (!f && again) void grab();
    glide = 0;
    aim();
    stage.moved?.(f, was);
    reshade();
    wake();
  }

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
  const v = new Vector3();
  const cell = new Box3();
  const cellHit = new Vector3();
  type Hit = { use: string; name: string; at: Vector3 } | null;
  function find(px: number, py: number): Hit {
    const b = canvas.getBoundingClientRect();
    ray.setFromCamera(new Vector2(((px - b.left) / b.width) * 2 - 1, 1 - ((py - b.top) / b.height) * 2), camera);
    if (focus) {
      let best: Hit = null;
      let near = Infinity;
      for (const c of stage.reach?.(focus) ?? []) {
        const h = ray.intersectObject(c.object, true)[0];
        if (h && h.distance < near) [best, near] = [{ use: c.use, name: c.name, at: h.point }, h.distance];
      }
      return best;
    }
    let best: Hit = null;
    let near = 14;
    for (const t of room.things) {
      if (!t.object.visible) continue;
      const h = ray.intersectObject(t.object, true)[0];
      if (h && h.distance < near && !hidden(h.point)) [best, near] = [{ use: t.id, name: t.name, at: new Vector3(...t.at) }, h.distance];
    }
    let spot: BinSpot | null = null;
    for (const s of room.spots) {
      const p = ray.ray.intersectBox(roomFor(v.set(...s.at), BIN.w, BIN.h, BIN.d + 0.004, cell), cellHit);
      const far = p ? p.distanceTo(ray.ray.origin) : Infinity;
      if (far < near && !hidden(cellHit)) [spot, near] = [s, far];
    }
    if (spot) best = { use: `bin:${spot.code}`, name: `Scan ${spot.code}`, at: new Vector3(spot.at[0], spot.at[1] + 0.04, spot.at[2] + BIN.d / 2) };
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
  /** Walks to a thing or a bin, faces it and uses it. In a close-up there is nowhere to walk to. */
  function open(use: string, at: Vector3) {
    if (focus) return on.use(use);
    goTo(use.startsWith("bin:") ? standAt(spotOf(use.slice(4))) : thingOf(use).stand, at, () => on.use(use));
  }

  // ---- pointer and keys
  const MOUSE = window.matchMedia("(any-pointer: fine)");
  /** the mouse should turn the head */
  let want = false;
  /** it did so before this close-up */
  let again = false;
  const locked = () => document.pointerLockElement === canvas;
  /**
   * Hides the mouse and lets it turn the head without end. A browser may refuse that. Then the view follows the cursor
   * over the room instead, and goes on turning while the cursor is at an edge: holding a button is never needed.
   */
  const grab = async () => {
    again = false;
    if (locked()) return true;
    if (!MOUSE.matches || focus || !canvas.requestPointerLock) return false;
    want = true;
    canvas.focus({ preventScroll: true });
    try {
      await canvas.requestPointerLock();
      // some browsers give no answer: only what really happened counts
      for (let i = 0; i < 10 && !locked(); i++) await new Promise((ok) => setTimeout(ok, 30));
      return locked() || (want = false);
    } catch {
      // refused, for example just after Esc
      return (want = false);
    }
  };
  const release = () => {
    want = again = false;
    if (locked()) document.exitPointerLock();
  };
  const lockChanged = () => {
    if (locked() && !want) return document.exitPointerLock();
    if (!locked()) want = false;
    drag = null;
    pointer = null;
    peek = true;
    if (locked()) host.dataset.aim = "";
    else delete host.dataset.aim;
    wake();
  };
  /** The dot: the middle of the part of the room that no panel covers. */
  const middle = () => {
    const b = canvas.getBoundingClientRect();
    return { x: b.left + (b.width - pad.right) / 2, y: b.top + (b.height - pad.bottom) / 2 };
  };
  let hover: Hit = null;
  let peek = false;
  /** when the mouse last turned the head, so walking somewhere does not turn it back */
  let looked = 0;
  let pointer: { x: number; y: number } | null = null;
  let drag: { id: number; x: number; y: number; far: boolean } | null = null;
  const down = (e: PointerEvent) => {
    if (e.button || drag) return;
    sound.start();
    canvas.focus({ preventScroll: true });
    if (!locked()) canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, far: false };
  };
  const turnHead = (dx: number, dy: number) => {
    faceTo = arrive ? faceTo : null;
    looked = performance.now();
    me.yaw -= dx * 0.0022;
    me.pitch = Math.min(1.1, Math.max(-1.25, me.pitch - dy * 0.0022));
    wake();
  };
  const move = (e: PointerEvent) => {
    if (locked()) {
      // some browsers report one wild jump when the mouse is caught
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400 || (arrive && !route.length)) return;
      return turnHead(e.movementX, e.movementY);
    }
    const from = pointer;
    pointer = { x: e.clientX, y: e.clientY };
    if (e.pointerType === "mouse" && !focus) {
      if (drag && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 7) drag.far = true;
      if (from && (!arrive || route.length)) turnHead(pointer.x - from.x, pointer.y - from.y);
      return void (peek = true);
    }
    // the room itself has not changed, so there is nothing to draw again
    if (!drag) return void (peek = true);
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
    } else if (stage.drag?.(focus, dx, dy)) reshade();
    wake();
  };
  const up = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const tap = (!drag.far || locked()) && e.type === "pointerup";
    drag = null;
    wake();
    if (!tap) return;
    const was = locked();
    const at = was ? middle() : { x: e.clientX, y: e.clientY };
    const h = find(at.x, at.y);
    const catching = !was && !focus && e.pointerType === "mouse" ? grab() : null;

    if (h) return open(h.use, h.at);
    if (focus) return;
    // the floor, or the foot of whatever was tapped
    const o = ray.ray.origin;
    const d = ray.ray.direction;
    let far = d.y < -0.02 ? -o.y / d.y : 6;
    const hit = new Vector3();
    for (const b of [...racks, ...lows]) if (ray.ray.intersectBox(b, hit)) far = Math.min(far, hit.distanceTo(o));
    const spot: Spot2 = [o.x + d.x * far, o.z + d.z * far];
    // a click that only caught the mouse should not also walk
    if (catching) void catching.then((ok) => ok || goTo(spot, null, null));
    else goTo(spot, null, null);
  };
  const leave = () => {
    pointer = null;

    peek = true;
  };
  const WALK: Record<string, [number, number]> = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], KeyD: [1, 0] };
  const typing = (e: KeyboardEvent) => (e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]");
  const keyDown = (e: KeyboardEvent) => {
    quick = e.shiftKey;
    if (e.code === "Tab" && locked()) {
      e.preventDefault();
      return release();
    }
    if (focus || e.ctrlKey || e.metaKey || e.altKey || typing(e)) return;
    if (!(e.code in WALK) && e.code !== "ArrowLeft" && e.code !== "ArrowRight") return;
    e.preventDefault();
    sound.start();
    keys.add(e.code);
    route = [];
    arrive = faceTo = null;
    wake();
  };
  const keyUp = (e: KeyboardEvent) => {
    quick = e.shiftKey;
    keys.delete(e.code);
  };
  const blur = () => keys.clear();
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("pointerleave", leave);
  window.addEventListener("keydown", keyDown);
  window.addEventListener("keyup", keyUp);
  window.addEventListener("blur", blur);
  document.addEventListener("pointerlockchange", lockChanged);

  // ---- size
  /** nothing moves: the full picture has been drawn */
  let sharp = false;
  let rested = 0;
  const pad = { right: 0, bottom: 0 };
  const fit = (measure = false) => {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    picture.resize(w, h);
    camera.aspect = w / h;
    if (pad.right || pad.bottom) camera.setViewOffset(w, h, pad.right / 2, pad.bottom / 2, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    aim();
    if (measure) picture.measure();
    sharp = false;
    wake();
  };
  const watch = new ResizeObserver(() => fit());
  watch.observe(host);

  // ---- each frame
  let guideAt: Vector3 | null = null;
  let guideTo: string | null = null;
  const view = new Frustum();
  const toView = new Matrix4();
  let first = true;
  let unfinish = () => {};
  let beat = 0;
  let last = performance.now();
  let frame = requestAnimationFrame(tick);
  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    const gap = now - last;
    // the first frame can be stamped before the room was finished
    const dt = Math.min(0.05, Math.max(0, gap / 1000));
    last = now;
    if (!first && dirty > 1 && gap < 400) picture.pace(gap);

    // walking
    let going = false;
    if (!focus && pointer && !locked() && !drag && !route.length && !arrive && looked) {
      // the cursor is at an edge: keep turning that way, faster the closer it is
      const b = canvas.getBoundingClientRect();
      const edge = (at: number, long: number) => (at < 90 ? at / 90 - 1 : at > long - 90 ? Math.min(1, 1 - (long - at) / 90) : 0);
      const [sx, sy] = [edge(pointer.x - b.left, b.width - pad.right), edge(pointer.y - b.top, b.height - pad.bottom)];
      if (sx || sy) {
        me.yaw -= sx * dt * 2.4;
        me.pitch = Math.min(1.1, Math.max(-1.25, me.pitch - sy * dt * 1.1));
        wake();
      }
    }
    if (!focus) {
      const speed = quick ? 5 : 3.2;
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
        if (route.length && !drag && now - looked > 700) swing(Math.atan2(-(route[0][0] - me.x), -(route[0][1] - me.z)), -0.12, dt * 4);
      } else if (keys.size) {
        if (keys.has("ArrowLeft")) me.yaw += dt * 1.7;
        if (keys.has("ArrowRight")) me.yaw -= dt * 1.7;
        let [side, ahead] = [0, 0];
        for (const k of keys) {
          side += WALK[k]?.[0] ?? 0;
          ahead += WALK[k]?.[1] ?? 0;
        }
        going = !!(side || ahead);
        const n = Math.hypot(side, ahead) || 1;
        const dx = ((-Math.sin(me.yaw) * ahead + Math.cos(me.yaw) * side) / n) * speed * dt;
        const dz = ((-Math.cos(me.yaw) * ahead - Math.sin(me.yaw) * side) / n) * speed * dt;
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
        stride += (speed * dt) / 1.15;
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
      // shadows follow in every other picture, and always in the last one
      if (!moves.length || !(beat = (beat + 1) % 2)) reshade();
      wake();
    }
    if (dirty <= 0) {
      if (peek) point(false);
      rested += dt;
      if (sharp || rested < 0.18) return;
      sharp = true;
      return picture.draw(true);
    }
    rested = 0;
    sharp = false;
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
    view.setFromProjectionMatrix(toView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    room.crowds.forEach((c) => c.refresh(camera.position, view));
    hands.position.set(-0.115 * Math.min(1, camera.aspect), -0.1 - Math.abs(Math.sin(stride * Math.PI)) * (going ? 0.004 : 0), -0.34);
    hands.visible = !focus || !!stage.carries?.(focus);

    point(going);
    pin(marker, focus || route.length ? null : guideAt, true);

    picture.draw(false);
    if (first) {
      first = false;
      on.ready();
      unfinish = room.finish(wake);
    }
  }
  /** The name over whatever the pointer is on. */
  function point(going: boolean) {
    peek = false;
    if (locked()) {
      const m = middle();
      hover = route.length ? null : find(m.x, m.y);
    } else if (!drag) {
      hover = pointer && !going ? find(pointer.x, pointer.y) : null;
      canvas.style.cursor = hover ? "pointer" : "grab";
    } else canvas.style.cursor = drag.far ? "grabbing" : "grab";
    if (hover) {
      tag.textContent = hover.name;
      host.dataset.hit = "";
    } else delete host.dataset.hit;
    pin(tag, hover?.at ?? null, false);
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

  aim();
  cam.p.copy(goal.p);
  cam.q.copy(goal.q);
  camera.position.copy(cam.p);
  camera.quaternion.copy(cam.q);
  fit(true);

  const world: World<S> = {
    stage,
    focus: look,
    guide(at) {
      guideTo = at;
      if (!at) guideAt = null;
      else if (at.startsWith("bin:")) guideAt = new Vector3(...spotOf(at.slice(4)).at).add(new Vector3(0, 0.12, BIN.d / 2));
      else guideAt = new Vector3(...thingOf(at).at).add(new Vector3(0, 0.1, 0));
      wake();
    },
    follow() {
      if (!guideAt || !guideTo || focus) return;
      if (marker.dataset.edge) {
        faceTo = guideAt;
        wake();
      } else open(guideTo, guideAt);
    },
    aim: (on) => (on ? void grab() : release()),
    wear(item) {
      const o = thingOf(item).object;
      sound.card();
      if (item === "gloves") return void wake(); // a pair comes out of the box; the box stays
      const [p0, k0] = [o.position.clone(), o.scale.x];
      play(0.45, (k) => {
        o.position.z = p0.z + ease(k) * 0.5;
        o.scale.setScalar(Math.max(0.001, k0 * (1 - ease(k) * 0.5)));
      }, () => {
        o.visible = false;
      });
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
      unfinish();
      watch.disconnect();
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", blur);
      document.removeEventListener("pointerlockchange", lockChanged);
      release();
      stage.dispose?.();
      sound.dispose();
      bag.dispose();
      sky.dispose();
      picture.dispose();
      scene.traverse((o) => o instanceof Mesh && [o.material].flat().forEach((m: Material) => m.dispose()));
      renderer.dispose();
      canvas.remove();
    },
  };
  // for our own screenshot scripts while developing; never in the released app
  if (process.env.NODE_ENV === "development" || process.env.NEXT_PUBLIC_TEST_HOOKS) Object.assign(window, { sim: { me, locked, world, focus: () => focus, camera, room, stage, picture, find, busy: () => moves.length > 0 || route.length > 0 || !!arrive || glide < 1, use: (id: string) => open(id, id.startsWith("bin:") ? new Vector3(...spotOf(id.slice(4)).at) : focus ? v : new Vector3(...thingOf(id).at)) } });
  return world;
}
