import { Group, Quaternion, Vector3, type Object3D } from "three";
import { ease, turn, UP, X, type Engine, type Stage, type View } from "../engine";
import { clipboardModel, drawForm } from "../props";
import { cartonSize, caseSize, makeStock, slipModel, tagModel } from "./models";
import { bearing, BEARINGS } from "@/lib/training/pick";
import { seeded } from "@/lib/training/sim";
import type { Case, Scenario } from "@/lib/training/count";

/** How far a bin slides out when it is scanned, and when it is pulled right out. */
const OUT = 0.2;
const FULL = 0.31;
/** the floor and the inside of a bin, from its middle */
const FLOOR = 0.0085;
const SIDE = 0.0985;
const FRONT = 0.183;
const START = { yaw: 0, up: 0.78 };

/** Topic 3: a count task on the counter, and five bins in rack B with boxes that can be lifted, turned and opened. */
export function countStage(e: Engine, s: Scenario) {
  const { bag, scene, room, paint, goal, fly, play, sound } = e;
  const stock = makeStock(bag, paint);
  const r = seeded(s.count);

  // ---- counter
  const taskAt = room.counter.clone().add(new Vector3(-0.85, 0, 0.1));
  const { board } = clipboardModel(bag, paint, (g, W, H) =>
    drawForm(g, W, H, {
      band: { text: `STOCK COUNT #${s.count}`, color: "#1b4f8c" },
      title: "Count these bins",
      rows: [
        { label: "Rack B, bay 2", value: s.lines.slice(0, 3).map((l) => l.bin).join("   "), y: 0.21, typed: true },
        { label: "", value: s.lines.slice(3).map((l) => l.bin).join("   "), y: 0.262, typed: true },
        { label: "What to count", value: "Every good piece you see", y: 0.38 },
        { label: "Damaged stock", value: "Red bin. Do not count it.", y: 0.49 },
        { label: "Wrong part in a bin", value: "Put it back in its own bin", y: 0.6 },
        { label: "While you count", value: "Nothing goes in or out!", y: 0.71 },
      ],
      foot: "When finished: send for sign-off. A second person checks it.",
    }),
  );
  board.position.copy(taskAt).add(new Vector3(0, 0.002, 0));
  board.rotation.y = 0.1;
  scene.add(board);
  room.things.push({ id: "task", name: "Count task", object: board, at: [taskAt.x, taskAt.y, taskAt.z], stand: [taskAt.x, room.counter.z + 0.95] });

  // ---- bins
  type Item = { c: Case; object: Group; set?: (k: number) => void; bin: string; p: Vector3; q: Quaternion; lid: number };
  const items = new Map<string, Item>();
  const bins = new Map<string, Group>();
  const loose = new Map<string, Object3D[]>();
  const slid = new Map<string, number>();
  const binOf = (code: string) => {
    const had = bins.get(code);
    if (had) return had;
    const g = new Group();
    g.position.set(...e.spot(code).at);
    bins.set(code, g);
    scene.add(g);
    return g;
  };
  /** the right side of a bin is kept for single cartons; the last one of four lies on top of the first */
  const lay = (bin: string, code: string, n: number, back = 0) => {
    const { s: side, h } = cartonSize(code);
    loose.set(bin, Array.from({ length: n }, (_, i) => {
      const m = stock.carton(code);
      const up = i === 3;
      m.position.set(SIDE - side / 2 - r() * 0.003, FLOOR + h / 2 + (up ? h : 0), 0.112 - back - (up ? 0.006 : i * (side + 0.007)));
      m.rotation.y = (r() - 0.5) * (up ? 0.5 : 0.12);
      binOf(bin).add(m);
      return m;
    }));
  };
  const left = (w: number) => -SIDE + w / 2 + 0.001;
  for (const l of s.lines) {
    let front = FRONT;
    for (const c of s.cases.filter((x) => x.bin === l.bin)) {
      const z = caseSize(c);
      const made = stock.boxOf(c);
      const deep = c.stand ? z.h : c.half ? z.w : z.d;
      const wide = c.half ? z.d : z.w;
      const p = new Vector3(left(wide) + (c.half ? 0.002 : r() * 0.002), FLOOR, front - deep / 2);
      const q = turn(UP, (r() - 0.5) * 0.03);
      if (c.stand) {
        // on its end the box turns about its foot, so its middle has to come up
        q.multiply(turn(X, Math.PI / 2));
        p.y = FLOOR + z.d / 2;
        p.z = front - z.h;
      } else if (c.half) q.multiply(turn(UP, Math.PI / 2));
      front -= deep + (c.stand ? 0.002 : 0.005);
      made.object.position.copy(p);
      made.object.quaternion.copy(q);
      binOf(l.bin).add(made.object);
      items.set(c.id, { c, ...made, bin: l.bin, p, q, lid: 0 });
    }
    lay(l.bin, l.code, l.loose, l.trap === "taken" ? 0.066 : 0);
  }
  // the bearings nobody asked about: closed boxes, all alike
  for (const b of BEARINGS.filter((x) => !s.lines.some((l) => l.bin === x.bin))) {
    const c: Case = { id: "BX-0188", code: b.code, bin: b.bin, pcs: 10, inside: 10, state: "sealed", received: "2026-06-14" };
    const z = caseSize(c);
    for (let i = 0; i < 2; i++) {
      const o = stock.boxOf(c, 4).object;
      o.position.set(left(z.w), FLOOR, FRONT - z.d / 2 - i * (z.d + 0.005));
      o.rotation.y = (r() - 0.5) * 0.03;
      binOf(b.bin).add(o);
    }
    if (b.outer < 60) lay(b.bin, b.code, 2);
  }
  const tookBin = s.lines.find((l) => l.trap === "taken")!.bin;
  const slip = slipModel(bag, s.slip);
  const slipHome = { p: new Vector3(0.058, FLOOR + 0.001, 0.112), q: turn(UP, -0.14) };
  slip.position.copy(slipHome.p);
  slip.quaternion.copy(slipHome.q);
  binOf(tookBin).add(slip);

  // ---- hands and eyes
  const orbit = { ...START };
  const spin = { a: 0, b: 0 };
  let held: string | null = null; // a box id, or "slip"
  let fully: string | null = null;
  /** the bin that is out; a box in the hand may belong somewhere else by now */
  let drawer: string | null = null;
  const binIn = (f: string | null) => (f?.startsWith("bin:") ? f.slice(4) : f?.startsWith("box:") ? items.get(f.slice(4))!.bin : f === "slip" ? tookBin : null);

  const pull = (code: string, out: number, end?: () => void) => {
    const spot = e.spot(code);
    const from = slid.get(code) ?? 0;
    if (from === out) return end?.();
    slid.set(code, out);
    sound.plastic();
    play(0.5, (k) => {
      const z = from + (out - from) * ease(k);
      room.setBin(spot, z);
      bins.get(code)?.position.setZ(spot.at[2] + z);
    }, end);
  };
  const objectOf = (id: string) => (id === "slip" ? slip : items.get(id)!.object);
  /** In front of the eyes, its top turned to the person. */
  const inHand = (id: string): [Vector3, Quaternion] => {
    const it = items.get(id);
    const far = !it ? 0.17 : it.lid ? 0.36 : it.c.half ? 0.27 : 0.31;
    const tilt = !it ? 0 : it.lid ? -0.2 : -0.42;
    const ahead = new Vector3(0, 0, -1).applyQuaternion(goal.q);
    const q = goal.q.clone().multiply(turn(UP, spin.a)).multiply(turn(X, spin.b + tilt)).multiply(turn(X, Math.PI / 2));
    const p = goal.p.clone().addScaledVector(ahead, far);
    // on a phone the words at the top of the screen need more room
    if (e.camera.aspect < 0.8) p.addScaledVector(new Vector3(0, -1, 0).applyQuaternion(goal.q), far * 0.09);
    // a box turns about its middle, not about its foot
    if (it) p.sub(new Vector3(0, caseSize(it.c).h / 2, 0).applyQuaternion(q));
    return [p, q];
  };
  const lid = (id: string, to: number) => {
    const it = items.get(id)!;
    if (!it.set || it.lid === to) return;
    const from = it.lid;
    it.lid = to;
    sound.card();
    play(0.8, (k) => it.set!(from + (to - from) * k));
  };

  return {
    /** what this round is about, for our own test scripts */
    scenario: s,
    view(f): View {
      if (f === "task") return { from: taskAt.clone().add(new Vector3(0.03, 0.52, 0.2)), to: taskAt.clone().add(new Vector3(0, 0, 0.005)), fov: 42 };
      const code = binIn(f)!;
      const t = new Vector3(...e.spot(code).at).add(new Vector3(0, 0.055, fully === code ? FULL + 0.055 : OUT + 0.075));
      const far = 0.47;
      const flat = Math.cos(orbit.up) * far;
      return { from: t.clone().add(new Vector3(Math.sin(orbit.yaw) * flat, Math.sin(orbit.up) * far, Math.cos(orbit.yaw) * flat)), to: t, fov: 42, tall: 1.48 };
    },
    reach(f) {
      if (!f.startsWith("bin:")) return [];
      const code = f.slice(4);
      const list = [...items.values()].filter((i) => i.bin === code).map((i) => ({ object: i.object as Object3D, use: `box:${i.c.id}`, name: `Pick up ${i.c.id}` }));
      if (code === tookBin) list.push({ object: slip, use: "slip", name: "Read the slip" });
      return list;
    },
    moved(to) {
      const [was, now] = [drawer, binIn(to)];
      drawer = now;
      if (was && was !== now) {
        pull(was, 0);
        fully = null;
      }
      if (now && was !== now) {
        Object.assign(orbit, START);
        e.glide();
        pull(now, OUT);
      }
      if (held && to !== `box:${held}` && to !== held) {
        const id = held;
        held = null;
        const home = id === "slip" ? { ...slipHome, bin: tookBin } : items.get(id)!;
        const o = objectOf(id);
        if (id !== "slip") lid(id, 0);
        bins.get(home.bin)!.attach(o);
        fly(o, home.p, home.q, 0.55, 0.05);
        sound.card();
      }
      spin.a = spin.b = 0;
      const next = to === "slip" ? "slip" : to?.startsWith("box:") ? to.slice(4) : null;
      if (next) {
        held = next;
        const o = objectOf(next);
        scene.attach(o);
        fly(o, ...inHand(next), 0.6, 0.03);
        sound.card();
      }
    },
    drag(f, dx, dy) {
      if (held) {
        spin.a = Math.max(-2.6, Math.min(2.6, spin.a + dx * 0.009));
        spin.b = Math.min(1.7, Math.max(-1.7, spin.b + dy * 0.009));
        if (e.busy()) return false;
        const [p, q] = inHand(held);
        objectOf(held).position.copy(p);
        objectOf(held).quaternion.copy(q);
        return true;
      }
      if (f.startsWith("bin:")) {
        orbit.yaw = Math.max(-1, Math.min(1, orbit.yaw - dx * 0.006));
        orbit.up = Math.max(0.42, Math.min(1.42, orbit.up + dy * 0.005));
      }
      return false;
    },

    /** Pulls the open bin right out, so its back comes from under the shelf above. */
    pullOut(code: string) {
      fully = code;
      e.glide();
      pull(code, FULL);
    },
    /** Opens or closes the lid of the box in the hand. */
    open(id: string, wide: boolean) {
      lid(id, wide ? 1 : 0);
      spin.a = spin.b = 0;
      fly(items.get(id)!.object, ...inHand(id), 0.7);
    },
    /** Puts a stray box in the bin it belongs in: that bin slides out for it and closes again. */
    move(id: string) {
      const it = items.get(id)!;
      const to = bearing(it.c.code).bin;
      const z = caseSize(it.c);
      const first = [...items.values()].filter((i) => i.bin === to).reduce((n, i) => n + caseSize(i.c).d + 0.005, 0);
      it.bin = to;
      it.p = new Vector3(left(z.w), FLOOR, FRONT - first - z.d / 2);
      it.q = turn(UP, 0.015);
      held = null;
      const g = bins.get(to)!;
      pull(to, OUT);
      g.attach(it.object);
      fly(it.object, new Vector3(it.p.x, 0.22, 0.16), it.q, 0.75, 0.05, () =>
        fly(it.object, it.p, it.q, 0.5, 0.02, () => {
          sound.card();
          if (binIn(e.focus()) !== to) pull(to, 0);
        }),
      );
    },
    /** Puts a box in the red bin for damaged stock. */
    aside(id: string) {
      const it = items.get(id)!;
      const n = room.red.children.filter((c) => c.name.startsWith("BX")).length;
      held = null;
      it.bin = "red";
      room.red.attach(it.object);
      fly(it.object, new Vector3(n % 2 ? 0.09 : -0.07, 0.008 + Math.floor(n / 2) * 0.062, 0.02), turn(UP, 0.1 - n * 0.16), 1.1, 0.4);
      sound.card();
    },
    /** Someone takes loose pieces while the count runs. */
    lend(bin: string, qty: number) {
      loose.get(bin)!.slice(-qty).forEach((m) => (m.visible = false));
      sound.card();
      e.reshade();
      e.wake();
    },
    /** Clips the green tag on a bin that has been counted, or takes it off when it has to be counted again. */
    tag(bin: string, on = true) {
      const g = bins.get(bin)!;
      const had = g.getObjectByName("tag");
      if (!on && had) {
        had.name = "off";
        return fly(had, new Vector3(0.072, 0.16, 0.36), had.quaternion.clone(), 0.35, 0, () => g.remove(had));
      }
      if (!on || had) return;
      const t = tagModel(bag, paint);
      t.name = "tag";
      g.add(t);
      t.position.set(0.07, 0.16, 0.26);
      fly(t, new Vector3(0.072, 0.1, 0.1935), new Quaternion(), 0.4, 0, () => sound.metal());
    },
  } satisfies Stage & Record<string, unknown>;
}
