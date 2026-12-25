import { DepthTexture, HalfFloatType, WebGLRenderTarget, type PerspectiveCamera, type Scene, type WebGLRenderer } from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { CornerShade } from "./ao";

/** A moving picture should take no longer than this to draw, in ms: about 45 a second. */
const AIM = 21;
/** The least sharp a moving picture may be: normally, and in the light version. */
const LEAST = [0.58, 0.42];

/**
 * Draws the room in two ways: a lighter picture while something moves, as sharp as this device can keep up with, and a
 * full one as soon as everything stands still. Both are kept ready, so changing between them costs nothing.
 */
export function makePicture(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, light: boolean, slow: () => void) {
  const chain = (samples: number, taps: number) => {
    const target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples, depthTexture: taps ? new DepthTexture(4, 4) : null });
    const composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    if (taps) composer.addPass(new CornerShade(camera, taps));
    composer.addPass(new OutputPass());
    return { composer, target };
  };
  const drop = (c: ReturnType<typeof chain>) => {
    c.composer.passes.forEach((p) => p.dispose());
    c.composer.dispose();
    c.target.dispose();
  };
  const pair = () => (light ? [chain(0, 0), chain(2, 0)] : [chain(2, 9), chain(4, 18)]);
  let [moving, still] = pair();
  let full = Math.min(window.devicePixelRatio, light ? 1 : 1.5);
  let sharp = full;
  let size: [number, number] = [0, 0];

  function resize(w: number, h: number) {
    size = [w, h];
    renderer.setPixelRatio(full);
    renderer.setSize(w, h, false);
    for (const [c, r] of [[still, full], [moving, sharp]] as const) {
      c.composer.setPixelRatio(r);
      c.composer.setSize(w, h);
    }
  }
  const setSharp = (r: number) => {
    sharp = Math.min(full, Math.max(LEAST[+light], r));
    moving.composer.setPixelRatio(sharp);
  };

  /** Draws a few pictures at two sizes and works out how sharp this device can be while moving. */
  function measure() {
    if (!size[0]) return;
    const gl = renderer.getContext();
    const px = new Uint8Array(4);
    const time = (r: number) => {
      moving.composer.setPixelRatio(r);
      let ms = 0;
      for (let i = 0; i < 4; i++) {
        const t = performance.now();
        moving.composer.render(0);
        // reading a pixel waits until the graphics chip has really finished
        renderer.setRenderTarget(null);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        if (i > 1) ms += (performance.now() - t) / 2;
      }
      return ms;
    };
    const [small, large] = [time(0.5), time(1)];
    const each = Math.max(0.01, (large - small) / 0.75);
    const best = Math.sqrt(Math.max(0, AIM - (small - each * 0.25)) / each);
    if (!light && small + (LEAST[0] ** 2 - 0.25) * each > 34) return lighten();
    setSharp(best);
  }
  /** This computer cannot keep up: from now on, the light version. */
  function lighten() {
    light = true;
    [moving, still].forEach(drop);
    [moving, still] = pair();
    full = Math.min(full, 1);
    slow();
    resize(...size);
    measure();
  }

  let late = 0;
  return {
    resize,
    measure,
    /** Told how long the last moving picture took. Too long, too often, and the next ones are drawn a bit smaller. */
    pace(gap: number) {
      late = gap > 36 ? late + 1 : Math.max(0, late - 0.5);
      if (late < 14) return;
      late = 0;
      if (sharp > LEAST[+light]) setSharp(sharp * 0.86);
      else if (!light) lighten();
    },
    draw: (resting: boolean) => (resting ? still : moving).composer.render(0),
    get light() {
      return light;
    },
    get sharpness() {
      return sharp;
    },
    dispose() {
      [moving, still].forEach(drop);
    },
  };
}
