import { Group, Quaternion, Vector3, type Object3D } from "three";
import { ease, turn, UP, X, type Engine, type View } from "./engine";
import { BOX, stockBoxModel } from "./models";
import { bearing, type StockBox } from "@/lib/training/pick";
import { seeded } from "@/lib/training/sim";

/** How far a bin slides out when it is opened. */
const OUT = 0.21;
/** a box is first held a little tilted, so its front shows as well as its label */
const TILT = -0.42;
export const FLAT = new Quaternion();

/** The place of the nth of three boxes lying side by side in a bin. */
export const boxPlace = (n: number) => new Vector3((n - 1) * (BOX.w + 0.0035), BOX.h / 2 + 0.008, 0.095 + (n % 2) * 0.006);

/**
 * Bearing boxes in their bins, and what a hand does with them: slide a bin out, lift a box to read it, turn it, put it
 * back. A topic calls `moved` and `drag` from its stage for the names "bin:B2-2" and "box:BX-0162".
 */
export function makeShelf(e: Engine, list: StockBox[]) {
  const { room, bag, paint, scene, goal, fly, play, sound } = e;
  const r = seeded(5);
  const boxes = new Map<string, Object3D>();
  const bins = new Map<string, Group>();
  const homes = new Map<string, { p: Vector3; q: Quaternion; parent: Object3D }>();
  const gone = new Set<string>();
  const slid = new Map<string, number>();
  const spin = { a: 0, b: 0 };
  let lifted: string | null = null;

  const binOf = (code: string) => {
    const had = bins.get(code);
    if (had) return had;
    const g = new Group();
    g.position.set(...e.spot(code).at);
    bins.set(code, g);
    scene.add(g);
    return g;
  };
  const count = new Map<string, number>();
  for (const b of list) {
    const code = bearing(b.code).bin;
    const n = count.get(code) ?? 0;
    count.set(code, n + 1);
    const m = stockBoxModel(bag, paint, b);
    m.position.copy(boxPlace(n));
    m.rotation.y = (r() - 0.5) * 0.05;
    m.name = b.id;
    binOf(code).add(m);
    boxes.set(b.id, m);
    homes.set(b.id, { p: m.position.clone(), q: m.quaternion.clone(), parent: m.parent! });
  }
  const placeOf = (id: string) => bearing(list.find((b) => b.id === id)!.code).bin;
  const binIn = (f: string | null) => (f?.startsWith("bin:") ? f.slice(4) : f?.startsWith("box:") ? placeOf(f.slice(4)) : null);

  const pull = (code: string, out: number) => {
    const spot = e.spot(code);
    const from = slid.get(code) ?? 0;
    if (from === out) return;
    slid.set(code, out);
    sound.plastic();
    play(0.5, (k) => {
      const z = from + (out - from) * ease(k);
      room.setBin(spot, z);
      bins.get(code)?.position.setZ(spot.at[2] + z);
    });
  };
  const inHand = (): [Vector3, Quaternion] => {
    const ahead = new Vector3(0, 0, -1).applyQuaternion(goal.q);
    const q = turn(UP, spin.a).multiply(turn(X, spin.b + TILT));
    return [goal.p.clone().addScaledVector(ahead, 0.27), goal.q.clone().multiply(q).multiply(turn(X, Math.PI / 2))];
  };

  return {
    boxes,
    homes,
    /** boxes that have left their bin for good */
    gone,
    binOf,
    binIn,
    pull,
    /** The close-up of an open bin. */
    view(focus: string): View {
      const t = new Vector3(...e.spot(binIn(focus)!).at).add(new Vector3(0, 0.07, OUT + 0.08));
      return { from: t.clone().add(new Vector3(0, 0.4, 0.27)), to: t, fov: 42 };
    },
    reach: (focus: string) =>
      focus.startsWith("bin:") ? list.filter((b) => placeOf(b.id) === focus.slice(4) && !gone.has(b.id)).map((b) => ({ object: boxes.get(b.id)!, use: `box:${b.id}`, name: `Pick up ${b.id}` })) : [],
    moved(to: string | null, from: string | null) {
      const [was, now] = [binIn(from), binIn(to)];
      if (was && was !== now) pull(was, 0);
      if (now && was !== now) pull(now, OUT);
      // a box in the hand goes back before anything else is picked up
      if (lifted && to !== `box:${lifted}`) {
        const [id, o] = [lifted, boxes.get(lifted)!];
        lifted = null;
        const home = homes.get(id)!;
        if (!gone.has(id)) {
          home.parent.attach(o);
          fly(o, home.p, home.q, 0.45, 0.03);
        }
        sound.card();
      }
      spin.a = spin.b = 0;
      if (to?.startsWith("box:")) {
        lifted = to.slice(4);
        const o = boxes.get(lifted)!;
        scene.attach(o);
        fly(o, ...inHand(), 0.55, 0.02);
        sound.card();
      }
    },
    drag(dx: number, dy: number) {
      if (!lifted) return false;
      spin.a += dx * 0.009;
      spin.b = Math.min(1.7, Math.max(-1.7, spin.b + dy * 0.009));
      if (e.busy()) return false;
      const [p, q] = inHand();
      boxes.get(lifted)!.position.copy(p);
      boxes.get(lifted)!.quaternion.copy(q);
      return true;
    },
    /** Puts a box somewhere else for good: `to` becomes its parent, `p` and `q` are its place in there. */
    move(id: string, to: Object3D, p: Vector3, q: Quaternion, lift = 0.35) {
      const o = boxes.get(id)!;
      gone.add(id);
      if (lifted === id) lifted = null;
      to.attach(o);
      fly(o, p, q, 1, lift);
      sound.card();
    },
    /** Puts a box in the red bin for damaged stock. */
    aside(id: string) {
      const n = room.red.children.filter((c) => c.name.startsWith("BX")).length;
      this.move(id, room.red, new Vector3(-0.12 + n * 0.075, 0.036, 0), turn(UP, 0.12 - n * 0.1));
    },
  };
}
