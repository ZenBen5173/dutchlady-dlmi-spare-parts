"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Machine, Profile, Role, Station, Supplier } from "@/lib/types";

interface Ctx {
  profile: Profile;
  machines: Machine[];
  stations: Station[];
  suppliers: Supplier[];
  machineName: (id: number | null) => string;
  stationName: (id: number | null) => string;
  can: (...roles: Role[]) => boolean;
  reloadLookups: () => Promise<void>;
}

const AppCtx = createContext<Ctx | null>(null);

export function AppProvider({ profile, children }: { profile: Profile; children: React.ReactNode }) {
  const [machines, setMachines] = useState<Machine[]>([]);
  const [stations, setStations] = useState<Station[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);

  async function reloadLookups() {
    const sb = supabaseBrowser();
    const [m, s, sup] = await Promise.all([
      sb.from("machines").select("*").order("name"),
      sb.from("stations").select("*").order("name"),
      sb.from("suppliers").select("*").order("name"),
    ]);
    setMachines(m.data ?? []);
    setStations(s.data ?? []);
    setSuppliers(sup.data ?? []);
  }

  useEffect(() => {
    reloadLookups();
  }, []);

  const value: Ctx = {
    profile,
    machines,
    stations,
    suppliers,
    machineName: (id) => machines.find((m) => m.id === id)?.name ?? "—",
    stationName: (id) => stations.find((s) => s.id === id)?.name ?? "—",
    can: (...roles) => roles.includes(profile.role),
    reloadLookups,
  };
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const v = useContext(AppCtx);
  if (!v) throw new Error("useApp outside AppProvider");
  return v;
}
