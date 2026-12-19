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

/**
 * Tap to talk: `start` listens until the person stops speaking, shows the words as they come in through `onWords`,
 * then hands the full sentence to `onDone`.
 */
export function useSpeech({ onWords, onDone }: { onWords: (text: string) => void; onDone: (text: string) => void }) {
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
    r.continuous = false;
    r.interimResults = true;
    let text = "";
    r.onresult = (e) => {
      text = Array.from(e.results)
        .map((res) => res[0].transcript)
        .join(" ")
        .trim();
      cb.current.onWords(text);
    };
    r.onerror = (e) =>
      setError(
        e.error === "not-allowed" || e.error === "service-not-allowed"
          ? "Microphone is blocked. Allow it in the browser's address bar."
          : e.error === "no-speech"
            ? "I did not hear anything. Tap the mic and try again."
            : null,
      );
    r.onend = () => {
      rec.current = null;
      setListening(false);
      if (text) cb.current.onDone(text);
    };
    setError(null);
    rec.current = r;
    setListening(true);
    try {
      r.start();
    } catch {
      rec.current = null;
      setListening(false);
    }
  }, []);

  const stop = useCallback(() => rec.current?.stop(), []);

  return { supported, listening, error, start, stop };
}
