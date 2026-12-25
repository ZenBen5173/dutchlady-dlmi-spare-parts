import { Quaternion, Vector3, type Mesh, type MeshStandardMaterial, type Object3D } from "three";
import { ease, turn, X, type Engine, type Focus, type Stage, type View } from "../engine";
import type { Ink } from "../kit";
import { cartonModel } from "../models";
import { makeShelf } from "../shelf";
import { boardModel, cellAt, type PinId } from "./board";
import { openable } from "./box";
import { boardText, hallModel } from "./hall";
import { live, text } from "./live";
import { makeNoise } from "./noise";
import { LINES, phoneModel } from "./phone";
import { bearing } from "@/lib/training/pick";
import { ASSUMED } from "@/lib/downtime";
import { PER_HOUR } from "@/lib/training/sim";
import { CELLS, dayName, inSystem, MACHINE, mine, OTHER, rm, stopCost, SUPPLIERS, usable, type LateBox, type Scenario, type Stop, type Story } from "@/lib/training/late";

export type Caller = "supplier" | "maintenance" | "production";
/** What the days are doing right now, for the panels around the room. */
export interface Live {
  day: number;
  left: number;
  stop: Stop | null;
  hours: number;
  lost: number;
  over: boolean;
  say: string;
}

const RIGHT = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -Math.PI / 2);
/** seconds for one day, and for all the hours the machine stands still */
const DAY = 0.95;
const STILL = 8.5;

/** Topic 4: a phone, an email, the bin, the wall planner, and a window on the line that must not stop. */
export function lateStage(e: Engine, s: Scenario) {
  const { bag, scene, room, paint, sound, fly, play, camera } = e;
  const shelf = makeShelf(e, s.boxes);
  const lids = new Map<string, { lid: Object3D; rusty: Object3D | null; b: LateBox }>();
  for (const b of mine(s)) lids.set(b.id, { ...openable(bag, paint, shelf.boxes.get(b.id) as Mesh, b), b });
  const opened = new Set<string>();

  // ---- counter: phone and email
  const at = room.counter.clone().add(new Vector3(-0.62, 0, 0.1));
  const p = phoneModel(bag, paint);
  p.phone.position.copy(at);
  p.phone.rotation.y = 0.16;
  scene.add(p.phone);
  const noise = makeNoise();
  const mute = sound.mute;
  let quiet = false;
  sound.mute = (q) => {
    quiet = q;
    mute(q);
    noise.mute(q);
  };
  let ringing = 0;
  const inbox = live(bag, 0.515, 0.295, (g, w, h) => mail(g, w, h, s), 2600);
  const screen = room.screen.material as MeshStandardMaterial;
  screen.map = screen.emissiveMap = (inbox.mesh.material as MeshStandardMaterial).map;
  screen.needsUpdate = true;

  // ---- the right wall: planner, window, display, tower
  const plan = boardModel(bag, paint, s);
  plan.board.quaternion.copy(RIGHT);
  plan.board.position.set(5.985, 1.5, 2.44);
  const h = hallModel(bag, paint);
  h.wall.quaternion.copy(RIGHT);
  h.wall.position.set(6, 0, 0.98);
  scene.add(plan.board, h.wall);
  room.walls.push({ x0: 5.62, x1: 6, z0: 0.35, z1: 1.45 });
  room.things.push(
    { id: "phone", name: "Desk phone", object: p.phone, at: [at.x, at.y + 0.08, at.z], stand: [at.x, room.counter.z + 0.95] },
    { id: "pc", name: "Email", object: room.pc, at: [room.counter.x + 0.88, room.counter.y + 0.34, room.counter.z - 0.05], stand: [room.counter.x + 0.75, room.counter.z + 0.95] },
    { id: "board", name: "Wall planner", object: plan.board, at: [5.98, 1.62, 2.44], stand: [4.7, 2.0] },
    { id: "window", name: "Filling line", object: h.clickable[0], at: [5.98, 1.6, 0.98], stand: [4.6, 1.85] },
  );
  h.display.draw(boardText({ state: "running", machine: MACHINE, date: dayName(s, 0), a: ["NEEDS A NEW BEARING", `Every ${s.every} days`] }));
  h.panel(true);
  h.tower.set("green");
  h.inTower.set("green");
  h.second.set("green");
  h.clock(8.1);

  // ---- the row of bearings on the shelf under the window
  const size = bearing(s.code);
  const { mesh: carton } = cartonModel(bag, size);
  // drawn half as big again, so each one can be counted from across the room
  const big = 1.5;
  const tall = (size.outer + 4) * 0.001 * big;
  const wide = tall + 0.007;
  const row: Object3D[] = [];
  const slot = (i: number) => new Vector3(h.shelf.x + 0.01 + (i % 11) * wide, h.shelf.y + tall / 2 + Math.floor(i / 11) * (tall + 0.001), h.shelf.z + 0.06);
  const stood = turn(X, Math.PI / 2 - 0.05);
  const bring = (n: number, wait = 0.07) => {
    const from = row.length;
    for (let i = 0; i < n; i++) {
      const c = carton.clone();
      c.scale.setScalar(big);
      c.quaternion.copy(stood);
      c.position.copy(slot(from + i)).add(new Vector3(-0.5, -0.5, 1.0));
      h.wall.add(c);
      row.push(c);
      glideTo(c, slot(from + i), 0.55, i * wait, 0.1, i % 3 ? undefined : sound.card);
    }
  };
  const hand = (n: number) => {
    for (let i = 0; i < n && row.length; i++) {
      const c = row.pop()!;
      glideTo(c, h.hatch, 0.6, i * 0.1, 0.07, () => c.removeFromParent());
    }
    if (n) sound.plastic();
  };

  // ---- the topic's own clock. It only asks for a new picture while the line can be seen.
  type Glide = { o: Object3D; from: Vector3; to: Vector3; t: number; len: number; lift: number; end?: () => void };
  let glides: Glide[] = [];
  function glideTo(o: Object3D, to: Vector3, len: number, wait: number, lift: number, end?: () => void) {
    if (e.calm) {
      o.position.copy(to);
      return end?.();
    }
    glides.push({ o, from: o.position.clone(), to: to.clone(), t: -wait, len, lift, end });
  }
  let speed = e.calm ? 0 : 0.42;
  let goal = speed;
  let show: ((dt: number) => void) | null = null;
  let frame = requestAnimationFrame(loop);
  let last = performance.now();
  const [ahead, to, middle] = [new Vector3(), new Vector3(), new Vector3(6, 1.6, 0.98)];
  function loop(now: number) {
    frame = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const f = e.focus();
    if (ringing) {
      const t = (now / 1000) % 2.6;
      const on = t < 0.44 || (t > 0.62 && t < 1.06);
      const glow = on ? 3 : 0.2;
      const blink = p.lamp.emissiveIntensity !== glow;
      p.lamp.emissiveIntensity = glow;
      if (f === "phone" && !e.calm && !e.busy()) p.handset.rotation.z = (on ? Math.sin(now * 0.11) * 0.012 : 0);
      // from across the room only the lamp is seen, so the room is drawn again only when it changes
      if (f === "phone" || (!f && blink)) e.wake();
    }
    show?.(dt);
    if (glides.length) {
      const now2 = glides;
      glides = [];
      for (const m of now2) {
        m.t += dt;
        const k = Math.min(1, Math.max(0, m.t / m.len));
        if (m.t > 0) {
          m.o.position.lerpVectors(m.from, m.to, ease(k));
          m.o.position.y += Math.sin(k * Math.PI) * m.lift;
        }
        if (k < 1) glides.push(m);
        else m.end?.();
      }
      e.wake();
    }
    speed += (goal - speed) * Math.min(1, dt * 2.2);
    if (Math.abs(speed) < 0.002) speed = 0;
    if (!speed) return;
    // seen from close by, or on the way there
    to.copy(middle).sub(camera.position);
    const near = f === "days" || (!f && to.length() < 5 && camera.getWorldDirection(ahead).dot(to.normalize()) > 0.62);
    if (!near) return;
    h.roll(speed * dt);
    e.wake();
  }

  const lift = (up: boolean) => {
    sound.plastic();
    const goalAt = up ? p.up : p.rest;
    fly(p.handset, goalAt.p, goalAt.q, 0.6, up ? 0.03 : 0.05, () => !up && sound.plastic());
    play(0.6, () => p.hang(), () => p.hang());
  };
  const says = (big: string, small: string) =>
    p.show((g, w, k) => {
      g.fillStyle = "#cfe0d4";
      g.fillRect(0, 0, w, k);
      text(g, small, w * 0.05, k * 0.36, k * 0.2, { bold: 500, color: "#1d2b22", max: w * 0.9 });
      text(g, big, w * 0.05, k * 0.76, k * 0.25, { bold: 800, color: "#1d2b22", max: w * 0.9 });
    });

  /** The tape on the planner follows the two magnets. */
  const pinned: Record<PinId, number | null> = { runsOut: null, arrives: null };
  const retape = () => {
    const [a, b] = [pinned.runsOut, pinned.arrives];
    [...plan.tapes.gap, ...plan.tapes.spare].forEach((m) => (m.visible = false));
    if (a === null || b === null) return;
    const list = a < b ? plan.tapes.gap : plan.tapes.spare;
    const [from, end] = a < b ? [a, b] : [b + 1, a];
    for (let c = from, i = 0; c < end && c < CELLS; c++, i++) {
      const m = list[c];
      const home = plan.tapeAt(c);
      m.visible = true;
      m.position.copy(home);
      if (e.calm) continue;
      m.scale.x = 0.001;
      play(0.3 + i * 0.13, (k) => {
        const g = ease(Math.max(0, (k * (0.3 + i * 0.13) - i * 0.13) / 0.3));
        m.scale.x = Math.max(0.001, g);
        m.position.x = home.x - ((1 - g) * 0.158) / 2;
      }, sound.card);
    }
    e.wake();
  };

  function shut(id: string) {
    const l = lids.get(id);
    if (!l || !opened.delete(id)) return;
    if (l.rusty) {
      const y = l.rusty.position.y;
      play(0.3, (k) => (l.rusty!.position.y = y * (1 - k)), () => (l.rusty!.visible = false));
    } else {
      const a = l.lid.rotation.x;
      play(0.35, (k) => (l.lid.rotation.x = a * (1 - ease(k))));
    }
  }

  return {
    start: { x: 0.45, z: 4.5, yaw: -0.3, pitch: -0.12 },
    view(f): View {
      const slim = camera.aspect < 0.8;
      if (f === "phone") return { from: at.clone().add(new Vector3(0.05, 0.37, 0.33)), to: at.clone().add(new Vector3(0.0, 0.035, 0.02)), fov: 43, tall: 1.4 };
      if (f === "pc") {
        const c = room.screen.getWorldPosition(new Vector3());
        const n = new Vector3(0, 0, 1).applyQuaternion(room.screen.getWorldQuaternion(new Quaternion()));
        // a phone held upright shows the message without the list beside it
        if (slim) c.add(new Vector3(0.06, 0, 0).applyQuaternion(room.screen.getWorldQuaternion(new Quaternion())));
        return { from: c.clone().addScaledVector(n, 0.56).add(new Vector3(0, 0.018, 0)), to: c.add(new Vector3(0, 0.018, 0)), fov: 42, tall: 1.68 };
      }
      if (f === "board") return { from: new Vector3(4.33, 1.555, 2.44), to: new Vector3(5.985, 1.55, 2.44), fov: 43, tall: 1.92 };
      if (f === "days") {
        if (slim) return { from: new Vector3(3.3, 1.86, 1.02), to: new Vector3(6, 2.02, 1.02), fov: 45, tall: 1.42 };
        return { from: new Vector3(3.16, 1.74, 1.73), to: new Vector3(6, 1.75, 1.73), fov: 47 };
      }
      return shelf.view(f);
    },
    reach(f) {
      if (f === "phone") return ringing ? [{ object: p.handset, use: "answer", name: "Pick up" }] : p.keys.map((o, i) => ({ object: o, use: `call:${(["supplier", "maintenance", "production"] as const)[i]}`, name: `Call ${LINES[i].toLowerCase()}` }));
      if (f === "board")
        return [
          ...plan.cells.map((o, i) => ({ object: o, use: `cell:${i}`, name: i < s.today ? "Already over" : dayName(s, i - s.today) })),
          { object: plan.pins.runsOut, use: "pin:runsOut", name: "Stock runs out" },
          { object: plan.pins.arrives, use: "pin:arrives", name: "Delivery arrives" },
        ];
      return shelf.reach(f);
    },
    moved(to: Focus, from: Focus) {
      if (from?.startsWith("box:")) shut(from.slice(4));
      shelf.moved(to, from);
    },
    drag: (_f: string, dx: number, dy: number) => shelf.drag(dx, dy),
    dispose() {
      cancelAnimationFrame(frame);
      noise.dispose();
    },

    // ---- phone
    ring() {
      ringing = 1;
      noise.ring(true);
      says(SUPPLIERS.late.name, "Incoming call");
      e.wake();
    },
    answer() {
      ringing = 0;
      noise.ring(false);
      p.lamp.emissiveIntensity = 0;
      p.handset.quaternion.copy(p.rest.q);
      says(SUPPLIERS.late.name, "On the line");
      lift(true);
    },
    call(who: Caller) {
      const i = ["supplier", "maintenance", "production"].indexOf(who);
      const key = p.keys[i];
      play(0.18, (k) => (key.position.y = -Math.sin(k * Math.PI) * 0.0025), () => sound.beep());
      says(["Selat Bearings", "Maintenance", "Production"][i], "On the line");
      lift(true);
    },
    hangUp() {
      lift(false);
      p.show();
    },

    // ---- boxes
    openBox(id: string) {
      const l = lids.get(id)!;
      if (opened.has(id)) return;
      opened.add(id);
      sound.card();
      if (!l.rusty) return play(0.7, (k) => (l.lid.rotation.x = -ease(k) * 2.5));
      const o = l.rusty;
      o.visible = true;
      o.quaternion.copy(turn(X, 0.5));
      // out of the torn corner, towards the eye
      play(0.8, (k) => {
        o.position.set(0.004, 0.012 + ease(k) * 0.058, 0.024 * ease(k) + 0.004);
        o.scale.setScalar(0.5 + ease(k) * 0.42);
      }, sound.metal);
    },
    // ---- planner
    pin(id: PinId, cell: number) {
      pinned[id] = cell;
      const o = plan.pins[id];
      const end = plan.pinAt(id, cell);
      fly(o, end.clone().add(new Vector3(0, 0, 0.05)), plan.flat, 0.4, 0.02, () => fly(o, end, plan.flat, 0.12, 0, () => {
        sound.metal();
        retape();
      }));
    },
    moveOverhaul(yes: boolean) {
      plan.overhaul.position.copy(plan.onDay(yes ? s.overhaul.to : s.overhaul.day));
      e.wake();
    },

    // ---- the days
    /** Lets the days go by as the rules worked them out. `on` hears every change, and `over` once at the end. */
    run(story: Story, on: (l: Live) => void) {
      const cost = stopCost(s);
      const start = usable(s);
      let [t, seen, came, took] = [0, -1, false, false];
      let state: "days" | "still" | "end" = "days";
      let shown = -1;
      const stop = story.stop;
      const lastDay = story.log[story.log.length - 1].day;
      const left = (i: number) => (i < 0 ? start : (story.log[i]?.left ?? 0));
      const now: Live = { day: 0, left: start, stop: null, hours: 0, lost: 0, over: false, say: "" };
      const tell = (x: Partial<Live>) => on({ ...Object.assign(now, x) });
      const table = (extra: Partial<Parameters<typeof boardText>[0]> = {}) =>
        h.display.draw(boardText({ state: "running", machine: MACHINE, date: dayName(s, now.day), a: ["BEARINGS LEFT", String(now.left)], b: story.spent ? ["SPENT", rm(story.spent)] : undefined, ...extra }));
      const mark = (day: number) => {
        const c = Math.min(CELLS - 1, s.today + day);
        if (c > 0) plan.strokes[c - 1].visible = true;
        glideTo(plan.today, cellAt(c, 0.0225), 0.3, 0, 0);
        // a day marked as empty that is not empty after all
        if (!(stop && day >= stop.day) && plan.tapes.gap[c].visible) {
          plan.tapes.gap[c].visible = false;
          plan.tapes.spare[c].visible = true;
          plan.tapes.spare[c].position.copy(plan.tapeAt(c));
          plan.tapes.spare[c].scale.x = 1;
        }
      };
      bring(start);
      noise.line(1, 1.2);
      tell({ say: `${start} good bearings${start < inSystem(s) ? `, not ${inSystem(s)}` : ""}. The filler uses one every ${s.every} days.` });
      table();
      t = e.calm ? 0 : -2.2;

      const halt = () => {
        state = "still";
        t = 0;
        const other = stop!.machine === OTHER;
        goal = 0;
        noise.line(0, 1.1);
        if (!quiet) mute(true); // even the room goes quiet
        setTimeout(() => {
          noise.alarm();
          h.tower.set("red");
          (other ? h.second : h.inTower).set("red");
          if (!other) h.panel(false);
          h.display.draw(boardText({ state: "stopped", machine: stop!.machine, date: dayName(s, stop!.day), a: ["STOPPED FOR", "0 h"], b: ["LOST SO FAR", "RM 0"] }));
          e.wake();
        }, e.calm ? 0 : 900);
        tell({ stop, say: stop!.why === "seal" ? "Water got into the wrong bearing. It failed." : stop!.why === "borrowed" ? `The ${OTHER} needs its bearings back. There are none.` : "The filler needs a bearing. The shelf is empty." });
      };
      /** what people do while the machine stands still, by the share of the time that has gone */
      const lines: [number, string][] = [
        [0.02, "Production calls: when does the part come?"],
        [0.3, "The milk is ready, but it cannot be packed."],
        [0.62, stop && stop.rescue ? `Now someone pays for express too: ${rm(stop.rescue)}.` : "Everybody waits for one small part."],
      ];
      let said = -1;

      const finish = () => {
        state = "end";
        show = null;
        mute(quiet);
        goal = e.calm ? 0 : 0.42;
        noise.line(0.6, 1.5);
        h.light(1, 0);
        h.tower.set("green");
        h.inTower.set("green");
        h.second.set("green");
        h.panel(true);
        if (stop) {
          bring(5);
          h.display.draw(boardText({ state: "running", machine: stop.machine, date: dayName(s, stop.day + stop.days), a: ["STOPPED FOR", `${stop.hours} h`], b: ["THIS STOP COST", rm(stop.cost)] }));
          tell({ over: true, lost: stop.cost, hours: stop.hours, say: `The part is here. The machine runs again after ${stop.hours} hours.` });
        } else {
          h.display.draw(boardText({ state: "running", machine: MACHINE, date: dayName(s, now.day), a: ["SPENT", rm(story.spent)], b: ["A STOP WOULD COST", rm(cost)] }));
          tell({ over: true, say: "The delivery is here. The filler never stopped." });
        }
        e.wake();
      };

      show = (dt) => {
        t += dt * (e.calm ? 1.6 : 1);
        e.wake();
        if (state === "days") {
          if (t < 0) return;
          const i = Math.min(story.log.length - 1, Math.floor(t / DAY));
          const k = (t - i * DAY) / DAY;
          const d = story.log[i];
          if (i !== seen) {
            [seen, came, took] = [i, false, false];
            if (i) noise.tick();
            mark(d.day);
            tell({ day: d.day, say: d.overhaul ? `The overhaul takes ${s.overhaul.needs}.` : d.came.length ? `${d.came.map((c) => c.qty).reduce((a, b) => a + b, 0)} new bearings arrive.` : left(i) === 0 && !d.used ? "The shelf is empty." : "" });
            table();
          }
          h.clock(6 + k * 24);
          // evening comes, and goes
          const night = e.calm ? 0 : Math.max(0, Math.sin((k - 0.55) * Math.PI * 2.2)) * (k > 0.55 ? 1 : 0);
          h.light(1 - night * 0.45, 0);
          if (!came && k > 0.12) {
            came = true;
            const n = d.came.reduce((a, c) => a + c.qty, 0);
            if (n) {
              bring(n, 0.03);
              tell({ left: left(i - 1) + n });
              table();
            }
            if (stop && i === story.log.length - 1) return halt();
          }
          if (!took && k > 0.5) {
            took = true;
            hand(d.used);
            tell({ left: d.left });
            table();
          }
          if (!stop && t >= (lastDay + 1) * DAY) finish();
          return;
        }
        if (state !== "still" || !stop) return;
        // a moment of silence first, then the hours
        const wait = 2.4;
        const dim = Math.min(1, t / 1.4);
        const k = Math.min(1, Math.max(0, (t - wait) / STILL));
        h.light(1 - dim * 0.5, dim * (e.calm ? 0.7 : 0.62 + Math.sin(t * 2.4) * 0.12));
        if (k <= 0) return;
        const hours = Math.floor(k * stop.hours);
        const n = lines.filter(([a]) => k >= a).length - 1;
        if (n !== said) {
          said = n;
          if (n === 0) noise.once();
          tell({ say: lines[n][1] });
        }
        h.clock(6 + k * stop.days * 24);
        if (hours !== shown) {
          shown = hours;
          noise.tick();
          const day = stop.day + Math.min(stop.days, Math.floor(hours / ASSUMED.hours_per_day));
          if (day !== now.day) mark(day);
          const lost = hours * PER_HOUR;
          tell({ hours, lost, day });
          h.display.draw(boardText({ state: "stopped", machine: stop.machine, date: dayName(s, day), a: ["STOPPED FOR", `${hours} h`], b: ["LOST SO FAR", rm(lost)] }));
        }
        if (t > wait + STILL + 0.9) finish();
      };
    },
  } satisfies Stage & Record<string, unknown>;
}

/** The supplier's email, on the counter's computer. */
function mail(g: Ink, W: number, H: number, s: Scenario) {
  g.fillStyle = "#fff";
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#123a6b";
  g.fillRect(0, 0, W, H * 0.075);
  text(g, "Mail", W * 0.018, H * 0.053, H * 0.042, { bold: 700, color: "#fff" });
  g.fillStyle = "#f1f3f6";
  g.fillRect(0, H * 0.075, W * 0.25, H);
  const list: [string, string, boolean][] = [["Selat Bearings", `Late: ${s.order}`, true], ["Maintenance", "Overhaul plan", false], ["Production", "Shift plan", false], ["Store", "Floor cleaned", false]];
  list.forEach(([a, b, on], i) => {
    const y = H * (0.075 + i * 0.135);
    if (on) {
      g.fillStyle = "#dbe6ff";
      g.fillRect(0, y, W * 0.25, H * 0.135);
      g.fillStyle = "#3e63dd";
      g.fillRect(0, y, W * 0.005, H * 0.135);
    }
    text(g, a, W * 0.02, y + H * 0.055, H * 0.036, { bold: on ? 800 : 600, max: W * 0.22 });
    text(g, b, W * 0.02, y + H * 0.101, H * 0.032, { bold: 500, color: "#5a6068", max: W * 0.22 });
  });
  const x = W * 0.285;
  text(g, `Late delivery: ${s.order}`, x, H * 0.165, H * 0.058, { bold: 800 });
  text(g, `From: ${SUPPLIERS.late.name}, sales`, x, H * 0.222, H * 0.034, { bold: 500, color: "#5a6068" });
  g.fillStyle = "#d9dde3";
  g.fillRect(x, H * 0.245, W * 0.68, 2);
  text(g, "Good morning. Our factory is behind.", x, H * 0.312, H * 0.04, { bold: 500 });
  text(g, "This order will be late:", x, H * 0.364, H * 0.04, { bold: 500 });
  const rows: [string, string][] = [["Part", `Bearing ${s.code}`], ["Quantity", `${s.ordered} pcs`], ["Promised", dayName(s, s.promised)], ["New date", dayName(s, s.arrives)]];
  rows.forEach(([a, b], i) => {
    const y = H * (0.4 + i * 0.088);
    const now = i === 3;
    g.fillStyle = now ? "#fdecec" : i % 2 ? "#fff" : "#f6f7f9";
    g.fillRect(x, y, W * 0.68, H * 0.084);
    text(g, a, x + W * 0.015, y + H * 0.058, H * 0.042, { bold: 500, color: "#4a5058" });
    text(g, b, x + W * 0.19, y + H * 0.06, H * 0.05, { bold: 800, color: now ? "#b5161d" : "#14181c" });
    if (now) text(g, `${s.arrives - s.promised} days later`, x + W * 0.665, y + H * 0.058, H * 0.038, { bold: 600, color: "#b5161d", align: "right" });
  });
  text(g, `We can send it by express for ${rm(ASSUMED.express_fee)}.`, x, H * 0.82, H * 0.04, { bold: 500 });
  text(g, `Then it comes on ${dayName(s, s.expressDay)}.`, x, H * 0.872, H * 0.04, { bold: 500 });
  text(g, "Sorry for the trouble.", x, H * 0.94, H * 0.04, { bold: 500 });
}
