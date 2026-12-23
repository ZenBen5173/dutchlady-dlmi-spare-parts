// Local preview: changes show in the open tab by themselves, and every page is prepared in advance so it opens fast.
// Run with: npm run preview   (http://localhost:3001)
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = process.env.PORT ?? "3001";
const app = path.join(root, "src", "app");

/** Every page address, without the (group) folders and with 1 for an [id]. */
function pages(dir = app, url = "") {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory()) {
      const part = e.name.startsWith("(") ? "" : `/${e.name.startsWith("[") ? "1" : e.name}`;
      return pages(path.join(dir, e.name), url + part);
    }
    return e.name === "page.tsx" ? [url || "/"] : [];
  });
}

const server = spawn(
  process.execPath,
  [
    // other localhost apps can leave large cookies behind, which would give an HTTP 431 error
    "--max-http-header-size=131072",
    path.join(root, "node_modules", "next", "dist", "bin", "next"),
    "dev", "--turbopack", "-p", port,
  ],
  {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, DLMI_PREVIEW: "1", NODE_OPTIONS: "--max-http-header-size=131072" },
  },
);
server.on("exit", (code) => process.exit(code ?? 0));
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => server.kill(s));

const base = `http://localhost:${port}`;
for (let i = 0; i < 60; i++) {
  if (await fetch(`${base}/login`).then((r) => r.ok, () => false)) break;
  await new Promise((r) => setTimeout(r, 500));
}
const started = Date.now();
const failed = [];
for (const p of pages()) {
  const url = p.startsWith("/try/") || p === "/login" ? p : `/try/warm${p}`;
  const res = await fetch(base + url, { redirect: "manual" }).catch(() => null);
  if (!res || res.status >= 400) failed.push(`${p} (${res?.status ?? "no answer"})`);
}
console.log(`\nAll pages ready in ${Math.round((Date.now() - started) / 1000)} s.${failed.length ? ` Not ready: ${failed.join(", ")}` : ""}\n`);
