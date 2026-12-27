import { expect, it } from "vitest";
import { nextPage } from "./nextPage";

it("goes back to a page of this app after signing in", () => {
  expect(nextPage("/take?box=BX-0012")).toBe("/take?box=BX-0012");
  expect(nextPage("/take?shelf=A1-3")).toBe("/take?shelf=A1-3");
});

it("goes home for anything else", () => {
  for (const x of [null, "", "parts", "https://evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com", "/.//evil.com", "/login?next=/"]) expect(nextPage(x)).toBe("/");
});
