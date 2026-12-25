// Keeps the app's own files on this device, so later visits open fast. Pages and data are never kept here: they
// always come from the server, so nobody sees old numbers or someone else's page.
const FILES = "dlmi-files-1"; // built files: their name changes whenever they do
const PICTURES = "dlmi-pictures-1";
const MOST = 500;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k.startsWith("dlmi-") && k !== FILES && k !== PICTURES) await caches.delete(k);
      await self.clients.claim();
    })(),
  ),
);

async function add(cache, request, response) {
  await cache.put(request, response);
  const all = await cache.keys();
  // the oldest go first
  for (const k of all.slice(0, Math.max(0, all.length - MOST))) await cache.delete(k);
}

self.addEventListener("fetch", (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || request.headers.has("range")) return;
  if (url.pathname.startsWith("/_next/static/")) {
    e.respondWith(
      (async () => {
        const cache = await caches.open(FILES);
        const had = await cache.match(request);
        if (had) return had;
        const got = await fetch(request);
        if (got.ok) e.waitUntil(add(cache, request, got.clone()));
        return got;
      })(),
    );
  } else if (/^\/(training|avatars|sample-parts)\/|^\/_next\/image/.test(url.pathname) && request.mode !== "navigate" && !request.headers.has("rsc")) {
    // shown from the device at once, and looked up again for next time
    e.respondWith(
      (async () => {
        const cache = await caches.open(PICTURES);
        const had = await cache.match(request);
        const got = fetch(request).then((r) => {
          if (r.ok && (r.headers.get("content-type") ?? "").startsWith("image/")) e.waitUntil(add(cache, request, r.clone()));
          return r;
        });
        if (!had) return got;
        e.waitUntil(got.catch(() => {}));
        return had;
      })(),
    );
  }
});
