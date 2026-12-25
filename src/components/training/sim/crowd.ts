import { Box3, Color, Frustum, InstancedMesh, Matrix4, MeshBasicMaterial, Object3D, Sphere, Vector3, type BufferGeometry, type Material } from "three";
import type { Bag } from "./kit";
import { tier } from "./tier";

/** From here on the simple shape is drawn. At this distance the two cannot be told apart. */
const CLOSE = 2.3;
const CLOSE_LIGHT = 1.5;

/**
 * Many copies of one thing. Only the copies in view are drawn: in full detail close by, and as a simple shape further
 * away. A third, unseen set of simple shapes throws the shadows, so a shadow stays when its owner is out of view.
 */
export class Crowd {
  readonly group = new Object3D();
  private near: InstancedMesh;
  private far: InstancedMesh;
  private shade: InstancedMesh;
  private at: Matrix4[];
  private tint: Color[];
  private ball: Sphere;
  private order: number[];
  constructor(bag: Bag, detailed: BufferGeometry, simple: BufferGeometry, mat: Material, readonly count: number) {
    bag.keep(detailed);
    bag.keep(simple);
    simple.computeBoundingSphere();
    this.ball = simple.boundingSphere!;
    this.order = Array.from({ length: count }, (_, i) => i);
    this.at = Array.from({ length: count }, () => new Matrix4());
    this.tint = Array.from({ length: count }, () => new Color(1, 1, 1));
    this.near = new InstancedMesh(detailed, mat, count);
    this.far = new InstancedMesh(simple, mat, count);
    this.shade = new InstancedMesh(simple, bag.keep(new MeshBasicMaterial({ colorWrite: false, depthWrite: false })), count);
    for (const m of [this.near, this.far]) {
      for (let i = 0; i < count; i++) m.setColorAt(i, this.tint[i]);
      m.receiveShadow = true;
    }
    this.shade.castShadow = true;
    for (const m of [this.near, this.far, this.shade]) {
      m.frustumCulled = false;
      m.raycast = () => {};
      this.group.add(m);
    }
  }
  /** without shadows this set is never seen */
  noShade() {
    this.shade.visible = false;
  }
  set(i: number, at: Matrix4, tint?: Color) {
    this.at[i].copy(at);
    if (tint) this.tint[i].copy(tint);
    this.shade.setMatrixAt(i, at);
    this.shade.instanceMatrix.needsUpdate = true;
  }
  /** Nearest first, so that what they hide is not drawn. */
  private sort(eye: Vector3) {
    const far = this.at.map((m) => Math.hypot(m.elements[12] - eye.x, m.elements[14] - eye.z));
    this.order.sort((a, b) => far[a] - far[b]);
  }
  /** Chooses which copies to draw. Without a view, all of them in their simple shape. */
  refresh(eye?: Vector3, view?: Frustum) {
    let [n, f] = [0, 0];
    const ball = new Sphere();
    if (eye && tier.light) this.sort(eye);
    for (const i of this.order) {
      ball.copy(this.ball).applyMatrix4(this.at[i]);
      if (view && !view.intersectsSphere(ball)) continue;
      const close = !!eye && eye.distanceTo(ball.center) < (tier.light ? CLOSE_LIGHT : CLOSE);
      const m = close ? this.near : this.far;
      const k = close ? n++ : f++;
      m.setMatrixAt(k, this.at[i]);
      m.setColorAt(k, this.tint[i]);
    }
    this.near.count = n;
    this.far.count = f;
    for (const m of [this.near, this.far]) m.instanceMatrix.needsUpdate = m.instanceColor!.needsUpdate = true;
  }
}

/** The whole size of one copy, for finding what the pointer is on without going through every triangle. */
export const roomFor = (at: Vector3, w: number, h: number, d: number, out = new Box3()) => {
  out.min.set(at.x - w / 2, at.y, at.z - d / 2);
  out.max.set(at.x + w / 2, at.y + h, at.z + d / 2);
  return out;
};
