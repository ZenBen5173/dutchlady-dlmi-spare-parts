"use client";
import { signImageUrls } from "@/lib/images";
import { supabaseBrowser } from "@/lib/supabase/client";

// Snap to identify: compares a photo with the ~1,400 part photos already in storage and returns the closest parts.
// It runs a small image model (CLIP) inside the browser, loaded from a CDN on first use, so nothing is installed and
// no photo leaves the device. Each catalogue photo is turned into a list of numbers once and kept in this browser
// (IndexedDB); after that, a match takes about a second. It is a demo: it finds parts that look alike, not exact ones.

const LIB = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3";
const MODEL = "Xenova/clip-vit-base-patch32";
const DB = "dlmi-snap";
const STORE = "clip-v1";

export interface SnapPart {
  id: number;
  code: string;
  description: string | null;
  qty_on_hand: number;
  qty_unknown: boolean;
  machine_id: number | null;
  station_id: number | null;
  image_path: string | null;
  score: number;
}

type Extractor = (src: string) => Promise<{ data: Float32Array }>;
let extractor: Promise<Extractor> | null = null;

function loadModel() {
  extractor ??= (async () => {
    // a plain dynamic import of a URL, kept out of the bundler
    const lib = await (new Function("u", "return import(u)") as (u: string) => Promise<{ pipeline: (...a: unknown[]) => Promise<Extractor> }>)(LIB);
    try {
      return await lib.pipeline("image-feature-extraction", MODEL, { dtype: "q8" });
    } catch {
      return await lib.pipeline("image-feature-extraction", MODEL);
    }
  })().catch((e) => {
    extractor = null;
    throw e;
  });
  return extractor;
}

async function embed(src: string) {
  const out = await (await loadModel())(src);
  const v = Float32Array.from(out.data);
  let n = 0;
  for (const x of v) n += x * x;
  n = Math.sqrt(n) || 1;
  for (let i = 0; i < v.length; i++) v[i] /= n;
  return v;
}

// --- a tiny IndexedDB store: photo path -> numbers ---
function db(): Promise<IDBDatabase> {
  return new Promise((ok, fail) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}
async function readAll(): Promise<Map<string, Float32Array>> {
  const d = await db();
  return new Promise((ok, fail) => {
    const out = new Map<string, Float32Array>();
    const c = d.transaction(STORE).objectStore(STORE).openCursor();
    c.onsuccess = () => {
      const cur = c.result;
      if (!cur) return ok(out);
      out.set(String(cur.key), cur.value as Float32Array);
      cur.continue();
    };
    c.onerror = () => fail(c.error);
  });
}
async function save(path: string, v: Float32Array) {
  const d = await db();
  await new Promise<void>((ok, fail) => {
    const t = d.transaction(STORE, "readwrite");
    t.objectStore(STORE).put(v, path);
    t.oncomplete = () => ok();
    t.onerror = () => fail(t.error);
  });
}

let partsCache: SnapPart[] | null = null;
async function partsWithPhotos() {
  if (partsCache) return partsCache;
  const list: SnapPart[] = [];
  for (let from = 0; from < 10000; from += 1000) {
    const { data, error } = await supabaseBrowser()
      .from("parts")
      .select("id, code, description, qty_on_hand, qty_unknown, machine_id, station_id, image_path")
      .eq("active", true)
      .not("image_path", "is", null)
      .order("id")
      .range(from, from + 999);
    if (error) throw error;
    list.push(...((data ?? []) as SnapPart[]));
    if (!data || data.length < 1000) break;
  }
  return (partsCache = list);
}

/**
 * Makes sure every catalogue photo has its numbers in this browser. Only new photos are processed, so after the first
 * run this is instant. `onProgress` gets (done, total) for the ones that still need work.
 */
export async function prepareSnap(onProgress?: (done: number, total: number) => void) {
  const [parts, have] = await Promise.all([partsWithPhotos(), readAll()]);
  const todo = [...new Set(parts.map((p) => p.image_path!).filter((p) => !have.has(p)))];
  if (!todo.length) return have;
  await loadModel();
  const urls = await signImageUrls(todo);
  let done = 0;
  onProgress?.(0, todo.length);
  // two at a time keeps the page responsive
  const queue = [...todo];
  await Promise.all(
    [0, 1].map(async () => {
      for (let p = queue.shift(); p; p = queue.shift()) {
        const url = urls.get(p);
        if (url) {
          try {
            const v = await embed(url);
            have.set(p, v);
            await save(p, v);
          } catch {
            // a broken photo is skipped
          }
        }
        onProgress?.(++done, todo.length);
      }
    }),
  );
  return have;
}

/** Whether the catalogue photos are already prepared in this browser (so the first match will be quick). */
export async function snapReady() {
  try {
    const [parts, have] = await Promise.all([partsWithPhotos(), readAll()]);
    return parts.every((p) => have.has(p.image_path!));
  } catch {
    return false;
  }
}

/** The parts whose photos look most like this one, best first. `score` is 0 to 1. */
export async function identify(photo: Blob, onProgress?: (done: number, total: number) => void, top = 5): Promise<SnapPart[]> {
  const index = await prepareSnap(onProgress);
  const url = URL.createObjectURL(photo);
  try {
    const q = await embed(url);
    const parts = await partsWithPhotos();
    const scored = parts
      .map((p) => {
        const v = index.get(p.image_path!);
        if (!v) return null;
        let s = 0;
        for (let i = 0; i < v.length; i++) s += v[i] * q[i];
        return { ...p, score: s };
      })
      .filter((p): p is SnapPart => !!p)
      .sort((a, b) => b.score - a.score);
    return scored.slice(0, top);
  } finally {
    URL.revokeObjectURL(url);
  }
}
