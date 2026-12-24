"use client";
import { useEffect, useRef, useState } from "react";
import { Camera, Loader2, MapPin, Search } from "lucide-react";
import { motion } from "motion/react";
import { useTakeEnv } from "./TakeEnv";
import { PartImage } from "@/components/ui";
import type { TakePart } from "@/lib/boxes";
import { tween } from "@/lib/motion";
import { cn, errMsg } from "@/lib/utils";

type Results = { title: string; parts: TakePart[] };

/** Which part? A photo of the broken one, or a few words. `shelf` lists what lies on a shelf whose label was scanned. */
export function FindStep({ shelf, onPick }: { shelf: string | null; onPick: (p: TakePart) => void }) {
  const { store, practice } = useTakeEnv();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Results | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  // only the newest question may answer
  const ask = useRef(0);

  useEffect(() => {
    if (!shelf) return;
    const n = ++ask.current;
    store.onShelf(shelf).then(
      (parts) => n === ask.current && setFound({ title: `On shelf ${shelf}`, parts }),
      (e) => n === ask.current && setError(errMsg(e)),
    );
  }, [shelf, store]);

  useEffect(() => {
    const words = q.trim();
    if (words.length < 2) return;
    const n = ++ask.current;
    const t = setTimeout(() => {
      store.search(words).then(
        (parts) => {
          if (n !== ask.current) return;
          setError(null);
          setPhoto(null);
          setFound({ title: "Matches", parts });
        },
        (e) => n === ask.current && setError(errMsg(e)),
      );
    }, 250);
    return () => clearTimeout(t);
  }, [q, store]);

  useEffect(() => () => void (photo && URL.revokeObjectURL(photo)), [photo]);

  async function snap(f: File) {
    const n = ++ask.current;
    setQ("");
    setFound(null);
    setError(null);
    setPhoto(URL.createObjectURL(f));
    setBusy("Looking for this part");
    try {
      const parts = await store.identify(f, (done, total) => n === ask.current && setBusy(`Getting ready on this device, first time only: ${done} of ${total}`));
      if (n === ask.current) setFound({ title: practice ? "Practice answer: which one is it?" : "Which one is it? Best match first", parts });
    } catch (e) {
      if (n === ask.current) setError(`The photo could not be matched (${errMsg(e)}). Search instead.`);
    } finally {
      if (n === ask.current) setBusy(null);
    }
  }

  return (
    <div>
      <input
        ref={file}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        aria-label="Photo of the part"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) snap(f);
        }}
      />
      <div className="grid gap-3 sm:grid-cols-[1fr_1.4fr] sm:items-center">
        <button type="button" onClick={() => file.current?.click()} disabled={!!busy} className="btn-primary group h-14 text-base">
          <Camera className="size-5 transition-transform duration-200 group-hover:-rotate-6 group-hover:scale-110" /> Take a photo of it
        </button>
        <label className="relative block">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input className="input h-14 pl-11 text-base" aria-label="Search for the part" placeholder="or search name, code or shelf" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
        </label>
      </div>

      {(photo || busy) && (
        <div className="mt-4 flex items-center gap-3" role="status">
          {photo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="Your photo" className="size-16 rounded-xl object-cover ring-1 ring-border" />
          )}
          {busy ? (
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 shrink-0 animate-spin" /> {busy}
            </span>
          ) : (
            <span className="text-sm text-muted-foreground">Your photo</span>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {error}
        </p>
      )}

      {found && (
        <section className="mt-5">
          <h2 className="mb-2 text-sm font-medium text-muted-foreground">{found.parts.length ? found.title : shelf && !q ? `Nothing is recorded on shelf ${shelf}` : "No part found. Try fewer words or the code."}</h2>
          <ul className="space-y-2">
            {found.parts.map((p, i) => {
              const none = p.qty_unknown || p.qty_on_hand <= 0;
              return (
                <motion.li key={p.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...tween("base"), delay: Math.min(i, 6) * 0.04 }}>
                  <button
                    type="button"
                    disabled={none}
                    onClick={() => onPick(p)}
                    className="card flex w-full items-center gap-3 p-3 text-left transition-[border-color,transform] enabled:hover:border-primary enabled:active:scale-[0.99] disabled:opacity-60"
                  >
                    <PartImage path={p.image_path} className="size-14" />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-sm font-semibold">{p.description ?? p.code}</span>
                      <span className="block truncate text-xs text-muted-foreground">{p.code}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="flex items-center justify-end gap-1 text-sm font-semibold">
                        <MapPin className="size-3.5 text-muted-foreground" aria-hidden />
                        {p.bin ?? "No shelf"}
                      </span>
                      <span className={cn("text-xs", none ? "font-medium text-red-700" : "text-muted-foreground")}>
                        {p.qty_unknown ? "Needs a count" : none ? "None left" : `${p.qty_on_hand} ${p.unit}`}
                      </span>
                    </span>
                  </button>
                </motion.li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
