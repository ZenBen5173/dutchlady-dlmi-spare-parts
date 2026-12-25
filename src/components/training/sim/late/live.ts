import type { MeshStandardMaterial } from "three";
import type { Bag, Ink } from "../kit";
import { sign } from "../models";

export const SANS = "Arial, Helvetica, sans-serif";
export type Draw = (g: Ink, W: number, H: number) => void;

/** A sign whose picture can be drawn again: a screen, a display. */
export function live(bag: Bag, w: number, h: number, draw: Draw, px: number, o: { roughness?: number; glow?: number } = {}) {
  const mesh = sign(bag, w, h, draw, px, o);
  const map = (mesh.material as MeshStandardMaterial).map!;
  const c = map.image as HTMLCanvasElement;
  return {
    mesh,
    draw(d: Draw) {
      const g = c.getContext("2d")!;
      g.save();
      d(g, c.width, c.height);
      g.restore();
      map.needsUpdate = true;
    },
  };
}
/** One line of text; returns where it ends. */
export function text(g: Ink, t: string, x: number, y: number, size: number, o: { bold?: number; color?: string; align?: CanvasTextAlign; font?: string; max?: number } = {}) {
  g.fillStyle = o.color ?? "#14181c";
  g.font = `${o.bold ?? 600} ${size}px ${o.font ?? SANS}`;
  g.textAlign = o.align ?? "left";
  g.textBaseline = "alphabetic";
  g.fillText(t, x, y, o.max);
  return x + g.measureText(t).width;
}
