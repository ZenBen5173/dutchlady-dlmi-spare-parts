import { Color, DoubleSide, MeshPhysicalMaterial, MeshStandardMaterial, Vector2, type Material, type MeshStandardMaterialParameters } from "three";
import { Bag, canvas, clouds, grey, pixels, texture } from "./kit";
import { seeded } from "@/lib/training/pick";

/** Every surface in the store room. `metres` surfaces keep the same grain size on any object. */
export function makePaint(bag: Bag) {
  const std = (o: MeshStandardMaterialParameters) => bag.keep(new MeshStandardMaterial(o));
  const metres = <T extends Material>(m: T) => {
    m.userData.metres = true;
    return m;
  };
  const S = 512;
  const soft = clouds(S, 4, 6, 3);
  const fine = clouds(S, 32, 4, 8);
  const mid = clouds(S, 9, 5, 21);
  const per = (n: number): [number, number] => [1 / n, 1 / n];

  // ---- floor: sealed concrete, polished by feet, with scuffs, hairline cracks and old stains
  const F = 1024;
  const f1 = clouds(F, 3, 7, 5);
  const f2 = clouds(F, 40, 4, 6);
  const wear = canvas(F, F, (g) => {
    g.drawImage(pixels(F, (i) => {
      const v = 128 + (f1[i] - 0.5) * 34 + (f2[i] - 0.5) * 34;
      return [v * 0.985, v, v * 0.995];
    }), 0, 0);
    const r = seeded(4);
    for (let i = 0; i < 90; i++) {
      // tyre and shoe marks
      g.strokeStyle = `rgba(28,30,32,${0.04 + r() * 0.1})`;
      g.lineWidth = 1 + r() * 5;
      g.beginPath();
      const [x, y, a] = [r() * F, r() * F, r() * 6.3];
      g.arc(x, y, 40 + r() * 160, a, a + 0.15 + r() * 0.5);
      g.stroke();
    }
    for (let i = 0; i < 260; i++) {
      g.fillStyle = r() < 0.5 ? `rgba(20,20,20,${r() * 0.28})` : `rgba(235,235,230,${r() * 0.25})`;
      g.beginPath();
      g.arc(r() * F, r() * F, 0.5 + r() * 1.8, 0, 7);
      g.fill();
    }
    g.lineWidth = 0.9;
    for (let c = 0; c < 4; c++) {
      let [x, y, a] = [r() * F, r() * F, r() * 6.3];
      g.strokeStyle = "rgba(30,32,34,0.5)";
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 55; k++) {
        a += (r() - 0.5) * 0.9;
        g.lineTo((x += Math.cos(a) * 7), (y += Math.sin(a) * 7));
      }
      g.stroke();
    }
  });
  const floor = metres(std({
    map: texture(bag, wear, { repeat: per(3.2) }),
    roughnessMap: texture(bag, pixels(F, (i) => grey(85 + f1[i] * 70 + (f2[i] - 0.5) * 60)), { data: true, repeat: per(3.2) }),
    bumpMap: texture(bag, pixels(F, (i) => grey(f2[i] * 255)), { data: true, repeat: per(3.2) }),
    bumpScale: 0.35, metalness: 0,
  }));

  // ---- painted steel, bare steel, zinc
  const orange = texture(bag, pixels(S, (i) => grey(fine[i] * 255)), { data: true, repeat: per(0.12) });
  const dull = texture(bag, pixels(S, (i) => grey(150 + (mid[i] - 0.5) * 150)), { data: true, repeat: per(0.6) });
  const coat = (color: string, roughness = 0.62) => metres(std({ color, roughness, metalness: 0.05, bumpMap: orange, bumpScale: 0.07, roughnessMap: dull }));
  const brushed = canvas(S, S, (g) => {
    g.fillStyle = "#b4b4b4";
    g.fillRect(0, 0, S, S);
    const r = seeded(9);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = `rgba(${r() < 0.5 ? "255,255,255" : "60,60,60"},${r() * 0.14})`;
      g.fillRect(r() * S - 100, r() * S, 60 + r() * 320, 1);
    }
  });
  const steel = metres(std({ color: "#c9cccf", metalness: 1, roughness: 0.42, roughnessMap: texture(bag, brushed, { data: true, repeat: per(0.25) }) }));
  const zinc = metres(std({
    metalness: 0.85, roughness: 0.55, color: "#c3c8cb",
    map: texture(bag, pixels(S, (i) => grey(178 + (Math.round(mid[i] * 9) / 9 - 0.5) * 95 + (fine[i] - 0.5) * 24)), { repeat: per(0.4) }),
  }));
  const ground = std({ color: "#dfe2e4", metalness: 1, roughness: 0.16 });
  // used bearing steel: brown rust eating in from the edges, with dull patches
  const rusty = std({
    metalness: 0.75, roughness: 0.55,
    map: texture(bag, pixels(S, (i) => {
      const k = Math.min(1, Math.max(0, (soft[i] * 0.6 + mid[i] * 0.4 - 0.5) * 7));
      const f = (fine[i] - 0.5) * 60;
      return [170 + (112 - 170) * k + f, 170 + (62 - 170) * k + f * 0.7, 168 + (34 - 168) * k + f * 0.4];
    }), { repeat: [2, 1] }),
    roughnessMap: texture(bag, pixels(S, (i) => grey(110 + Math.min(1, Math.max(0, (soft[i] - 0.45) * 6)) * 140)), { data: true, repeat: [2, 1] }),
  });

  // ---- cardboard, wood, plaster, plastics
  const card = (seed: number, tape: boolean) =>
    canvas(S, S, (g) => {
      const n = clouds(S, 6, 5, seed);
      g.drawImage(pixels(S, (i, x) => {
        const v = (n[i] - 0.5) * 26 + (fine[i] - 0.5) * 22 + Math.sin(x * 0.55) * 2.2;
        return [186 + v, 146 + v, 101 + v * 0.9];
      }), 0, 0);
      if (!tape) return;
      g.fillStyle = "rgba(70,45,22,0.55)";
      g.fillRect(0, S / 2 - 1, S, 2.5);
      g.fillStyle = "rgba(206,170,112,0.62)";
      g.fillRect(0, S / 2 - 38, S, 76);
      g.fillStyle = "rgba(255,255,255,0.16)";
      g.fillRect(0, S / 2 - 38, S, 5);
    });
  const cardboard = std({ map: texture(bag, card(31, false)), roughness: 0.93, bumpMap: orange, bumpScale: 0.3 });
  const taped = std({ map: texture(bag, card(32, true)), roughness: 0.86 });
  const wood = metres(std({
    roughness: 0.55,
    map: texture(bag, pixels(S, (i, x, y) => {
      const strip = Math.floor(y / 64);
      const tone = ((strip * 37) % 11) - 5;
      const grain = (fine[((y * 3 + strip * 71) % S) * S + (((x >> 4) + strip * 90) % S)] - 0.5) * 34 + (soft[((y * 2) % S) * S + (x >> 1)] - 0.5) * 30;
      const gap = y % 64 < 1 ? -45 : 0;
      return [190 + tone * 3 + grain + gap, 148 + tone * 3 + grain + gap, 98 + tone * 2 + grain * 0.8 + gap];
    }), { repeat: per(0.4) }),
  }));
  const wall = metres(std({ color: "#e9ebe9", roughness: 0.78, bumpMap: orange, bumpScale: 0.22, map: texture(bag, pixels(S, (i) => grey(236 + (soft[i] - 0.5) * 26)), { repeat: per(2.4) }) }));
  const plastic = (color: string, roughness = 0.42) => std({ color, roughness, metalness: 0 });
  const rubber = metres(std({ color: "#17181a", roughness: 0.82, bumpMap: orange, bumpScale: 0.6 }));

  // hi-vis cloth, seen from both sides
  const cloth = (color: string) => std({
    color, roughness: 0.95, side: DoubleSide,
    bumpMap: texture(bag, pixels(128, (_, x, y) => grey(((x >> 1) + (y >> 1)) % 2 ? 210 : 90)), { data: true, repeat: [40, 40] }), bumpScale: 0.6,
  });

  const lamp = std({ color: "#ffffff", emissive: new Color("#f3f8ff"), emissiveIntensity: 5 });
  lamp.userData.glow = true;
  const glass = bag.keep(new MeshPhysicalMaterial({ color: "#dfeaf0", roughness: 0.05, transmission: 0, transparent: true, opacity: 0.22, metalness: 0, envMapIntensity: 1.6 }));
  const wrap = bag.keep(new MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.18, transparent: true, opacity: 0.2, clearcoat: 1, bumpMap: texture(bag, pixels(S, (i) => grey(mid[i] * 255)), { data: true, repeat: [2, 2] }), bumpScale: 3 }));

  // a post with its row of slots, one slot every 5 cm
  const slot = canvas(64, 80, (g) => {
    g.fillStyle = "#fff";
    g.fillRect(0, 0, 64, 80);
    g.fillStyle = "#0b0d10";
    g.beginPath();
    g.roundRect(24, 20, 16, 38, 8);
    g.fill();
    g.fillStyle = "rgba(255,255,255,0.5)";
    g.fillRect(26, 58, 12, 1.5);
  });
  const post = std({ color: "#2b5f9e", roughness: 0.5, metalness: 0.1, map: texture(bag, slot, { repeat: [1, 1] }) });

  return {
    floor, wall, steel, zinc, ground, rusty, cardboard, taped, wood, rubber, lamp, glass, wrap, post,
    rack: coat("#d5d8da"), dark: coat("#33383e"), blue: coat("#24548f"), yellow: coat("#e9b50f", 0.55), red: coat("#b3161b", 0.4), white: coat("#eef0ef"), skirting: coat("#8b969e"),
    black: plastic("#16181b", 0.5), pale: plastic("#e8eaea", 0.4), binRed: plastic("#c4161d", 0.38), binBlue: plastic("#ffffff", 0.4), green: plastic("#1f8a4c", 0.45),
    lime: cloth("#c8f01e"), reflect: std({ color: "#dfe4e8", roughness: 0.3, metalness: 0.55, side: DoubleSide }), leather: std({ color: "#26282b", roughness: 0.72, normalScale: new Vector2(1, 1), bumpMap: orange, bumpScale: 0.8 }), nitrile: plastic("#2f66c4", 0.55),
    concrete: metres(std({ color: "#a9adab", roughness: 0.9, map: texture(bag, pixels(S, (i) => grey(200 + (soft[i] - 0.5) * 60 + (fine[i] - 0.5) * 40)), { repeat: per(1.5) }) })),
  };
}
export type Paint = ReturnType<typeof makePaint>;
