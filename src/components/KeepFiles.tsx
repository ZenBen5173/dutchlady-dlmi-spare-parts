"use client";
import { useEffect } from "react";

/** Starts the helper that keeps the app's files on the device (public/sw.js). Not while developing: files change there. */
export function KeepFiles() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
