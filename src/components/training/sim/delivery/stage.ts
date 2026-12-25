import { Euler, Group, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3, type Object3D } from "three";
import { ease, turn, UP, X, type Engine, type Stage, type View } from "../engine";
import { Batch, box, canvas, texture } from "../kit";
import { BOX, sign, stockBoxModel } from "../models";
import { clipboardModel, trayModel } from "../props";
import { makeShelf } from "../shelf";
import {
  CAGE, CARTON, cageModel, cartonArt, cutterModel, deliveryCarton, drawNote, drawOrder, holdTag, NOTE_Y, openBox, packetMaker, palletModel, penModel, printerModel, repaint, sheetModel, tagModel, truckModel, type Tag,
} from "./models";
import type { Remark, Scenario } from "@/lib/training/delivery";
import { seeded } from "@/lib/training/sim";
import { orderRef } from "@/lib/orders";

/** Where the pallet stands, and where a carton is held to look at it. */
const PALLET = { x: -0.55, z: 4.62 };
const HELD = new Vector3(PALLET.x, 1.02, PALLET.z - 0.42);
/** a carton with its front to someone at the pallet, and to someone at the workbench */
const TO_DOOR = turn(UP, Math.PI);
const TO_BENCH = turn(UP, -Math.PI / 2);
const TILT = -0.42;

export interface Hooks {
  /** a side of the carton in the hand came round to the front: 0 front, then on to its right */
  side(carton: string, side: number): void;
}

/** Topic 2: a delivery on a pallet, the papers and a label printer on the counter, a workbench, the ON HOLD cage. */
export function deliveryStage(e: Engine, s: Scenario, hooks: Hooks) {
  const { bag, scene, room, paint, sound, hands, fly, play } = e;
  const shelf = makeShelf(e, s.stock);
  const r = seeded(91);
  const { counter, bench } = room;
  const after = (seconds: number, then: () => void) => play(seconds, () => {}, then);

  // the older boxes stand a little back in their bins: the free place in front is the tempting one
  for (const [id, home] of shelf.homes) {
    home.p.z -= 0.088;
    shelf.boxes.get(id)!.position.copy(home.p);
  }

  // ---- the pallet, its truck and the cartons
  const pallet = palletModel(bag, paint);
  pallet.position.set(PALLET.x, 0, PALLET.z);
  const truck = truckModel(bag, paint);
  truck.position.set(PALLET.x - 0.62, 0, PALLET.z);
  scene.add(pallet, truck);
  room.walls.push({ x0: PALLET.x - 0.9, x1: PALLET.x + 0.5, z0: PALLET.z - 0.4, z1: PALLET.z + 0.4 });
  const art = cartonArt(bag, paint);
  const packetOf = packetMaker(bag);
  const packets = new Map<string, Group>();
  const cartons = new Map(
    s.cartons.map((c, i) => {
      c.packets.forEach((p) => packets.set(p.id, packetOf(p.code, p.damaged)));
      const m = deliveryCarton(bag, paint, art, c, packets);
      // the one that is picked first stands nearest to the person: two in front, two behind
      const home = new Vector3(PALLET.x + (i % 2 ? -0.2 : 0.2) + (r() - 0.5) * 0.02, 0.1445, PALLET.z + (i < 2 ? -0.17 : 0.16));
      const q = TO_DOOR.clone().multiply(turn(UP, (r() - 0.5) * 0.09));
      m.group.position.copy(home);
      m.group.quaternion.copy(q);
      scene.add(m.group);
      return [c.id, { ...m, home, q, data: c }] as const;
    }),
  );
  const inside = new Map([...packets].map(([id, o]) => [id, { p: o.position.clone(), q: o.quaternion.clone(), parent: o.parent! }]));
  const spin = { a: 0, b: 0 };
  let lifted: string | null = null;
  /** the carton stands on the bench */
  let open: string | null = null;
  let wide = false;

  // ---- counter: the note on its clipboard, our own order, a pen, the label printer
  const noteAt = counter.clone().add(new Vector3(-0.58, 0, 0.13));
  let written: Remark[] = [];
  const draw = (last = 1, name = 0) => (k: CanvasRenderingContext2D, W: number, H: number) => drawNote(k, W, H, s, written, { last, name });
  const { board, paper } = clipboardModel(bag, paint, draw());
  board.position.copy(noteAt).setY(counter.y + 0.002);
  board.rotation.y = 0.03;
  const sheetAt = noteAt.clone().add(new Vector3(-0.25, 0, 0));
  const sheet = sheetModel(bag, (k, W, H) => drawOrder(k, W, H, s.order));
  sheet.position.copy(sheetAt).setY(counter.y + 0.0005);
  sheet.rotation.y = -0.035;
  const pen = penModel(bag, paint);
  const penRest = { p: new Vector3(noteAt.x + 0.15, counter.y + 0.005, noteAt.z + 0.07), q: turn(UP, -0.12).multiply(turn(X, -Math.PI / 2)) };
  pen.position.copy(penRest.p);
  pen.quaternion.copy(penRest.q);
  const printer = printerModel(bag, paint);
  const printAt = counter.clone().add(new Vector3(0.12, 0.0005, -0.14));
  printer.group.position.copy(printAt);
  scene.add(board, sheet, pen, printer.group);

  // ---- workbench: red tray on the left, green tray on the right, a cutter
  const deck = bench.y;
  const work = new Vector3(bench.x - 0.13, deck + 0.0048, bench.z - 0.24);
  const holdHome = { p: new Vector3(bench.x - 0.13, deck + 0.0005, bench.z - 0.735), q: TO_BENCH };
  const red = trayModel(bag, paint.binRed, "ON HOLD");
  red.position.copy(holdHome.p);
  red.quaternion.copy(TO_BENCH);
  red.scale.set(0.82, 1, 1);
  const green = trayModel(bag, paint.green, "FOR THE SHELF");
  green.position.set(bench.x - 0.14, deck + 0.0005, bench.z + 0.262);
  green.quaternion.copy(TO_BENCH);
  green.scale.set(0.75, 1, 1);
  const cutter = cutterModel(bag, paint);
  const cutRest = { p: new Vector3(bench.x - 0.335, deck + 0.012, bench.z - 0.2), q: turn(UP, Math.PI / 2 + 0.1).multiply(turn(X, Math.PI / 2)) };
  cutter.position.copy(cutRest.p);
  cutter.quaternion.copy(cutRest.q);
  scene.add(red, green, cutter);
  // where the empty cartons go
  const waste = new Vector3(5.62, 0, 2.62);
  const mat = new Batch(bag);
  mat.add(paint.wood, box(0.5, 0.02, 0.62, 0.003), [waste.x, 0.07, waste.z]);
  for (const z of [-0.25, 0.25]) mat.add(paint.wood, box(0.5, 0.06, 0.07, 0.003), [waste.x, 0.03, waste.z + z]);
  mat.into(scene);
  const board2 = sign(bag, 0.34, 0.16, (k, W, H) => {
    k.fillStyle = "#24548f";
    k.fillRect(0, 0, W, H);
    k.fillStyle = "#fff";
    k.textAlign = "center";
    k.font = `800 ${H * 0.34}px Arial, Helvetica, sans-serif`;
    k.fillText("EMPTY", W / 2, H * 0.45);
    k.fillText("CARTONS", W / 2, H * 0.8);
  }, 1400);
  board2.position.set(5.985, 1.25, waste.z);
  board2.rotation.y = -Math.PI / 2;
  scene.add(board2);
  room.walls.push({ x0: 5.34, x1: 6, z0: 2.3, z1: 2.95 });

  // ---- the ON HOLD cage by the front wall, inside a red line
  const cage = cageModel(bag, paint);
  const cageAt = new Vector3(2.62, 0, 5.4 - CAGE.d / 2 - 0.05);
  cage.group.position.copy(cageAt);
  cage.group.rotation.y = Math.PI;
  scene.add(cage.group);
  room.walls.push({ x0: cageAt.x - CAGE.w / 2, x1: cageAt.x + CAGE.w / 2, z0: cageAt.z - CAGE.d / 2 - 0.03, z1: 5.4 });
  const line = bag.keep(new MeshStandardMaterial({
    roughness: 0.6, transparent: true, polygonOffset: true, polygonOffsetFactor: -2,
    map: texture(bag, canvas(512, 32, (k) => {
      k.fillStyle = "#b5161d";
      k.fillRect(0, 0, 512, 32);
      k.globalCompositeOperation = "destination-out";
      for (let i = 0; i < 160; i++) {
        k.globalAlpha = r() * 0.8;
        k.beginPath();
        k.ellipse(r() * 512, r() < 0.5 ? r() * 8 : 32 - r() * 8, r() * 9, r() * 2.4, 0, 0, 7);
        k.fill();
      }
    })),
  }));
  const floor = new Batch(bag);
  const [lw, lz] = [CAGE.w + 0.3, cageAt.z - CAGE.d / 2 - 0.16];
  floor.add(line, new PlaneGeometry(lw, 0.06), [cageAt.x, 0.0022, lz], [-Math.PI / 2, 0, 0]);
  for (const k of [-1, 1]) floor.add(line, new PlaneGeometry(5.4 - lz, 0.06), [cageAt.x + (k * (lw - 0.06)) / 2, 0.0022, (5.4 + lz) / 2], [-Math.PI / 2, 0, Math.PI / 2]);
  floor.into(scene, false);
  // something is on hold already
  const old = stockBoxModel(bag, paint, { id: "BX-0117", code: "6206-ZZ", received: "2026-05-14", pcs: 3, damaged: true });
  old.position.set(cageAt.x + 0.2, 0.0925 + BOX.h / 2, cageAt.z + 0.02);
  old.rotation.y = Math.PI - 0.25;
  scene.add(old);

  // ---- labels and stock boxes
  type Box2 = ReturnType<typeof openBox> & { carton: string };
  const made = new Map<string, Box2>();
  const slot = (n: number) => new Vector3((n - 1) * 0.13, 0.0065, 0.01);

  room.things.push(
    { id: "note", name: "Delivery note", object: board, at: [noteAt.x, counter.y, noteAt.z], stand: [noteAt.x + 0.12, counter.z + 0.95] },
    { id: "po", name: "Our purchase order", object: sheet, at: [sheetAt.x, counter.y, sheetAt.z], stand: [sheetAt.x, counter.z + 0.95] },
    { id: "printer", name: "Label printer", object: printer.group, at: [printAt.x, counter.y + 0.13, printAt.z], stand: [printAt.x, counter.z + 0.95] },
    { id: "pallet", name: "The delivery", object: pallet, at: [PALLET.x, 0.45, PALLET.z], stand: [PALLET.x, PALLET.z - 1.15] },
    ...[...cartons.values()].map((c) => ({ id: "pallet", name: "The delivery", object: c.group, at: [PALLET.x, 0.45, PALLET.z] as [number, number, number], stand: [PALLET.x, PALLET.z - 1.15] as [number, number] })),
    { id: "bench", name: "Workbench", object: cutter, at: [work.x, deck + 0.1, work.z], stand: [bench.x - 0.85, work.z] },
    { id: "hold", name: "Red tray, on hold", object: red, at: [holdHome.p.x, deck + 0.06, holdHome.p.z], stand: [bench.x - 0.85, holdHome.p.z] },
    { id: "boxes", name: "Green tray, for the shelf", object: green, at: [green.position.x, deck + 0.06, green.position.z], stand: [bench.x - 0.85, green.position.z] },
    { id: "cage", name: "ON HOLD cage", object: cage.group, at: [cageAt.x, 1.35, cageAt.z - 0.25], stand: [cageAt.x, cageAt.z - CAGE.d / 2 - 0.82] },
  );
  // the bench top is one joined shape with the room, so a mat of its own is what gets clicked
  const top = new Mesh(bag.keep(box(0.422, 0.0045, 0.602, 0.002)), paint.rubber);
  top.position.set(bench.x - 0.09, deck + 0.0024, bench.z - 0.25);
  top.receiveShadow = true;
  scene.add(top);
  room.things.push({ id: "bench", name: "Workbench", object: top, at: [work.x, deck + 0.1, work.z], stand: [bench.x - 0.85, work.z] });

  /** the piece in the hand is held a little tilted in front of the eye, its print up */
  const near = (): [Vector3, Quaternion] => {
    const ahead = new Vector3(0, 0, -1).applyQuaternion(e.goal.q);
    const q = turn(UP, spin.a).multiply(turn(X, spin.b + TILT));
    return [e.goal.p.clone().addScaledVector(ahead, 0.2), e.goal.q.clone().multiply(q).multiply(turn(X, Math.PI / 2))];
  };
  const heldTurn = () => TO_DOOR.clone().multiply(turn(UP, spin.a));
  const sideOf = (a: number) => ((Math.round(-a / (Math.PI / 2)) % 4) + 4) % 4;
  const tell = (id: string) => hooks.side(id, sideOf(spin.a));
  const idOf = (f: string | null, kind: string) => (f?.startsWith(`${kind}:`) ? f.slice(kind.length + 1) : null);

  const inTray = new Set<string>();
  /** where the nth piece lies in the red tray */
  const holdPlace = (n: number): [Vector3, Quaternion] => [new Vector3((n % 3) * 0.13 - 0.13, 0.017 + Math.floor(n / 6) * 0.02, Math.floor((n % 6) / 3) * 0.1 - 0.05), turn(UP, (n % 2 ? 0.12 : -0.1))];
  const backTo = (id: string) => {
    const o = packets.get(id)!;
    if (inTray.has(id)) {
      red.attach(o);
      fly(o, ...holdPlace([...inTray].indexOf(id)), 0.45, 0.05);
    } else {
      const h = inside.get(id)!;
      h.parent.attach(o);
      fly(o, h.p, h.q, 0.45, 0.06);
    }
    sound.card();
  };
  const carry = (o: Object3D, p: Vector3, q: Quaternion) => {
    hands.attach(o);
    fly(o, p, q, 0.6, 0.05);
  };
  const tall = () => e.camera.aspect < 0.8;
  /** What is carried can't be clicked, or every click low in the view would be on it. */
  const unlist = (o: Object3D) => {
    const i = room.things.findIndex((x) => x.object === o);
    if (i >= 0) room.things.splice(i, 1);
  };

  /** The pen comes over, writes from x0 to x1 on the paper, and goes back. */
  const write = (share: number, x0: number, x1: number, show: (k: number) => (k: CanvasRenderingContext2D, W: number, H: number) => void) => {
    const lean = turn(UP, 0.03).multiply(new Quaternion().setFromEuler(new Euler(0.5, 0, -0.62)));
    const on = (x: number, up = 0) => board.localToWorld(new Vector3(x, 0.0045 + up, 0.008 - 0.145 + share * 0.29));
    fly(pen, on(x0, 0.004), lean, 0.35, 0.04, () => {
      let drawn = -1;
      play(0.75, (k) => {
        pen.position.copy(on(x0 + (x1 - x0) * k, 0));
        pen.position.z += Math.sin(k * 70) * 0.0022;
        // the picture of the paper is large: a few new ones are enough
        const n = Math.floor(k * 9);
        if (n !== drawn) repaint(paper, show(k));
        drawn = n;
      }, () => {
        repaint(paper, show(1));
        fly(pen, penRest.p, penRest.q, 0.4, 0.04);
      });
    });
  };

  return {
    /** for the browser checks: what was drawn for this run */
    scenario: s,
    start: { x: -2.35, z: 2.35, yaw: -2.2, pitch: -0.16 },
    view(f): View {
      if (f === "note" || f === "po") {
        // both papers side by side on a computer; one at a time on a phone
        const t = tall() ? (f === "po" ? sheetAt : noteAt).clone() : noteAt.clone().add(new Vector3(-0.125, 0, 0));
        t.y = counter.y;
        t.z += 0.004;
        return { from: t.clone().add(new Vector3(0, 0.5, 0.13)), to: t, fov: 39, tall: 1.12 };
      }
      if (f === "write") {
        const t = noteAt.clone().add(new Vector3(0, 0, tall() ? 0.045 : 0.115));
        return { from: t.clone().add(new Vector3(0, 0.46, 0.1)), to: t, fov: 40, tall: 1.25 };
      }
      if (f === "pallet") return { from: new Vector3(PALLET.x, 1.62, PALLET.z - 1.14), to: new Vector3(PALLET.x, 0.27, PALLET.z - 0.03), fov: 43, tall: 1.5 };
      if (idOf(f, "carton")) return { from: HELD.clone().add(new Vector3(0, 0.36, -0.7)), to: HELD.clone().add(new Vector3(0, 0.03, 0)), fov: 42, tall: 1.6 };
      if (f === "printer") return { from: printAt.clone().add(new Vector3(0, 0.36, 0.52)), to: printAt.clone().add(new Vector3(0, 0.02, 0.2)), fov: 44 };
      if (f === "hold") return { from: holdHome.p.clone().add(new Vector3(-0.42, 0.46, 0)), to: holdHome.p.clone().add(new Vector3(0, 0.03, 0)), fov: 42, tall: 1.5 };
      if (f === "boxes") return { from: green.position.clone().add(new Vector3(-0.3, 0.42, 0)), to: green.position.clone().add(new Vector3(-0.01, 0.04, 0)), fov: 40, tall: 2 };
      if (f === "cage") return { from: new Vector3(cageAt.x, 1.45, cageAt.z - 1.3), to: new Vector3(cageAt.x, 0.82, cageAt.z), fov: 48, tall: 1.4 };
      if (f === "bench" || idOf(f, "piece")) {
        const t = work.clone().add(new Vector3(0, open ? 0.12 : 0.05, open && wide && !tall() ? -0.09 : 0));
        return { from: t.clone().add(new Vector3(wide ? -0.24 : -0.42, wide ? 0.56 : 0.5, 0)), to: t, fov: open && wide ? (tall() ? 42 : 38) : 45, tall: 1.7 };
      }
      return shelf.view(f);
    },
    reach(f) {
      if (f === "pallet")
        return [...cartons].filter(([, c]) => c.group.visible && c.group.parent === scene && c.group.position.distanceTo(c.home) < 0.05)
          .map(([id, c]) => ({ object: c.group, use: `carton:${id}`, name: `${c.tick.visible ? "Checked: carton" : "Pick up carton"} ${c.data.no} of ${c.data.of}` }));
      if (f === "bench" && open && wide)
        return [...cartons.get(open)!.data.packets, ...[...inTray].map((id) => ({ id }))].map(({ id }) => ({ object: packets.get(id)!, use: `piece:${id}`, name: inTray.has(id) ? "On hold" : "Pick up" }));
      return shelf.reach(f);
    },
    moved(to, from) {
      shelf.moved(to, from);
      const [was, now] = [idOf(from, "carton"), idOf(to, "carton")];
      if (was && was === lifted) {
        const c = cartons.get(was)!;
        lifted = null;
        fly(c.group, c.home, c.q, 0.55, 0.12, () => sound.card());
      }
      spin.a = spin.b = 0;
      if (now) {
        lifted = now;
        fly(cartons.get(now)!.group, HELD, heldTurn(), 0.6, 0.12, () => tell(now));
        sound.card();
      }
      const [a, b] = [idOf(from, "piece"), idOf(to, "piece")];
      if (a) backTo(a);
      if (b) {
        const o = packets.get(b)!;
        scene.attach(o);
        fly(o, ...near(), 0.5, 0.03);
        sound.card();
      }
    },
    drag(f, dx, dy) {
      const [c, p] = [idOf(f, "carton"), idOf(f, "piece")];
      if (c) {
        const before = sideOf(spin.a);
        spin.a += dx * 0.009;
        if (e.busy()) return false;
        cartons.get(c)!.group.quaternion.copy(heldTurn());
        if (sideOf(spin.a) !== before) tell(c);
        return true;
      }
      if (p) {
        spin.a += dx * 0.009;
        spin.b = Math.min(1.7, Math.max(-1.7, spin.b + dy * 0.009));
        if (e.busy()) return false;
        const [at, q] = near();
        packets.get(p)!.position.copy(at);
        packets.get(p)!.quaternion.copy(q);
        return true;
      }
      return shelf.drag(dx, dy);
    },
    // on a phone the boxes would cover the label of the bin and the boxes in it
    carries: (f) => (f.startsWith("bin:") && !tall()) || f === "cage",

    /** Turns the carton in the hand to its next side. */
    turnCarton() {
      if (!lifted) return;
      const id = lifted;
      const from = spin.a;
      const to = (Math.round(from / (Math.PI / 2)) - 1) * (Math.PI / 2);
      sound.card();
      play(0.4, (k) => {
        if (lifted !== id) return;
        spin.a = from + (to - from) * ease(k);
        cartons.get(id)!.group.quaternion.copy(heldTurn());
      }, () => lifted === id && tell(id));
    },
    ticked: (id: string) => {
      cartons.get(id)!.tick.visible = true;
      e.wake();
    },

    // ---- the paper
    remarks(list: Remark[]) {
      const more = list.length > written.length;
      written = [...list];
      if (!more) return void (repaint(paper, draw()), e.wake());
      const y = NOTE_Y.remarks + NOTE_Y.row * (list.length - 0.4);
      write(y, -0.088, 0.095, (k) => draw(k));
    },
    sign() {
      write(NOTE_Y.sign, -0.015, 0.09, (k) => draw(1, k));
    },
    /** The driver leaves, with the carton that is not ours if that was written down. */
    driverTakes(id: string) {
      cartons.get(id)!.group.visible = false;
      e.reshade();
      e.wake();
    },

    // ---- cartons
    carryCarton(id: string) {
      lifted = null;
      sound.card();
      unlist(cartons.get(id)!.group);
      carry(cartons.get(id)!.group, new Vector3(0.1, -0.33, -0.36), new Quaternion());
    },
    placeCarton(id: string) {
      open = id;
      wide = false;
      const c = cartons.get(id)!;
      scene.attach(c.group);
      room.things.push({ id: "bench", name: "Carton on the workbench", object: c.group, at: [work.x, deck + 0.1, work.z], stand: [bench.x - 0.85, work.z] });
      fly(c.group, work, TO_BENCH, 0.7, 0.08, () => sound.card());
      e.glide();
    },
    cutTape(id: string, then: () => void) {
      const c = cartons.get(id)!;
      const y = work.y + CARTON.h + 0.008;
      const at = (k: number) => new Vector3(work.x, y, work.z - CARTON.w / 2 - 0.004 + (CARTON.w + 0.008) * k);
      // the nose points where the hand is going, the back of the cutter is higher
      const q = turn(UP, Math.PI / 2).multiply(new Quaternion().setFromEuler(new Euler(0, 0, 0.42)));
      fly(cutter, at(0), q, 0.5, 0.06, () => {
        sound.plastic();
        play(0.95, (k) => {
          cutter.position.copy(at(ease(k)));
          c.cut(ease(k));
        }, () => {
          fly(cutter, cutRest.p, cutRest.q, 0.5, 0.05);
          c.inside.visible = true;
          wide = true;
          e.glide();
          sound.card();
          play(0.85, (k) => c.open(ease(k)), () => {
            sound.card();
            then();
          });
        });
      });
    },
    hold(id: string) {
      if (inTray.has(id)) inTray.delete(id);
      else inTray.add(id);
      e.wake();
    },
    /** The rest of the open carton goes into a new stock box, the empty carton to the others. */
    pack(id: string, list: string[]) {
      const c = cartons.get(id)!;
      unlist(c.group);
      open = null;
      wide = false;
      let wait = 0;
      if (list.length) {
        const n = made.size;
        const b = openBox(bag, paint, art);
        green.add(b.group);
        // undo the tray's own stretch
        b.group.scale.set(1 / 0.75, 1, 1);
        b.group.position.copy(slot(n)).add(new Vector3(0, 0.12, 0));
        fly(b.group, slot(n), new Quaternion(), 0.4);
        made.set(id, { ...b, carton: id });
        list.forEach((p, i) => {
          const o = packets.get(p)!;
          b.group.attach(o);
          const deep = o.userData.h * 0.94 + 0.0004;
          const size = ((o.children[0] as Mesh).geometry as { parameters?: { width: number } }).parameters?.width ?? 0.05;
          after(0.12 * i, () => {
            sound.card();
            fly(o, new Vector3(0, 0.0018 + size * 0.465, -BOX.d / 2 + 0.004 + deep * (i + 0.5)), turn(X, -Math.PI / 2), 0.5, 0.12);
            const from = o.scale.x;
            play(0.5, (k) => o.scale.setScalar(from + (0.93 - from) * k));
          });
        });
        wait = 0.12 * list.length + 0.55;
      }
      const n = [...cartons.values()].filter((x) => x.group.userData.empty).length;
      c.group.userData.empty = true;
      after(wait, () => {
        play(0.5, (k) => c.open(1 - ease(k)), () => {
          c.inside.visible = false;
          fly(c.group, new Vector3(waste.x, 0.081 + n * (CARTON.h + 0.0085), waste.z), TO_BENCH.clone().multiply(turn(UP, (n % 2 ? -1 : 1) * 0.05)), 0.85, 0.3, () => sound.card());
        });
      });
      e.glide();
    },
    /** Closes a carton that is not ours and puts it back on the pallet. */
    sendBack(id: string) {
      const c = cartons.get(id)!;
      unlist(c.group);
      open = null;
      wide = false;
      play(0.5, (k) => c.open(1 - ease(k)), () => {
        c.inside.visible = false;
        fly(c.group, c.home, c.q, 1, 0.4, () => sound.card());
      });
      e.glide();
    },

    // ---- on hold
    liftTray() {
      sound.plastic();
      unlist(red);
      carry(red, new Vector3(0.1, -0.24, -0.36), new Quaternion());
    },
    cageTray(lines: string[]) {
      const tag = holdTag(bag, paint, orderRef(s.order.id), lines);
      tag.position.set(0.12, -0.012, 0.172);
      tag.scale.set(1 / 0.82, 1, 1);
      red.add(tag);
      play(0.55, (k) => cage.swing(ease(k)), () => {
        scene.attach(red);
        const at = new Vector3(cageAt.x, CAGE.shelf + 0.0025, cageAt.z - 0.02);
        fly(red, at.clone().add(new Vector3(0, 0.07, -0.42)), TO_DOOR, 0.6, 0.03, () =>
          fly(red, at, TO_DOOR, 0.5, 0, () => {
            sound.plastic();
            play(0.55, (k) => cage.swing(1 - ease(k)), () => sound.metal());
          }));
      });
      sound.metal();
    },

    // ---- labels
    print(list: Tag[]) {
      const long = printer.load(list);
      const steps = Math.max(1, list.length);
      printer.lamp.emissive.set("#3aa0ff");
      const next = (i: number) => {
        if (i === steps) return void printer.lamp.emissive.set("#2fe36b");
        sound.plastic();
        play(0.7, (k) => printer.feed((long * (i + k)) / steps + (i === steps - 1 ? 0.012 * k : 0)), () => after(0.12, () => next(i + 1)));
      };
      after(0.3, () => next(0));
    },
    takeLabels() {
      sound.card();
      printer.clear();
      e.reshade();
      e.wake();
    },
    /** Folds the lid down and presses a label on it. */
    stick(id: string, tag: Tag) {
      const b = made.get(id)!;
      const m = tagModel(bag, tag);
      m.quaternion.copy(turn(X, -Math.PI / 2));
      m.position.set(-0.02, 0.2, 0.16);
      m.visible = false;
      b.group.add(m);
      sound.card();
      play(0.4, (k) => b.setLid(1 - ease(k)), () => {
        m.visible = true;
        fly(m, new Vector3(0, BOX.h + 0.0009, 0), turn(X, -Math.PI / 2), 0.45, 0, () => sound.card());
      });
    },
    /** Lifts the box that gets the next label a little, and puts the others down. */
    next(id: string | null) {
      [...made.values()].forEach((b, i) => {
        if (b.group.parent !== green) return;
        const at = slot(i);
        if (b.carton === id) at.y += 0.03;
        if (at.distanceTo(b.group.position) > 0.005) fly(b.group, at, new Quaternion(), 0.3);
      });
    },
    /** The boxes that are ready go into the hands, one on top of the other. */
    carryBoxes() {
      [...made.values()].forEach((b, i) => {
        const q = new Quaternion().setFromEuler(new Euler(0.5, 0.3 + i * 0.05, 0));
        const p = new Vector3(0, -0.03, -0.02).add(new Vector3(0, i * (BOX.h + 0.002), 0).applyQuaternion(q));
        hands.attach(b.group);
        const from = b.group.scale.clone();
        play(0.4, (k) => b.group.scale.lerpVectors(from, new Vector3(1, 1, 1), k));
        fly(b.group, p, q, 0.55 + i * 0.08, 0.04);
      });
      sound.card();
    },
    /** Puts a box into the open bin: behind, with the older ones moved to the front, or simply in front. */
    shelve(id: string, bin: string, behind: boolean) {
      const g = shelf.binOf(bin);
      const b = made.get(id)!;
      const olds = [...shelf.homes].filter(([, h]) => h.parent === g);
      const n = g.children.filter((c) => c.userData.fresh).length;
      b.group.userData.fresh = true;
      g.attach(b.group);
      const lie = turn(UP, (r() - 0.5) * 0.05);
      const x = n ? 0.064 : 0;
      if (behind) {
        sound.card();
        for (const [oldId, h] of olds) {
          h.p.z += 0.09;
          fly(shelf.boxes.get(oldId)!, h.p, h.q, 0.45);
        }
        fly(b.group, new Vector3(x, 0.3, -0.03), lie, 0.55, 0.05, () => fly(b.group, new Vector3(x, 0.008, -0.03), lie, 0.35, 0, () => sound.card()));
      } else {
        for (const [oldId, h] of olds) {
          h.p.z -= 0.03;
          fly(shelf.boxes.get(oldId)!, h.p, h.q, 0.3);
        }
        fly(b.group, new Vector3(x, 0.24, 0.115), lie, 0.55, 0.05, () => fly(b.group, new Vector3(x, 0.008, 0.115), lie, 0.3, 0, () => sound.card()));
      }
    },
  } satisfies Stage & Record<string, unknown>;
}
