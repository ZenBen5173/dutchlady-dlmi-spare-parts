"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScanLine, X } from "lucide-react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";

type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorCtor = { new (o: { formats: string[] }): Detector; getSupportedFormats: () => Promise<string[]> };

/** Reads QR codes from a video: the phone's own reader where there is one (Android), else jsQR (iPhone, laptops). */
async function makeReader(): Promise<(v: HTMLVideoElement) => Promise<string | null>> {
  const BD = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
  if (BD && (await BD.getSupportedFormats().catch(() => [] as string[])).includes("qr_code")) {
    const d = new BD({ formats: ["qr_code"] });
    return async (v) => (await d.detect(v))[0]?.rawValue ?? null;
  }
  const jsQR = (await import("jsqr")).default;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  return async (v) => {
    // 640 px is plenty for a label held in front of the camera, and keeps slow phones quick
    const k = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
    canvas.width = Math.round(v.videoWidth * k);
    canvas.height = Math.round(v.videoHeight * k);
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" })?.data || null;
  };
}

/** One button that opens the camera and reads a label. The code can always be typed instead. */
export function Scanner({ label, placeholder, onScan }: { label: string; placeholder: string; onScan: (text: string) => void }) {
  const [on, setOn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  const cb = useRef(onScan);
  cb.current = onScan;
  const close = useCallback(() => setOn(false), []);

  useEffect(() => {
    if (!on) return;
    let alive = true;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      try {
        if (!navigator.mediaDevices) throw new Error("no camera");
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false });
        const read = await makeReader();
        const v = video.current;
        // closed while the camera was starting
        if (!alive || !v) return stream.getTracks().forEach((t) => t.stop());
        v.srcObject = stream;
        await v.play();
        const look = async () => {
          const text = v.videoWidth ? await read(v).catch(() => null) : null;
          if (!alive) return;
          if (text) {
            navigator.vibrate?.(60);
            setOn(false);
            cb.current(text);
          } else timer = setTimeout(look, 120);
        };
        look();
      } catch (e) {
        if (!alive) return;
        setOn(false);
        setError((e as Error).name === "NotAllowedError" ? "The camera is blocked. Allow it in the browser's address bar, or type the code." : "No camera here. Type the code on the label.");
      }
    })();
    return () => {
      alive = false;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [on]);

  return (
    <div>
      {on ? (
        <div className="relative mx-auto aspect-square max-w-sm overflow-hidden rounded-2xl bg-black">
          <video ref={video} muted playsInline className="size-full object-cover" aria-label="Camera" />
          <div className="absolute inset-[16%]" aria-hidden>
            {["top-0 left-0 border-t-4 border-l-4 rounded-tl-xl", "top-0 right-0 border-t-4 border-r-4 rounded-tr-xl", "bottom-0 left-0 border-b-4 border-l-4 rounded-bl-xl", "right-0 bottom-0 border-r-4 border-b-4 rounded-br-xl"].map((c) => (
              <span key={c} className={cn("absolute size-9 border-white", c)} />
            ))}
            <motion.span className="absolute inset-x-2 h-0.5 rounded-full bg-emerald-400 shadow-[0_0_12px_2px_rgb(52_211_153/0.7)]" initial={{ top: "6%" }} animate={{ top: "94%" }} transition={{ duration: 1.6, repeat: Infinity, repeatType: "mirror", ease: "easeInOut" }} />
          </div>
          <button type="button" onClick={close} aria-label="Close the camera" className="absolute top-3 right-3 grid size-11 place-items-center rounded-full bg-black/60 text-white">
            <X className="size-5" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="btn-primary group h-14 w-full text-base"
          onClick={() => {
            setError(null);
            setOn(true);
          }}
        >
          <ScanLine className="size-5 transition-transform duration-200 group-hover:scale-110" /> {label}
        </button>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!typed.trim()) return;
          onScan(typed);
          setTyped("");
        }}
      >
        <input className="input h-11 min-w-0 flex-1" aria-label="Type the code instead" placeholder={placeholder} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="characters" />
        <button className="btn-secondary h-11" disabled={!typed.trim()}>
          Enter
        </button>
      </form>
    </div>
  );
}
