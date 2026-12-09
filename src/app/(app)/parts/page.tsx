"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Minus, Plus, Search, X } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { MovementModal } from "@/components/MovementModal";
import { PageHeader, StatusChip, Toast } from "@/components/ui";
import { DataTable } from "@/components/gustflow-table/DataTable";
import type { CatalogueDef, ColumnDef } from "@/components/gustflow-table/types";
import { signImageUrls } from "@/lib/images";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Part, StockStatus } from "@/lib/types";
import { STATUS_STYLE } from "@/lib/utils";

// The whole active list is ~1,600 parts, so it is loaded at once and the table pages, sorts and filters it in the browser.
const MAX = 5000;
const CHUNK = 1000;
type Row = Record<string, unknown> & { id: string; part: Part };

export default function PartsPage() {
  const router = useRouter();
  const { machines, stations, machineName, stationName } = useApp();
  const [q, setQ] = useState("");
  const [machineId, setMachineId] = useState<number | "">("");
  const [stationId, setStationId] = useState<number | "">("");
  const [status, setStatus] = useState<StockStatus | "">("");
  // read ?bin= (shelf QR labels) the same way on the server and in the browser, so hydration matches
  const [bin, setBin] = useState(useSearchParams().get("bin") ?? "");
  const [parts, setParts] = useState<Part[]>([]);
  const [photos, setPhotos] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<{ parts: Part[]; type: "take" | "return" } | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const reqId = useRef(0);

  const load = useCallback(async () => {
    const id = ++reqId.current;
    setLoading(true);
    const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const page = (from: number) => {
      let query = supabaseBrowser()
        .from("parts")
        .select("*")
        .eq("active", true)
        .order("qty_on_hand", { ascending: true })
        .order("id")
        .range(from, from + CHUNK - 1);
      for (const t of terms) query = query.ilike("search_text", `%${t.replace(/[%_]/g, "")}%`);
      if (machineId !== "") query = query.eq("machine_id", machineId);
      if (stationId !== "") query = query.eq("station_id", stationId);
      if (status) query = query.eq("stock_status", status);
      if (bin.trim()) query = query.ilike("bin", `${bin.trim().replace(/[%_]/g, "")}%`);
      return query;
    };
    // the API returns at most 1,000 rows per request: ask for the first two chunks together (the full list is
    // ~1,600), then keep going only if both came back full
    const list: Part[] = [];
    for (let from = 0; from < MAX; from += CHUNK * 2) {
      const res = await Promise.all([page(from), page(from + CHUNK)]);
      if (id !== reqId.current) return;
      res.forEach(({ data }) => list.push(...((data ?? []) as Part[])));
      if (res.some(({ data }) => !data || data.length < CHUNK)) break;
    }
    setParts(list);
    setLoading(false);
    // photos are in a private bucket: sign them in one batch so the cards get plain URLs
    const urls = await signImageUrls(list.map((p) => p.image_path ?? ""));
    if (id === reqId.current) setPhotos(urls);
  }, [q, machineId, stationId, status, bin]);

  // first load straight away; later filter changes wait for typing to pause
  const first = useRef(true);
  useEffect(() => {
    const t = setTimeout(load, first.current ? 0 : 250);
    first.current = false;
    return () => clearTimeout(t);
  }, [load]);

  // live stock: patch rows when any part changes
  useEffect(() => {
    const sb = supabaseBrowser();
    const ch = sb
      .channel("parts-live")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "parts" }, (payload) => {
        const np = payload.new as Part;
        setParts((prev) => prev.map((p) => (p.id === np.id ? { ...p, ...np } : p)));
      })
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, []);

  const stationOptions = useMemo(() => stations.filter((s) => machineId === "" || s.machine_id === machineId), [stations, machineId]);

  const rows: Row[] = useMemo(
    () =>
      parts.map((p) => ({
        id: String(p.id),
        part: p,
        description: p.description ?? "(no description)",
        code: p.code,
        bin: p.bin ?? "",
        machine: machineName(p.machine_id),
        station: p.station_id ? stationName(p.station_id) : "",
        status: p.stock_status,
        qty: p.qty_unknown ? null : p.qty_on_hand,
        unit: p.unit,
        photo: p.image_path ? photos.get(p.image_path) : undefined,
      })),
    [parts, photos, machineName, stationName],
  );
  const byId = useMemo(() => new Map(parts.map((p) => [String(p.id), p])), [parts]);

  const columns: ColumnDef[] = useMemo(
    () => [
      { key: "description", label: "Part", type: "title", sortable: true, filterable: true, width: 300, grow: true },
      { key: "code", label: "Code", type: "text", sortable: true, filterable: true, width: 150, icon: "barcode" },
      {
        key: "status",
        label: "Stock",
        type: "select",
        sortable: true,
        filterable: true,
        width: 150,
        icon: "gauge",
        options: (Object.keys(STATUS_STYLE) as StockStatus[]).map((s) => ({ value: s, label: STATUS_STYLE[s].label })),
        renderCell: (_v, row) => <StatusChip status={(row as Row).part.stock_status} qty={(row as Row).part.qty_on_hand} />,
      },
      { key: "qty", label: "Qty", type: "number", sortable: true, filterable: true, width: 90, aggregate: "sum", icon: "package" },
      { key: "bin", label: "Bin", type: "text", sortable: true, filterable: true, width: 90, icon: "archive" },
      { key: "machine", label: "Machine", type: "text", sortable: true, filterable: true, width: 160, icon: "factory" },
      { key: "station", label: "Station", type: "text", sortable: true, filterable: true, width: 150, icon: "map-pin" },
      {
        key: "actions",
        label: "",
        type: "actions",
        width: 60,
        actions: [
          {
            label: "Take",
            icon: Minus,
            onClick: (r) => setModal({ parts: [(r as Row).part], type: "take" }),
            show: (r) => !(r as Row).part.qty_unknown && (r as Row).part.qty_on_hand > 0,
          },
          { label: "Return", icon: Plus, onClick: (r) => setModal({ parts: [(r as Row).part], type: "return" }) },
        ],
      },
    ],
    [],
  );

  const catalogue: CatalogueDef = useMemo(
    () => ({
      image: (row) => row.photo as string | undefined,
      subtitle: (row) => (
        <span className="font-mono">
          {row.code as string}
          {row.bin ? ` · Bin ${row.bin}` : ""}
        </span>
      ),
      fields: ["machine", "station"],
      chips: (row) => {
        const p = (row as Row).part;
        const tone = p.stock_status === "ok" ? "ok" : p.stock_status === "risk" ? "warn" : p.stock_status === "out" ? "bad" : "neutral";
        const label = p.qty_unknown ? "Qty unknown" : p.qty_on_hand === 0 ? "Out of stock" : `${p.qty_on_hand} ${p.unit} in stock`;
        return [{ label, tone }, ...(p.is_critical ? [{ label: "Critical", tone: "warn" as const, title: "A breakdown part, keep it stocked" }] : [])];
      },
      ribbon: (row) => ((row as Row).part.stock_status === "risk" ? { text: "Last one", color: "#ab6400" } : undefined),
      action: {
        label: "Take",
        doneLabel: "Opening",
        icon: <Minus className="size-3.5" />,
        onClick: (row) => setModal({ parts: [(row as Row).part], type: "take" }),
      },
    }),
    [],
  );

  const clearFilters = () => {
    setQ("");
    setMachineId("");
    setStationId("");
    setStatus("");
    setBin("");
  };
  const hasFilters = q || machineId !== "" || stationId !== "" || status || bin;
  const pick = (ids: string[]) => ids.map((id) => byId.get(id)).filter((p): p is Part => !!p);

  return (
    <div>
      <PageHeader
        title="Parts"
        subtitle={loading && parts.length === 0 ? "Loading…" : `${parts.length.toLocaleString()} parts · tick cards to take several at once`}
      />

      <div className="card mb-4 p-3">
        <div className="relative mb-2">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            className="input pl-9"
            placeholder="Search any code, maker number or words (e.g. bearing 6204, OMRON, A1-3)"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoFocus
          />
        </div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
          <select
            className="input"
            value={machineId}
            onChange={(e) => {
              setMachineId(e.target.value ? Number(e.target.value) : "");
              setStationId("");
            }}
          >
            <option value="">All machines</option>
            {machines.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          <select className="input" value={stationId} onChange={(e) => setStationId(e.target.value ? Number(e.target.value) : "")}>
            <option value="">All stations</option>
            {stationOptions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value as StockStatus | "")}>
            <option value="">Any stock level</option>
            <option value="out">Out of stock (0)</option>
            <option value="risk">High risk (1)</option>
            <option value="ok">In stock</option>
            <option value="unknown">Qty unknown (count needed)</option>
          </select>
          <input className="input" placeholder="Bin (e.g. A1)" value={bin} onChange={(e) => setBin(e.target.value)} aria-label="Bin" />
          {hasFilters ? (
            <button className="btn-secondary" onClick={clearFilters}>
              <X className="size-4" /> Clear
            </button>
          ) : (
            <div />
          )}
        </div>
      </div>

      <DataTable
        columns={columns}
        data={rows}
        viewId="dlmi-parts"
        titleKey="description"
        catalogue={catalogue}
        onRowClick={(row) => router.push(`/parts/${(row as Row).part.id}`)}
        rowClassName={(row) => ((row as Row).part.stock_status === "out" ? "opacity-70" : undefined)}
        loading={loading && parts.length === 0}
        hideSearch
        canChangeType={false}
        pageSize={24}
        paginated
        exportable="dlmi-parts"
        bulkActions={{
          actions: [
            { label: "Take out", icon: <Minus className="size-3" />, onClick: (ids) => setModal({ parts: pick(ids), type: "take" }) },
            { label: "Return", icon: <Plus className="size-3" />, onClick: (ids) => setModal({ parts: pick(ids), type: "return" }) },
          ],
        }}
        emptyState={
          <div className="card px-6 py-12 text-center text-sm text-muted-foreground">
            <p className="font-semibold text-foreground">No parts found</p>
            Try another code, fewer words, or clear the filters.
          </div>
        }
      />

      <MovementModal
        open={!!modal}
        onClose={() => setModal(null)}
        parts={modal?.parts ?? []}
        initialType={modal?.type}
        onDone={(msg, ok) => setToast({ msg, ok })}
      />
      <Toast msg={toast?.msg ?? null} kind={toast?.ok === false ? "err" : "ok"} onDone={() => setToast(null)} />
    </div>
  );
}
