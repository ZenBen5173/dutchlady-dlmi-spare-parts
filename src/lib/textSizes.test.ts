import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

/** The app's text sizes, explained in globals.css. Anything else makes one page look different from the next. */
const ALLOWED = new Set(["xs", "sm", "base", "lg", "2xl", "4xl"]);
/** The phone size of a page title, and the big faded step number behind the Procedures tower. */
const EXCEPTIONS = [/@apply text-xl font-semibold tracking-tight md:text-2xl/, /text-7xl leading-none .*md:text-8xl/];

it("uses only the app's own text sizes", () => {
  const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.(tsx|css)$/.test(f));
  const wrong = files.flatMap((f) =>
    readFileSync(join("src", f), "utf8")
      .split("\n")
      .flatMap((line, i) => {
        if (EXCEPTIONS.some((e) => e.test(line))) return [];
        const sizes = [...line.matchAll(/(?<![\w-])text-(xs|sm|base|lg|\d?xl|\[[\d.]+(?:px|r?em)\])(?![\w-])/g)].map((m) => m[1]);
        return sizes.filter((s) => !ALLOWED.has(s)).map((s) => `${f}:${i + 1} text-${s}`);
      }),
  );
  expect(wrong).toEqual([]);
});
