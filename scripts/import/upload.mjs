// Upload the cleaned payload to Supabase by signing in as an admin and calling public.admin_import.
//
//   DLMI_ADMIN_USER=admin DLMI_ADMIN_PASSWORD=... node scripts/import/upload.mjs data/out/payload.json [--replace]
//
// Reads NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY from .env.local.
// No secret key needed: the database itself checks that the caller is an admin.
import { readFileSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
);
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const [payloadPath] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const replace = process.argv.includes("--replace");
const user = process.env.DLMI_ADMIN_USER ?? "admin";
const password = process.env.DLMI_ADMIN_PASSWORD;
if (!payloadPath || !password) {
  console.error("Usage: DLMI_ADMIN_PASSWORD=... node scripts/import/upload.mjs data/out/payload.json [--replace]");
  process.exit(1);
}

async function post(path, body, headers = {}) {
  const res = await fetch(url + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: key, ...headers },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}

const tok = await post("/auth/v1/token?grant_type=password", { email: `${user}@dlmi.local`, password });
const payload = JSON.parse(readFileSync(payloadPath, "utf8"));
const result = await post(
  "/rest/v1/rpc/admin_import",
  { payload, p_replace: replace },
  { Authorization: `Bearer ${tok.access_token}` },
);
console.log("Imported:", result);
