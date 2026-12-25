// Makes the training pictures small: node scripts/pictures.mjs   (turns every .jpg in public/training into two .webp files)
import { readdirSync, unlinkSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "training");
let [before, after] = [0, 0];
for (const f of readdirSync(dir).filter((x) => x.endsWith(".jpg"))) {
  const from = path.join(dir, f);
  before += statSync(from).size;
  for (const [w, end, quality] of [[1120, "", 74], [480, "-s", 70]]) {
    const to = path.join(dir, f.replace(".jpg", `${end}.webp`));
    after += (await sharp(from).resize({ width: w, withoutEnlargement: true }).webp({ quality, effort: 6 }).toFile(to)).size;
  }
  unlinkSync(from);
}
console.log(`${Math.round(before / 1024)} kB became ${Math.round(after / 1024)} kB`);
