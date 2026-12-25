import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, type Material, type Object3D } from "three";
import { Batch, box, canvas, join, moved, texture, type Bag } from "../kit";
import { bearingModel, BOX, cartonModel } from "../models";
import type { Paint } from "../paint";
import { bearing } from "@/lib/training/pick";
import type { LateBox } from "@/lib/training/late";

/**
 * Turns a closed stock box into one that opens: walls, a lid on a hinge with the same label, and the bearings that are
 * really in it, each in its own carton, standing in a row. A damaged box stays as it is, and shows a rusty bearing.
 */
export function openable(bag: Bag, paint: Paint, m: Mesh, b: LateBox): { lid: Object3D; rusty: Object3D | null } {
  const size = bearing(b.code);
  if (b.damaged) {
    const rusty = new Group();
    const old = bearingModel(bag, paint, size, true);
    // this one stood in water: brown, rough steel, with a few places still bare, and rust run over the seal
    const spots = (ground: string, tones: string[], n: number, over?: CanvasImageSource) => canvas(512, 512, (g) => {
      g.fillStyle = ground;
      g.fillRect(0, 0, 512, 512);
      if (over) g.drawImage(over, 0, 0, 512, 512);
      for (let i = 0; i < n; i++) {
        const [x, y, r] = [(i * 197.3) % 512, (i * 331.7 + ((i * i) % 97)) % 512, 3 + ((i * 13) % 23)];
        g.globalAlpha = 0.16 + ((i * 7) % 10) / 22;
        g.fillStyle = tones[i % tones.length];
        g.beginPath();
        g.ellipse(x, y, r, r * (0.5 + ((i * 5) % 7) / 10), i, 0, 7);
        g.fill();
      }
    });
    const rust = bag.keep(new MeshStandardMaterial({ roughness: 0.92, metalness: 0.15, map: texture(bag, spots("#8a4b24", ["#5d2c14", "#b5652b", "#c98443", "#40200f", "#8f8a84"], 420)) }));
    old.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const was = o.material as MeshStandardMaterial;
      if (was === paint.rusty) o.material = rust;
      else if (was.map) {
        const seal = bag.keep(was.clone());
        seal.map = texture(bag, spots("#1b1c1e", ["#7a3f1c", "#a35a28", "#4d2512"], 60, was.map.image as CanvasImageSource));
        o.material = seal;
      }
    });
    rusty.add(old);
    rusty.visible = false;
    m.add(rusty);
    return { lid: rusty, rusty };
  }
  const { w, h, d } = BOX;
  const [side, , top] = m.material as Material[];
  const t = 0.0016;
  m.geometry = bag.keep(join([
    moved(new BoxGeometry(w, t, d), [0, -h / 2 + t / 2, 0]),
    moved(new BoxGeometry(t, h - t, d), [-w / 2 + t / 2, 0, 0]), moved(new BoxGeometry(t, h - t, d), [w / 2 - t / 2, 0, 0]),
    moved(new BoxGeometry(w - t * 2, h - t, t), [0, 0, -d / 2 + t / 2]), moved(new BoxGeometry(w - t * 2, h - t, t), [0, 0, d / 2 - t / 2]),
  ]));
  m.material = side;
  // the lid turns around the back edge; its front flap tucks in
  const lid = new Group();
  lid.position.set(0, h / 2 - t / 2, -d / 2);
  const print = new Mesh(bag.keep(new PlaneGeometry(w, d)), top);
  print.rotation.x = -Math.PI / 2;
  print.position.set(0, t / 2 + 0.0002, d / 2);
  lid.add(print);
  const inner = (paint.cardboard as MeshStandardMaterial).clone();
  inner.color.set("#c9a47c");
  bag.keep(inner);
  new Batch(bag).add(inner, box(w, t, d, 0.0005), [0, 0, d / 2]).add(inner, box(w - 0.005, 0.017, t, 0.0005), [0, -0.0095, d - t], [0.1, 0, 0]).into(lid);
  m.add(lid);
  const { mesh, h: thick } = cartonModel(bag, size);
  const k = Math.min(1, 0.0525 / ((size.outer + 4) * 0.001));
  for (let i = 0; i < b.inside; i++) {
    const c = i ? mesh.clone() : mesh;
    c.scale.setScalar(k);
    c.rotation.set(-Math.PI / 2 + (i === b.inside - 1 ? 0.07 : 0.02), 0, 0);
    c.position.set((i % 2) * 0.001, -h / 2 + t + 0.0265, -d / 2 + 0.012 + i * (thick * k + 0.0012) + (i === b.inside - 1 ? 0.003 : 0));
    m.add(c);
  }
  return { lid, rusty: null };
}
