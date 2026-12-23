"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "./supabase/client";

// Photos live in a private bucket, so each one needs a signed URL.
// Requests made in the same tick are batched into one call and cached for the session.
const TTL = 60 * 60 * 6; // 6 hours
const STORE = "dlmi-img-urls";
const cache = new Map<string, string>();

// Keep signed URLs across reloads in this tab (they last 6 h; reuse them for 5) so the catalogue doesn't re-sign
// ~1,400 photos every time the page is opened.
type Stored = { at: number; urls: [string, string][] };
// the oldest URL's signing time, so a reused entry is never kept past its expiry
let storedAt = Date.now();
let loaded = false;
// read lazily from effects, never during render, so the first render matches the server's (no hydration mismatch)
function loadStored() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = sessionStorage.getItem(STORE);
    const stored = raw ? (JSON.parse(raw) as Stored) : null;
    if (stored && Date.now() - stored.at < 5 * 3600 * 1000) {
      storedAt = stored.at;
      stored.urls.forEach(([p, u]) => cache.set(p, u));
    }
  } catch {
    // storage unavailable or corrupt: just sign again
  }
}
function persist() {
  try {
    if (cache.size === 0) return;
    sessionStorage.setItem(STORE, JSON.stringify({ at: storedAt, urls: [...cache] } satisfies Stored));
  } catch {
    // quota or private mode: the in-memory cache still works
  }
}
const waiting = new Map<string, ((url: string | null) => void)[]>();
let timer: ReturnType<typeof setTimeout> | null = null;

async function flush() {
  timer = null;
  const paths = [...waiting.keys()];
  const callbacks = new Map(waiting);
  waiting.clear();
  const chunks: string[][] = [];
  for (let i = 0; i < paths.length; i += 500) chunks.push(paths.slice(i, i + 500));
  // all chunks at once: ~1,400 photos used to be 14 requests one after another
  await Promise.all(
    chunks.map(async (chunk) => {
      const { data } = await supabaseBrowser().storage.from("part-images").createSignedUrls(chunk, TTL);
      const found = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
      for (const p of chunk) {
        const url = found.get(p) ?? null;
        if (url) cache.set(p, url);
        callbacks.get(p)?.forEach((cb) => cb(url));
      }
    }),
  );
  persist();
}

function request(path: string, cb: (url: string | null) => void) {
  // the practice count's drawings are files of the app itself, not photos in the bucket
  if (path.startsWith("/")) return cb(path);
  loadStored();
  const hit = cache.get(path);
  if (hit) return cb(hit);
  waiting.set(path, [...(waiting.get(path) ?? []), cb]);
  if (!timer) timer = setTimeout(flush, 20);
}

export function useImageUrl(path: string | null) {
  const [url, setUrl] = useState<string | null>(path ? (cache.get(path) ?? null) : null);
  useEffect(() => {
    if (!path) {
      setUrl(null);
      return;
    }
    let alive = true;
    request(path, (u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [path]);
  return url;
}

/** Call after a photo is replaced or removed under the same path, so the next request signs it again. */
export function forgetImageUrl(path: string) {
  loadStored();
  if (!cache.delete(path)) return;
  if (cache.size === 0) sessionStorage.removeItem(STORE);
  else persist();
}

/** Signed URLs for many photos at once, for components that need plain URLs (e.g. the catalogue cards). */
export function signImageUrls(paths: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(paths.filter(Boolean))];
  return Promise.all(
    unique.map((p) => new Promise<[string, string | null]>((done) => request(p, (u) => done([p, u])))),
  ).then((pairs) => new Map(pairs.filter((x): x is [string, string] => !!x[1])));
}
