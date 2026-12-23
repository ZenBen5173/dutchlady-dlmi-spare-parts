"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { callName, greetingFor } from "@/lib/greeting";

export function Greeting() {
  const { profile } = useApp();
  // the reader's clock, not the server's
  const [hour, setHour] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setHour(new Date().getHours());
    tick();
    const t = setInterval(tick, 60_000);
    return () => clearInterval(t);
  }, []);
  return (
    <h1 className="text-center text-3xl font-medium tracking-tight text-balance md:text-5xl">
      {hour === null ? "Hello" : greetingFor(hour)}, {callName(profile)}
    </h1>
  );
}
