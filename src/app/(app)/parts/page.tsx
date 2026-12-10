"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Minus, Plus } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { MovementModal } from "@/components/MovementModal";
import { PageHeader, StatusChip, Toast } from "@/components/ui";
import { DataTable } from "@/components/gustflow-table/DataTable";
import type { CatalogueDef, ColumnDef } from "@/components/gustflow-table/types";
import { SearchBox } from "@/components/ui/search-bar";
import { usePartSearch } from "@/lib/usePartSearch";
import type { Part, StockStatus } from "@/lib/types";
import { STATUS_STYLE } from "@/lib/utils";

type Row = Record<string, unknown> & { id: string; part: Part };

export default function PartsPage() {
  const router = useRouter();
  const { machineName, stationName } = useApp();
  const { parts, loading, photos, partOf, search } = usePartSearch("parts");
  const [modal, setModal] = useState<{ parts: Part[]; type: "take" | "return" } | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);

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

  // not filterable here: the search bar above is the one place to filter
  const columns: ColumnDef[] = useMemo(
    () => [
      { key: "description", label: "Part", type: "title", sortable: true, filterable: false, width: 300, grow: true },
      { key: "code", label: "Code", type: "text", sortable: true, filterable: false, width: 150, icon: "barcode" },
      {
        key: "status",
        label: "Stock",
        type: "select",
        sortable: true,
        filterable: false,
        width: 150,
        icon: "gauge",
        options: (Object.keys(STATUS_STYLE) as StockStatus[]).map((s) => ({ value: s, label: STATUS_STYLE[s].label })),
        renderCell: (_v, row) => <StatusChip status={(row as Row).part.stock_status} qty={(row as Row).part.qty_on_hand} />,
      },
      { key: "qty", label: "Qty", type: "number", sortable: true, filterable: false, width: 90, aggregate: "sum", icon: "package" },
      { key: "bin", label: "Bin", type: "text", sortable: true, filterable: false, width: 90, icon: "archive" },
      { key: "machine", label: "Machine", type: "text", sortable: true, filterable: false, width: 160, icon: "factory" },
      { key: "station", label: "Station", type: "text", sortable: true, filterable: false, width: 150, icon: "map-pin" },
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
        <span className="tabular-nums">
          {row.code as string}
          {row.bin ? ` · Bin ${row.bin}` : ""}
        </span>
      ),
      fields: ["machine", "station"],
      chips: (row) => {
        const p = (row as Row).part;
        const tone = p.stock_status === "ok" ? "ok" : p.stock_status === "risk" ? "warn" : p.stock_status === "out" ? "bad" : "neutral";
        const label = p.qty_unknown ? "Qty unknown" : p.qty_on_hand === 0 ? "Out of stock" : `${p.qty_on_hand} ${p.unit}`;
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

  const pick = (ids: string[]) => ids.map((id) => partOf(id)).filter((p): p is Part => !!p);

  return (
    <div>
      <PageHeader title="Parts" />

      <div className="mb-5">
        <SearchBox
          {...search}
          onOpen={(hit) => router.push(`/parts/${hit.id}`)}
          action={{
            label: "Take",
            icon: <Minus className="size-4" />,
            can: (hit) => {
              const p = partOf(hit.id);
              return !!p && !p.qty_unknown && p.qty_on_hand > 0;
            },
            onClick: (hit) => {
              const p = partOf(hit.id);
              if (p) setModal({ parts: [p], type: "take" });
            },
          }}
          focusOnLoad
        />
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
