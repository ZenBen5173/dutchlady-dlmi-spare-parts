"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Loader2 } from "lucide-react";
import { UserAvatar } from "@/components/ui/user-avatar";
import { removeAvatar, saveAvatar, useAvatarUrl } from "@/lib/avatars";
import { errMsg } from "@/lib/utils";

const SIZE = 320;

/** Upload, crop, replace or remove a person's profile photo. Admins only (the photo bucket only lets admins write). */
export function PhotoField({ username, name }: { username: string; name: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<ImageBitmap | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const uploaded = useAvatarUrl(username);

  async function pick(file: File) {
    setError(null);
    try {
      setPicked(await createImageBitmap(file));
    } catch {
      setError("This picture can't be opened. Use a JPG, PNG or WebP.");
    }
  }

  async function run(job: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await job();
      setPicked(null);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {picked ? (
        <Crop image={picked} busy={busy} onCancel={() => setPicked(null)} onSave={(photo) => run(() => saveAvatar(username, photo))} onError={setError} />
      ) : (
        <div className="flex items-center gap-4">
          <button
            type="button"
            disabled={busy}
            onClick={() => input.current?.click()}
            aria-label="Choose a photo"
            className="group relative rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
          >
            <UserAvatar username={username} name={name} size={80} />
            <span className="absolute inset-0 grid place-items-center rounded-full bg-black/50 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
              {busy ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Camera className="size-5" aria-hidden />}
            </span>
          </button>
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            aria-label="Profile photo"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) pick(file);
            }}
          />
          <button type="button" className="btn-secondary" disabled={busy} onClick={() => input.current?.click()}>
            {busy && <Loader2 className="size-4 animate-spin" />}
            {uploaded ? "Change photo" : "Upload photo"}
          </button>
          {uploaded && (
            <button type="button" className="h-9 rounded-md px-3 text-sm font-medium text-muted-foreground transition hover:bg-accent hover:text-foreground active:scale-[0.97]" disabled={busy} onClick={() => run(() => removeAvatar(username))}>
              Remove
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

/** Drag to move, slide to zoom. The canvas on screen is exactly what gets saved, which also drops the photo's location data. */
function Crop({
  image,
  busy,
  onCancel,
  onSave,
  onError,
}: {
  image: ImageBitmap;
  busy: boolean;
  onCancel: () => void;
  onSave: (photo: Blob) => void;
  onError: (msg: string) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [zoom, setZoom] = useState(1);
  // which part of the photo shows, from 0 (left or top edge) to 1; a little above the middle suits portraits
  const [at, setAt] = useState({ x: 0.5, y: 0.35 });
  const scale = (SIZE / Math.min(image.width, image.height)) * zoom;
  const spareX = image.width * scale - SIZE;
  const spareY = image.height * scale - SIZE;

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.drawImage(image, -spareX * at.x, -spareY * at.y, image.width * scale, image.height * scale);
  }, [image, scale, spareX, spareY, at]);

  const move = useCallback(
    (dx: number, dy: number) => {
      const shift = (from: number, d: number, spare: number) => (spare > 0 ? Math.min(1, Math.max(0, from - d / spare)) : from);
      setAt((a) => ({ x: shift(a.x, dx, spareX), y: shift(a.y, dy, spareY) }));
    },
    [spareX, spareY],
  );

  return (
    <div className="space-y-3">
      <canvas
        ref={canvas}
        width={SIZE}
        height={SIZE}
        tabIndex={0}
        role="img"
        aria-label="Photo preview. Drag or use the arrow keys to move it."
        className="mx-auto block size-48 cursor-grab touch-none rounded-full ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const ratio = SIZE / e.currentTarget.clientWidth;
          move(e.movementX * ratio, e.movementY * ratio);
        }}
        onKeyDown={(e) => {
          const step = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key];
          if (!step) return;
          e.preventDefault();
          move(step[0], step[1]);
        }}
      />
      <label className="flex items-center gap-3 text-sm text-muted-foreground">
        Zoom
        <input type="range" min={1} max={4} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="flex-1 accent-[var(--primary)]" />
      </label>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-secondary" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="btn-primary"
          disabled={busy}
          onClick={() => canvas.current?.toBlob((b) => (b ? onSave(b) : onError("Couldn't prepare the photo. Try another one.")), "image/jpeg", 0.9)}
        >
          {busy && <Loader2 className="size-4 animate-spin" />} Save photo
        </button>
      </div>
    </div>
  );
}
