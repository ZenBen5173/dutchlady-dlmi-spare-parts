import type { WebGLRenderer } from "three";

// How much detail this computer gets. A slow one is recognised by its graphics chip, or by drawing too slowly, and then
// remembered for a while, so the next room opens in the light version at once.

const KEY = "dlmi.3d.light";
const DAYS = 14;
/** Drawn by the processor, or graphics from before about 2015 and simple phone chips. */
const WEAK = /swiftshader|llvmpipe|softpipe|basic render|software|gma |\bhd graphics(?! [56]\d\d)|\bhd graphics 5[0-3]\d\b|mali-[4t]|mali-g3|adreno \(tm\) [1-5]\d\d|powervr (sgx|rogue ge)|radeon hd [2-7]|radeon\(tm\) r[2-4] |geforce (8|9|2|3|4)\d\d\d?m?\b(?!0)/i;

/** Set by the engine before the room is built: shapes get fewer corners in the light version. */
export const tier = { light: false };

export const isWeak = (chip: string) => WEAK.test(chip);

export function chipOf(renderer: WebGLRenderer) {
  const gl = renderer.getContext();
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? "");
}
export function startsLight(renderer: WebGLRenderer) {
  try {
    const until = Number(localStorage.getItem(KEY));
    if (until === -1) return false;
    if (until > Date.now()) return true;
  } catch {}
  const { deviceMemory: memory } = navigator as { deviceMemory?: number };
  return isWeak(chipOf(renderer)) || (memory ?? 8) <= 2 || (navigator.hardwareConcurrency ?? 8) <= 2;
}
export function rememberLight() {
  try {
    localStorage.setItem(KEY, String(Date.now() + DAYS * 864e5));
  } catch {}
}
