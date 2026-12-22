"use client";
import { useMemo } from "react";
import { useApp } from "@/components/AppProvider";
import { CountEnvProvider } from "@/components/count/CountEnv";
import { CountGate } from "@/components/count/CountGate";
import { liveCountStore } from "@/lib/countStore";

export default function CountLayout({ children }: { children: React.ReactNode }) {
  const { profile, machines, machineName } = useApp();
  const env = useMemo(
    () => ({ base: "/count", me: profile.full_name, machines, machineName, store: liveCountStore }),
    [profile.full_name, machines, machineName],
  );
  return (
    <CountGate>
      <CountEnvProvider value={env}>{children}</CountEnvProvider>
    </CountGate>
  );
}
