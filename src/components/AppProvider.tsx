"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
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

  const reloadLookups = useCallback(async () => {
    const sb = supabaseBrowser();
    const [m, s, sup] = await Promise.all([
      sb.from("machines").select("*").order("name"),
      sb.from("stations").select("*").order("name"),
      sb.from("suppliers").select("*").order("name"),
    ]);
    setMachines(m.data ?? []);
    setStations(s.data ?? []);
    setSuppliers(sup.data ?? []);
  }, []);

  useEffect(() => {
    reloadLookups();
  }, [reloadLookups]);

  // Stable value and O(1) name lookups: pages map these over ~1,600 parts, and a fresh object on every render
  // made every consumer recompute its rows.
  const value = useMemo<Ctx>(() => {
    const mById = new Map(machines.map((m) => [m.id, m.name]));
    const sById = new Map(stations.map((s) => [s.id, s.name]));
    return {
      profile,
      machines,
      stations,
      suppliers,
      machineName: (id) => (id == null ? "—" : (mById.get(id) ?? "—")),
      stationName: (id) => (id == null ? "—" : (sById.get(id) ?? "—")),
      can: (...roles) => roles.includes(profile.role),
      reloadLookups,
    };
  }, [profile, machines, stations, suppliers, reloadLookups]);
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const v = useContext(AppCtx);
  if (!v) throw new Error("useApp outside AppProvider");
  return v;
}
