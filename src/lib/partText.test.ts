import { expect, it } from "vitest";
import { hasWords, wordsOf } from "./partText";

const RING = "351517-1017  O-ring, 17.17x1.78mm FKM-80A C3-7";
const finds = (typed: string, text = RING) => hasWords(text, wordsOf(typed));

it("finds a part with or without the dash", () => {
  for (const q of ["oring", "o-ring", "O ring", "3515171017", "351517-1017", "oring fkm80a"]) expect(finds(q), q).toBe(true);
  expect(finds("o-ring", "Oring 5mm")).toBe(true);
});

it("still leaves out other parts", () => {
  for (const q of ["bearing", "oring gasket", "7o"]) expect(finds(q), q).toBe(false);
});
