// Upload extracted part photos to the private "part-images" bucket and link them to parts.
//
//   DLMI_ADMIN_PASSWORD=... node scripts/import/upload_photos.mjs data/out
//
// Needs data/out/images.json (from clean_dlmi.py) and data/out/photos/*.jpg (from extract_photos.py).
import { readFileSync } from "node:fs";
import { join } from "node:path";

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
);
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const dir = process.argv[2] ?? "data/out";
const user = process.env.DLMI_ADMIN_USER ?? "admin";
const password = process.env.DLMI_ADMIN_PASSWORD;
if (!password) throw new Error("Set DLMI_ADMIN_PASSWORD");

const tokRes = await fetch(`${url}/auth/v1/token?grant_type=password`, {
  method: "POST",
  headers: { "Content-Type": "application/json", apikey: key },
  body: JSON.stringify({ email: `${user}@dlmi.local`, password }),
});
const { access_token } = await tokRes.json();
const auth = { apikey: key, Authorization: `Bearer ${access_token}` };

const images = JSON.parse(readFileSync(join(dir, "images.json"), "utf8"));
const files = [...new Set(Object.values(images))];
let done = 0, failed = 0;
async function upload(path) {
  const body = readFileSync(join(dir, "photos", path.replace(/^rows\//, "")));
  const res = await fetch(`${url}/storage/v1/object/part-images/${path}`, {
    method: "POST",
    headers: { ...auth, "Content-Type": "image/jpeg", "x-upsert": "true", "cache-control": "max-age=31536000" },
    body,
  });
  if (!res.ok) { failed++; if (failed < 5) console.error(path, res.status, await res.text()); }
  done++;
  if (done % 200 === 0) console.log(`${done}/${files.length}`);
}
const queue = [...files];
await Promise.all(Array.from({ length: 8 }, async () => { while (queue.length) await upload(queue.shift()); }));
console.log(`uploaded ${done - failed}, failed ${failed}`);

const link = await fetch(`${url}/rest/v1/rpc/admin_set_images`, {
  method: "POST",
  headers: { ...auth, "Content-Type": "application/json" },
  body: JSON.stringify({ p_images: images }),
});
console.log("parts linked:", await link.text());
