"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "./supabase/client";

// Photos live in a private bucket, so each one needs a signed URL.
// Requests made in the same tick are batched into one call and cached for the session.
const TTL = 60 * 60 * 6; // 6 hours
const cache = new Map<string, string>();
const waiting = new Map<string, ((url: string | null) => void)[]>();
let timer: ReturnType<typeof setTimeout> | null = null;

async function flush() {
  timer = null;
  const paths = [...waiting.keys()];
  const callbacks = new Map(waiting);
  waiting.clear();
  for (let i = 0; i < paths.length; i += 100) {
    const chunk = paths.slice(i, i + 100);
    const { data } = await supabaseBrowser().storage.from("part-images").createSignedUrls(chunk, TTL);
    const found = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
    for (const p of chunk) {
      const url = found.get(p) ?? null;
      if (url) cache.set(p, url);
      callbacks.get(p)?.forEach((cb) => cb(url));
    }
  }
}

function request(path: string, cb: (url: string | null) => void) {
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

/** Signed URLs for many photos at once, for components that need plain URLs (e.g. the catalogue cards). */
export function signImageUrls(paths: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(paths.filter(Boolean))];
  return Promise.all(
    unique.map((p) => new Promise<[string, string | null]>((done) => request(p, (u) => done([p, u])))),
  ).then((pairs) => new Map(pairs.filter((x): x is [string, string] => !!x[1])));
}
