"use client";
import { useCallback, useEffect, useRef, useState } from "react";

// The browser's own speech-to-text (Chrome, Edge, Safari and Android Chrome). Nothing to install and no key needed.
// Firefox has none, so `supported` is false there and the mic button stays hidden.
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => Recognition;

function ctor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const NO_SERVICE = "Speech to text does not work in this browser. Open this page in Chrome or Edge to speak.";
// Opera has the same names in it, but may have no speech service behind them: it then listens and never gives any words
const isOpera = () => /\bOPR\//.test(navigator.userAgent);
// Android Chrome repeats earlier words when it listens past a pause, so there it always stops at the first one
const canKeepListening = () => !/Android/i.test(navigator.userAgent);

/**
 * Tap to talk: `start` listens until the person stops speaking (or, with `keepListening`, until `stop`), shows the words as they come in through `onWords`,
 * then hands the full sentence to `onDone`.
 */
export function useSpeech({ onWords, onDone, keepListening = false }: { onWords: (text: string) => void; onDone: (text: string) => void; keepListening?: boolean }) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const cb = useRef({ onWords, onDone });
  cb.current = { onWords, onDone };

  useEffect(() => setSupported(!!ctor()), []);
  useEffect(() => () => rec.current?.abort(), []);

  const start = useCallback(() => {
    const C = ctor();
    if (!C || rec.current) return;
    const r = new C();
    // Malaysian English, which also copes with the Malay words technicians mix in
    r.lang = "en-MY";
    r.continuous = keepListening && canKeepListening();
    r.interimResults = true;
    let text = "";
    let quiet: ReturnType<typeof setTimeout> | undefined;
    r.onresult = (e) => {
      clearTimeout(quiet);
      text = Array.from(e.results)
        .map((res) => res[0].transcript)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      cb.current.onWords(text);
    };
    r.onerror = (e) =>
      setError(
        e.error === "not-allowed"
          ? "Microphone is blocked. Allow it in the browser's address bar."
          : e.error === "no-speech"
            ? "I did not hear anything. Tap the mic and try again."
            : e.error === "service-not-allowed" || e.error === "network"
              ? NO_SERVICE
              : null,
      );
    r.onend = () => {
      clearTimeout(quiet);
      rec.current = null;
      setListening(false);
      if (text) cb.current.onDone(text);
    };
    setError(null);
    rec.current = r;
    setListening(true);
    try {
      r.start();
      if (isOpera())
        quiet = setTimeout(() => {
          setError(NO_SERVICE);
          r.abort();
        }, 10_000);
    } catch {
      rec.current = null;
      setListening(false);
    }
  }, [keepListening]);

  const stop = useCallback(() => rec.current?.stop(), []);

  return { supported, listening, error, start, stop };
}
