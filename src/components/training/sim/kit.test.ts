import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { expect, it } from "vitest";
import { box } from "./kit";
import { isWeak } from "./tier";

it("makes the same rounded box as three.js", () => {
  for (const [w, h, d, r] of [[1, 0.5, 0.3, 0.004], [0.02, 2, 0.1, 0.05], [0.3, 0.3, 0.004, 0.001]]) {
    const R = Math.min(r, w / 2.01, h / 2.01, d / 2.01);
    const real = new RoundedBoxGeometry(w, h, d, R <= 0.0015 ? 1 : 2, R);
    const ours = box(w, h, d, r);
    for (const k of ["position", "normal", "uv"]) {
      const [a, b] = [real.getAttribute(k).array, ours.getAttribute(k).array];
      expect(b.length).toBe(a.length);
      expect(Math.max(...Array.from(a, (x, i) => Math.abs(x - b[i]))), `${k} of ${w} ${h} ${d}`).toBeLessThan(1e-5);
    }
  }
});

it("knows a weak graphics chip by its name", () => {
  const weak = ["Google, Vulkan 1.3.0 (SwiftShader Device)", "ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)", "ANGLE (Intel, Intel(R) HD Graphics Direct3D11 vs_5_0)", "ANGLE (Intel, Intel(R) HD Graphics 4000 Direct3D11)", "ANGLE (Intel, Intel(R) HD Graphics 520 Direct3D11)", "Mali-G31", "Adreno (TM) 506", "ANGLE (NVIDIA, NVIDIA GeForce 210 Direct3D11)"];
  const fine = ["ANGLE (Intel, Intel(R) UHD Graphics Direct3D11)", "ANGLE (Intel, Intel(R) UHD Graphics 620)", "ANGLE (Intel, Intel(R) Iris(R) Xe Graphics)", "ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU)", "ANGLE (NVIDIA, NVIDIA GeForce GTX 1050)", "ANGLE (AMD, AMD Radeon(TM) Graphics)", "Apple M1", "Adreno (TM) 740", "Mali-G78"];
  for (const x of weak) expect(isWeak(x), x).toBe(true);
  for (const x of fine) expect(isWeak(x), x).toBe(false);
});
