import type { Tables } from "./views";

/**
 * Keeps the demo's data in this browser, so a part that was taken is still taken after the page loads again. It starts
 * afresh every day, because the sample records are dated around today, and whenever someone else signs in.
 */

/** Raise this when fill.ts makes different data, so nobody keeps looking at the old rows. */
const VERSION = 2;
const NAME = "dlmi-demo";
const STORE = "tables";
const inBrowser = typeof indexedDB !== "undefined";

const today = () => new Date().toLocaleDateString("en-CA");
const stamp = (user: string) => `${VERSION}|${today()}|${user}`;

function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function store(mode: IDBTransactionMode) {
  const open = indexedDB.open(NAME, 1);
  open.onupgradeneeded = () => open.result.createObjectStore(STORE);
  const db = await done(open);
  const tx = db.transaction(STORE, mode);
  tx.oncomplete = tx.onabort = () => db.close();
  return tx.objectStore(STORE);
}

const others = inBrowser && typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(NAME) : null;
/** Runs when another tab changed the data. */
export const onKeptElsewhere = (run: () => void) => others?.addEventListener("message", run);

export async function kept(user: string): Promise<Tables | null> {
  if (!inBrowser) return null;
  try {
    const saved = (await done((await store("readonly")).get("now"))) as { stamp: string; t: Tables } | undefined;
    return saved?.stamp === stamp(user) ? saved.t : null;
  } catch {
    return null; // private window or storage blocked: the demo still works, it just starts afresh
  }
}

let waiting = false;
/** Saves soon after a change; changes made together are saved once. */
export function keep(user: string, t: Tables) {
  if (!inBrowser || waiting) return;
  waiting = true;
  setTimeout(async () => {
    waiting = false;
    try {
      await done((await store("readwrite")).put({ stamp: stamp(user), t }, "now"));
      others?.postMessage("changed");
    } catch {
      /* storage full or blocked */
    }
  });
}

/** On sign-out, so the next person on this device can't read what was kept. */
export async function forget() {
  if (!inBrowser) return;
  try {
    await done((await store("readwrite")).clear());
  } catch {
    /* nothing was kept */
  }
}
