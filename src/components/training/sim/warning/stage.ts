import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, Vector3, type Object3D } from "three";
import { ease, turn, UP, X, type Engine, type Stage, type View } from "../engine";
import type { Vec } from "../kit";
import { BOX, caliperModel } from "../models";
import { trayModel } from "../props";
import { makeShelf } from "../shelf";
import { makeOldBearings } from "./oldBearing";
import { batchSticker, cellAt, evidenceMarker, holdShelf, holdTag, jobCards, keepTag, lampModel, LENS, oldTray, usedBox, wasteTop } from "./things";
import { bearing } from "@/lib/training/pick";
import { badBoxes, type Scenario, type Source } from "@/lib/training/warning";

const FACE = turn(X, Math.PI / 2);
/** the tray of old bearings and the place to measure, from the bench's middle: right, up, towards the person */
const TRAY = new Vector3(-0.32, 0.0045, 0.1);
const SPOT = new Vector3(-0.06, 0.0045, 0.17);
const WASTE = new Vector3(4.75, 0, 5.1);

/** Topic 5: old bearings and a magnifier on the bench, job cards and used boxes on the counter, a shelf for stock on hold. */
export function warningStage(e: Engine, s: Scenario) {
  const { bag, scene, room, paint, sound, hands, goal, fly, play } = e;
  const shelf = makeShelf(e, s.boxes);
  for (const b of s.boxes) shelf.boxes.get(b.id)!.add(batchSticker(bag, b.batch));
  const lay = (p: Vec) => new Vector3(...p);

  // ---- bench. Everything on it lives in a group that faces the person: x to the right, z towards them.
  const bench = new Group();
  bench.position.copy(room.bench);
  bench.rotation.y = -Math.PI / 2;
  scene.add(bench);
  const size = bearing(s.code);
  const maker = makeOldBearings(bag, size);
  const tray = oldTray(bag, paint, s.old);
  tray.group.position.copy(TRAY);
  const lamp = lampModel(bag, paint);
  const caliper = caliperModel(bag, paint);
  const rest = { p: new Vector3(0.02, 0.0055, 0.3), q: turn(X, -Math.PI / 2) };
  caliper.group.position.copy(rest.p);
  caliper.group.quaternion.copy(rest.q);
  bench.add(tray.group, lamp.group, caliper.group);

  /** What can be picked up by itself: old bearings and used boxes. */
  interface Loose {
    o: Object3D;
    parent: Object3D;
    p: Vector3;
    q: Quaternion;
    far: number;
    /** counts its moves: a new one stops the one before */
    trip?: number;
  }
  const loose = new Map<string, Loose>();
  // a click in the hole of a bearing means the bearing too
  const plug = bag.keep(new CylinderGeometry(size.outer / 2, size.outer / 2, size.width, 24));
  const unseen = bag.keep(new MeshBasicMaterial({ visible: false }));
  s.old.forEach((o, i) => {
    const m = maker.make(o.look, i % 2);
    const wide = maker.width(o.look) / 1000;
    m.position.copy(TRAY).add(lay(cellAt(i, s.old.length))).add(new Vector3(0, wide / 2 - 0.0008, 0));
    m.rotation.y = 0.4 + i * 1.9;
    m.add(new Mesh(plug, unseen));
    bench.add(m);
    loose.set(`old:${o.id}`, { o: m, parent: bench, p: m.position.clone(), q: m.quaternion.clone(), far: size.outer * 0.0029 });
  });
  const pile = new Group();
  bench.add(pile);

  // ---- counter
  const cardsAt = room.counter.clone().add(new Vector3(-0.85, 0, 0.1));
  const cards = jobCards(bag, paint, s.changes, s.machine);
  cards.board.position.copy(cardsAt).add(new Vector3(0, 0.002, 0));
  cards.board.rotation.y = 0.03;
  const usedAt = room.counter.clone().add(new Vector3(0.0, 0, 0.1));
  const usedTray = trayModel(bag, paint.binBlue, "USED BOXES");
  usedTray.position.copy(usedAt).setY(room.counter.y + 0.001);
  const mat = new Mesh(bag.keep(new BoxGeometry(0.42, 0.0012, 0.29)), bag.keep(new MeshStandardMaterial({ color: "#4d5a63", roughness: 0.92 })));
  mat.position.y = 0.0064;
  mat.receiveShadow = true;
  usedTray.add(mat);
  scene.add(cards.board, usedTray);
  const n = s.old.length;
  const cols = n > 4 ? 3 : n > 2 ? 2 : n;
  s.old.forEach((o, i) => {
    const { group, h, s: side } = usedBox(bag, s.code, o.batch);
    const gap = Math.max(0.092, side + 0.026);
    const rows = Math.ceil(n / cols);
    const pitch = Math.min(0.29 / rows, side + 0.02);
    group.position.set(((i % cols) - (cols - 1) / 2) * gap - 0.008, 0.0072 + h / 2, (Math.floor(i / cols) - (rows - 1) / 2) * pitch);
    group.rotation.y = Math.sin(i * 2.7) * 0.05;
    usedTray.add(group);
    loose.set(`used:${o.id}`, { o: group, parent: usedTray, p: group.position.clone(), q: group.quaternion.clone(), far: side * 3.2 });
  });

  // ---- the shelf for stock on hold, and the waste bin
  const hold = holdShelf(bag, paint);
  hold.group.position.set(5.985, 0, -3.35);
  hold.group.rotation.y = -Math.PI / 2;
  room.walls.push({ x0: 5.55, x1: 6, z0: -3.83, z1: -2.87 });
  const waste = wasteTop(bag, paint);
  waste.position.copy(WASTE);
  scene.add(hold.group, waste);

  const at = (o: Object3D, dy = 0): Vec => {
    o.updateWorldMatrix(true, false);
    const p = o.getWorldPosition(new Vector3());
    return [p.x, p.y + dy, p.z];
  };
  const trayWorld = at(tray.group, 0.03);
  room.things.push(
    { id: "old", name: "Old bearings", object: tray.group, at: trayWorld, stand: [room.bench.x - 0.85, trayWorld[2]] },
    { id: "cards", name: "Job cards", object: cards.board, at: [cardsAt.x, cardsAt.y, cardsAt.z], stand: [cardsAt.x, room.counter.z + 0.95] },
    { id: "boxes", name: "Used boxes", object: usedTray, at: [usedAt.x, usedAt.y + 0.03, usedAt.z], stand: [usedAt.x, room.counter.z + 0.95] },
    { id: "hold", name: "Hold shelf", object: hold.group, at: [5.6, 1.15, -3.35], stand: [4.92, -3.35] },
    { id: "waste", name: "Waste bin", object: waste, at: [WASTE.x, 0.6, WASTE.z], stand: [4.3, 4.6] },
  );
  // bearings and the lamp stand in the way of the tray: a click on them means the tray
  for (const o of [...loose.values()].filter((l) => l.parent === bench)) room.things.push({ ...room.things.find((t) => t.id === "old")!, object: o.o });

  // ---- in the hand, under the magnifier, or in the caliper
  let held: string | null = null;
  let mode: "hand" | "lens" | "caliper" = "hand";
  let over = false;
  const spin = { a: 0, b: 0 };
  let reading = 0;
  const lensOf = () => 73 / (size.outer / 2);
  const turned = () => turn(UP, spin.a).multiply(turn(X, spin.b + (over ? Math.PI : 0)));
  /** Where the thing in the hand belongs now, in the world, and how big it looks. */
  const place = (l: Loose): [Vector3, Quaternion, number] => {
    if (mode === "lens") {
      const p = bench.localToWorld(lay(LENS).add(new Vector3(0, -0.095, -0.031)));
      return [p, bench.quaternion.clone().multiply(turn(X, 0.24)).multiply(turnedFlat()), lensOf()];
    }
    const ahead = new Vector3(0, 0, -1).applyQuaternion(goal.q);
    const tilt = held!.startsWith("old") ? 0.36 : 0.2;
    return [goal.p.clone().addScaledVector(ahead, l.far), goal.q.clone().multiply(turn(X, -tilt)).multiply(turned()).multiply(FACE), 1];
  };
  // seen from above, turning works the same as in the hand: the axes only lie down
  const turnedFlat = () => FACE.clone().invert().multiply(turned()).multiply(FACE);
  /** Moves a loose thing and lets it look bigger or smaller on the way. */
  const send = (l: Loose, p: Vector3, q: Quaternion, big: number, len: number, lift: number, end?: () => void) => {
    const trip = (l.trip = (l.trip ?? 0) + 1);
    const [p0, q0, from] = [l.o.position.clone(), l.o.quaternion.clone(), l.o.scale.x];
    const to = big * (l.parent === bench ? 0.001 : 1);
    play(len, (k) => {
      if (l.trip !== trip) return;
      l.o.position.lerpVectors(p0, p, ease(k)).y += Math.sin(k * Math.PI) * lift;
      l.o.quaternion.slerpQuaternions(q0, q, ease(k));
      l.o.scale.setScalar(from + (to - from) * ease(k));
    }, () => l.trip === trip && end?.());
  };
  function hands2(len = 0.55) {
    const l = loose.get(held!)!;
    scene.attach(l.o);
    const [p, q, k] = place(l);
    send(l, p, q, k, len, 0.01);
  }
  function setMode(to: typeof mode, back = false) {
    if (mode === to || !held) return;
    const was = mode;
    mode = to;
    lamp.use(to === "lens");
    const [l0, l1] = [was === "lens" ? 1 : 0, to === "lens" ? 1 : 0];
    if (l0 !== l1) play(0.5, (k) => maker.light(l0 + (l1 - l0) * k));
    e.glide();
    if (was === "caliper") {
      fly(caliper.group, rest.p, rest.q, 0.5, 0.03);
      const open = reading;
      play(0.4, (k) => caliper.set(open * (1 - ease(k))));
    }
    // on its way back to the tray it does not come to the hand first
    if (back) return;
    if (to !== "caliper") return hands2(0.6);
    // stand the bearing on its edge and close the jaws over its width
    const l = loose.get(held)!;
    const look = s.old.find((o) => `old:${o.id}` === held)!.look;
    const w = maker.width(look);
    const r = size.outer / 2000;
    bench.attach(l.o);
    const c = SPOT.clone().add(new Vector3(0, r, 0));
    send(l, c, turn(UP, Math.PI / 2).multiply(FACE).multiply(turn(UP, 0.4)), 1, 0.5, 0.02);
    const top = c.clone().add(new Vector3(-w / 2000, r - 0.005 + 0.033, 0));
    reading = w;
    play(0.35, (k) => caliper.set((w + 9) * ease(k)));
    fly(caliper.group, top.clone().add(new Vector3(-0.004, 0.055, 0)), new Quaternion(), 0.5, 0.02, () =>
      mode === "caliper" && fly(caliper.group, top, new Quaternion(), 0.35, 0, () => mode === "caliper" && play(0.45, (k) => caliper.set(w + 9 * (1 - ease(k))), () => sound.metal())));
  }
  function letGo() {
    if (!held) return;
    const l = loose.get(held)!;
    setMode("hand", true);
    if (l.o.visible) {
      l.parent.attach(l.o);
      send(l, l.p, l.q, 1, 0.45, 0.03);
      if (held.startsWith("old")) sound.metal();
      else sound.card();
    }
    held = null;
  }

  // ---- markers and tags
  const markers = new Map<Source, Group>();
  const stands: Partial<Record<Source, [Object3D, Vector3, number]>> = {
    old: [bench, new Vector3(TRAY.x + tray.w / 2 + 0.05, 0.0045, TRAY.z - tray.d / 2 + 0.03), -0.15],
    cards: [scene, cardsAt.clone().add(new Vector3(0.155, 0, -0.09)), 0.1],
    boxes: [scene, usedAt.clone().add(new Vector3(0.14, 0.007, -0.1)), -0.1],
  };
  const holdTags = new Map<string, Object3D>();
  let onShelf = 0;

  return {
    view(f): View {
      // on a phone the words lie over the top of the picture, so things sit lower there and in the middle
      const phone = e.camera.aspect < 0.8;
      const world = (x: number, y: number, z: number) => bench.localToWorld(new Vector3(x, y, z));
      if (f === "old" || (f.startsWith("old:") && mode === "hand")) {
        const [x, z] = [TRAY.x, TRAY.z];
        const dx = phone ? 0 : 0.024;
        return { from: world(x + dx, 0.47, z + 0.09), to: world(x + dx, 0, z - (phone ? 0.055 : 0.012)), fov: 42, tall: 1.8 };
      }
      if (f.startsWith("old:")) {
        if (mode === "caliper") return { from: world(SPOT.x + (phone ? 0.02 : 0.03), 0.16, SPOT.z + 0.24), to: world(SPOT.x + (phone ? 0.02 : 0.03), phone ? 0.075 : 0.034, SPOT.z), fov: 36, tall: 1.75 };
        return { from: world(LENS[0], LENS[1] + 0.16, LENS[2] + 0.052), to: lensPoint().addScaledVector(new Vector3(0, 0, -1).applyQuaternion(bench.quaternion), phone ? 0.022 : 0), fov: 43, tall: 1.75 };
      }
      if (f === "cards") return { from: cardsAt.clone().add(new Vector3(0, 0.5, 0.17)), to: cardsAt.clone().add(new Vector3(0, 0, phone ? -0.03 : 0.004)), fov: 42 };
      if (f === "boxes" || f.startsWith("used:")) return { from: usedAt.clone().add(new Vector3(0, 0.37, 0.2)), to: usedAt.clone().add(new Vector3(0, 0.01, phone ? -0.03 : 0.006)), fov: 42, tall: 1.75 };
      if (f === "hold") return { from: new Vector3(4.9, 1.5, -3.38), to: new Vector3(5.75, 1.08, -3.38), fov: 44, tall: 1.5 };
      return shelf.view(f);
    },
    reach(f) {
      if (f === "old") return s.old.map((o, i) => ({ object: loose.get(`old:${o.id}`)!.o, use: `old:${o.id}`, name: `Pick up bearing ${i + 1}` }));
      if (f === "boxes") return s.old.map((o, i) => ({ object: loose.get(`used:${o.id}`)!.o, use: `used:${o.id}`, name: `Pick up box ${i + 1}` }));
      return shelf.reach(f);
    },
    moved(to, from) {
      shelf.moved(to, from);
      if (held && to !== held) letGo();
      if (to?.startsWith("old:") || to?.startsWith("used:")) {
        held = to;
        spin.a = spin.b = 0;
        over = false;
        hands2();
        if (to.startsWith("old:")) sound.metal();
        else sound.card();
      }
    },
    drag(_, dx, dy) {
      if (!held) return shelf.drag(dx, dy);
      if (mode === "caliper") return false;
      spin.a += dx * 0.009;
      spin.b += dy * 0.009;
      if (e.busy()) return false;
      const l = loose.get(held)!;
      const [p, q] = place(l);
      l.o.position.copy(p);
      l.o.quaternion.copy(q);
      return true;
    },
    carries: (f) => f === "hold",

    /** Shows the other side of what is in the hand. */
    flip() {
      if (!held) return;
      setMode(mode === "caliper" ? "hand" : mode);
      over = !over;
      spin.a = spin.b = 0;
      hands2(0.5);
    },
    lens: (on: boolean) => setMode(on ? "lens" : "hand"),
    measure: (on: boolean) => setMode(on ? "caliper" : "hand"),
    /** Turns the job cards to page `i`. */
    page(i: number) {
      cards.pages.forEach((p, n) => {
        const want = n < i ? -2.5 : 0;
        if (Math.abs(p.rotation.x - want) < 0.01) return;
        const from = p.rotation.x;
        p.visible = true;
        play(0.55, (k) => (p.rotation.x = from + (want - from) * ease(k)), () => (p.visible = !want));
      });
      sound.card();
    },
    /** Puts a numbered marker beside a thing, or takes it away with `null`. */
    mark(what: Source, n: number | null) {
      const spot = stands[what];
      const was = markers.get(what);
      if (was) {
        const up = was.position.clone().add(new Vector3(0, 0.25, 0));
        markers.delete(what);
        fly(was, up, was.quaternion.clone(), 0.3, 0, () => was.removeFromParent());
      }
      if (n === null || !spot) return;
      const m = evidenceMarker(bag, n);
      const [parent, p, a] = spot;
      m.position.copy(p).add(new Vector3(0, 0.25, 0.05));
      parent.add(m);
      markers.set(what, m);
      fly(m, p, turn(UP, a), 0.45, 0, () => sound.plastic());
    },
    keep() {
      const t = keepTag(bag, s.changes[s.changes.length - 1].job);
      // it lies beside the tray, where the next person sees it first
      const p = TRAY.clone().add(new Vector3(tray.w / 2 + 0.064, 0.0012, 0.045));
      t.scale.setScalar(0.66);
      t.position.copy(p).add(new Vector3(0, 0.25, 0.1));
      t.quaternion.copy(turn(X, -Math.PI / 2));
      bench.add(t);
      fly(t, p, turn(UP, -0.06).multiply(turn(X, -Math.PI / 2)), 0.6, 0.02, () => sound.card());
    },
    /** All old bearings go in the waste bin. */
    waste() {
      s.old.forEach((o, i) => {
        const l = loose.get(`old:${o.id}`)!;
        scene.attach(l.o);
        play(0.01 + i * 0.12, () => {}, () => send(l, WASTE.clone().add(new Vector3(0, 0.42, 0)), turn(X, 1 + i), 1, 0.7, 0.45, () => {
          sound.metal();
          l.o.visible = false;
        }));
      });
    },
    /** Tags a box and takes it along. */
    tag(id: string, nth: number) {
      const o = shelf.boxes.get(id)!;
      const t = holdTag(bag, s.boxes.find((b) => b.id === id)!.batch.no);
      holdTags.set(id, t);
      o.add(t);
      const q = turn(X, 0.5).multiply(turn(UP, 0.3));
      const p = new Vector3(0, nth * BOX.h * 1.01 - 0.01, 0).applyQuaternion(q).add(new Vector3(-0.005, -0.02, -0.03));
      shelf.move(id, hands, p, q, 0.05);
    },
    untag(id: string) {
      const o = shelf.boxes.get(id)!;
      const home = shelf.homes.get(id)!;
      holdTags.get(id)?.removeFromParent();
      shelf.gone.delete(id);
      home.parent.attach(o);
      fly(o, home.p, home.q, 0.7, 0.1);
      sound.card();
    },
    /** Puts what is carried on the hold shelf. */
    hold(ids: string[]) {
      ids.forEach((id, i) => {
        const x = -0.16 + onShelf * 0.1;
        onShelf++;
        play(0.01 + i * 0.25, () => {}, () => shelf.move(id, hold.group, new Vector3(x, hold.top + BOX.h / 2, 0.27 + (i % 2) * 0.012), turn(UP, 0.07 - i * 0.1), 0.12));
      });
    },
    bad: () => badBoxes(s).map((b) => b.id),
  } satisfies Stage & Record<string, unknown>;

  function lensPoint() {
    return bench.localToWorld(lay(LENS));
  }
}
