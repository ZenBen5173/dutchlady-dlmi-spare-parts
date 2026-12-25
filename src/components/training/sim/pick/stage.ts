import { Group, Quaternion, Vector3, type Mesh } from "three";
import { ease, turn, UP, X, Z, type Engine, type Stage, type View } from "../engine";
import { bearingModel, caliperModel, cartonModel } from "../models";
import { clipboardModel, drawForm, trayModel } from "../props";
import { makeShelf } from "../shelf";
import { bearing, type Dim, type Scenario } from "@/lib/training/pick";

/** Topic 1: a job card and a tray on the counter, the worn bearing with a caliper on the bench, boxes in the bins. */
export function pickStage(e: Engine, s: Scenario) {
  const { bag, scene, room, paint, sound, hands, fly, play } = e;
  const shelf = makeShelf(e, s.boxes);

  // ---- counter
  const job = room.counter.clone().add(new Vector3(-0.85, 0, 0.1));
  const { board } = clipboardModel(bag, paint, (g, W, H) =>
    drawForm(g, W, H, {
      band: { text: "URGENT · MACHINE STOPPED", color: "#b5161d" },
      title: "Parts request",
      rows: [
        { label: "Job number", value: s.job, y: 0.21, typed: true },
        { label: "Machine", value: s.machine, y: 0.3 },
        { label: "What is wrong", value: "Bearing seized, shaft hot", y: 0.4 },
        { label: "Part needed", value: "Bearing, same as old one", y: 0.5 },
        { label: "How many", value: `${s.need} pcs`, y: 0.6 },
        { label: "Note", value: "Old bearing is on the bench.", y: 0.7 },
        { label: "", value: "Code is rubbed off!", y: 0.768 },
      ],
      foot: "Requested by: Maintenance, shift A",
    }),
  );
  board.position.copy(job).add(new Vector3(0, 0.002, 0));
  board.rotation.y = 0.12;
  const trayAt = room.counter.clone().add(new Vector3(0.05, 0.05, 0.1));
  const tray = trayModel(bag, paint.green, "HAND OVER HERE");
  tray.position.set(trayAt.x, room.counter.y + 0.001, trayAt.z);

  // ---- bench
  const size = bearing(s.code);
  const { x: bx, y: deck, z: bz } = room.bench;
  const worn = new Group();
  worn.add(bearingModel(bag, paint, size, true));
  worn.position.set(bx - 0.14, deck + 0.004 + size.width / 2000, bz - 0.25);
  worn.rotation.y = -Math.PI / 2;
  const caliper = caliperModel(bag, paint);
  const rest = { at: new Vector3(bx - 0.03, deck + 0.0095, bz - 0.32), turn: turn(UP, -Math.PI / 2).multiply(turn(X, -Math.PI / 2)) };
  caliper.group.position.copy(rest.at);
  caliper.group.quaternion.copy(rest.turn);
  scene.add(board, tray, worn, caliper.group);
  room.things.push(
    { id: "job", name: "Job card", object: board, at: [job.x, job.y, job.z], stand: [job.x, room.counter.z + 0.95] },
    { id: "tray", name: "Hand-over tray", object: tray, at: [trayAt.x, trayAt.y, trayAt.z], stand: [trayAt.x, room.counter.z + 0.95] },
    { id: "worn", name: "Worn bearing", object: worn, at: [worn.position.x, deck + 0.02, worn.position.z], stand: [bx - 0.85, bz - 0.25] },
  );

  const home = worn.position.clone();
  const lying = worn.quaternion.clone();
  const raised = home.clone().add(new Vector3(0, 0.05, 0));
  let measuring: Dim | null = null;
  let reading = 0;
  let held: Mesh[] = [];

  function measure(dim: Dim | null) {
    if (dim === measuring) return;
    measuring = dim;
    e.glide();
    if (!dim) {
      fly(caliper.group, rest.at, rest.turn, 0.5, 0.03);
      fly(worn, e.focus() === "worn" ? raised : home, lying, 0.5);
      play(0.4, (k) => caliper.set(reading * (1 - ease(k))));
      return;
    }
    sound.metal();
    const mm = 0.001;
    const across = turn(UP, -Math.PI / 2); // the beam runs left to right for someone at the bench
    const stood = dim === "width";
    const centre = home.clone();
    if (stood) centre.y = home.y - (size.width / 2) * mm + (size.outer / 2) * mm;
    fly(worn, centre, stood ? turn(X, Math.PI / 2).multiply(lying) : lying, 0.45);
    const real = size[dim];
    const q: Quaternion = dim === "bore" ? across.clone().multiply(turn(Z, Math.PI)) : across;
    // where the middle of the measured gap sits on the caliper, in its own millimetres
    const own = new Vector3(real / 2, dim === "bore" ? 26 : -33, 0);
    const to = centre.clone();
    if (stood) to.y += (size.outer / 2 - 5) * mm;
    const at = to.sub(own.multiplyScalar(mm).applyQuaternion(q));
    const open = dim === "bore" ? real - 7 : real + 9;
    const start = reading;
    reading = real + (dim === "bore" ? 0.01 : dim === "outer" ? -0.01 : 0);
    const above = at.clone().add(new Vector3(0, 0.055, 0));
    play(0.35, (k) => caliper.set(start + (open - start) * ease(k)));
    fly(caliper.group, above, q, 0.45, 0.02, () => fly(caliper.group, at, q, 0.35, 0, () => play(0.45, (k) => caliper.set(open + (reading - open) * ease(k)), () => sound.metal())));
  }

  return {
    view(f): View {
      if (f === "job") return { from: job.clone().add(new Vector3(0.03, 0.52, 0.2)), to: job.clone().add(new Vector3(0, 0, 0.005)), fov: 42 };
      if (f === "tray") return { from: trayAt.clone().add(new Vector3(0, 0.5, 0.55)), to: trayAt, fov: 46 };
      if (f !== "worn") return shelf.view(f);
      const t = home.clone().add(new Vector3(0, measuring ? 0.022 : 0.05, measuring === "bore" ? -0.045 : measuring ? 0.035 : 0));
      if (!measuring) t.x += 0.028; // leaves the caliper clear of the instructions
      return { from: t.clone().add(measuring ? new Vector3(-0.25, 0.14, 0) : new Vector3(-0.14, 0.215, 0)), to: t, fov: 34, tall: 1.85 };
    },
    reach: shelf.reach,
    moved(to, from) {
      shelf.moved(to, from);
      if (from === "worn") measure(null);
      if (to === "worn") fly(worn, raised, lying, 0.5);
      else if (from === "worn") fly(worn, home, lying, 0.4);
    },
    drag: (_, dx, dy) => shelf.drag(dx, dy),
    carries: (f) => f === "tray",

    measure,
    aside: (id: string) => shelf.aside(id),
    take(id: string, qty: number) {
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
      e.wake();
    },
    hand() {
      held.forEach((m, i) => {
        tray.attach(m);
        fly(m, new Vector3(-0.12 + (i % 3) * 0.085, 0.016 + Math.floor(i / 3) * 0.02, i % 2 ? 0.03 : -0.02), turn(UP, 0.1 * (i - 1)), 0.7, 0.08);
        m.scale.setScalar(1);
      });
      held = [];
      sound.card();
    },
  } satisfies Stage & Record<string, unknown>;
}
