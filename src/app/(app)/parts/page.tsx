"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Minus, Plus, TriangleAlert } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { MovementModal } from "@/components/MovementModal";
import { PageHeader, StatusChip, Toast } from "@/components/ui";
import { DataTable } from "@/components/gustflow-table/DataTable";
import type { CatalogueDef, ColumnDef } from "@/components/gustflow-table/types";
import { SearchBox } from "@/components/ui/search-bar";
import { StatusBadge, USAGE_STATUS_ORDER, WARRANTY_STATUS_ORDER, usageStatus, warrantyStatus } from "@/components/ui/status-badge";
import { usePartSearch } from "@/lib/usePartSearch";
import { useScrollRestore } from "@/lib/useScrollRestore";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Part, PartRisk, StockStatus } from "@/lib/types";
import { STATUS_STYLE } from "@/lib/utils";

type Row = Record<string, unknown> & { id: string; part: Part };

/** Just the risk fields the Usage and Warranty columns need, by part id. */
type RiskRow = { risk_level: PartRisk["risk_level"]; events: number; last_out: string | null };

export default function PartsPage() {
  const router = useRouter();
  const { machineName, stationName } = useApp();
  const { parts, loading, photos, partOf, search } = usePartSearch("parts");
  const [modal, setModal] = useState<{ parts: Part[]; type: "take" | "return" } | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  // Put the list back where it was when returning from a part's page.
  useScrollRestore("parts", !loading && parts.length > 0);

  // Usage/warranty come from part_risk. Load it in the background and fill the two columns when it arrives —
  // the table paints first from the parts query without waiting for this.
  const [riskBy, setRiskBy] = useState<Map<number, RiskRow>>(new Map());
  useEffect(() => {
    (async () => {
      const sb = supabaseBrowser();
      const out = new Map<number, RiskRow>();
      for (let from = 0; from < 6000; from += 1000) {
        const { data, error } = await sb.from("part_risk").select("part_id, risk_level, events, last_out").range(from, from + 999);
        if (error || !data) break;
        for (const r of data as (RiskRow & { part_id: number })[]) out.set(r.part_id, { risk_level: r.risk_level, events: r.events, last_out: r.last_out });
        if (data.length < 1000) break;
      }
      setRiskBy(out);
    })();
  }, []);

  const rows: Row[] = useMemo(
    () =>
      parts.map((p) => {
        const rk = riskBy.get(p.id);
        const usage = usageStatus({ stock_status: p.stock_status, risk_level: rk?.risk_level, events: rk?.events });
        const warranty = warrantyStatus(p.warranty_months, rk?.last_out);
        return {
          id: String(p.id),
          part: p,
          description: p.description ?? "(no description)",
          code: p.code,
          bin: p.bin ?? "",
          machine: machineName(p.machine_id),
          station: p.station_id ? stationName(p.station_id) : "",
          status: p.stock_status,
          usage: usage.label,
          warranty: warranty.label,
          qty: p.qty_unknown ? null : p.qty_on_hand,
          unit: p.unit,
          photo: p.image_path ? photos.get(p.image_path) : undefined,
        };
      }),
    [parts, photos, machineName, stationName, riskBy],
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
      {
        key: "usage",
        label: "Usage",
        type: "select",
        sortable: true,
        filterable: true,
        width: 150,
        icon: "activity",
        help: "A plain reading of each part from its stock and how fast it is used: Order now, Reorder soon, On track, No movement, Out of stock or Qty unknown.",
        options: USAGE_STATUS_ORDER.map((s) => ({ value: s, label: s })),
        renderCell: (_v, row) => {
          const p = (row as Row).part;
          const rk = riskBy.get(p.id);
          return <StatusBadge status={usageStatus({ stock_status: p.stock_status, risk_level: rk?.risk_level, events: rk?.events })} />;
        },
      },
      {
        key: "warranty",
        label: "Warranty",
        type: "select",
        sortable: true,
        filterable: true,
        width: 150,
        icon: "shield-check",
        help: "Whether the fitted part is still under warranty, worked out from its warranty months and when it was last used.",
        options: WARRANTY_STATUS_ORDER.map((s) => ({ value: s, label: s })),
        renderCell: (_v, row) => {
          const p = (row as Row).part;
          const rk = riskBy.get(p.id);
          return <StatusBadge status={warrantyStatus(p.warranty_months, rk?.last_out)} />;
        },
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
    [riskBy],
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
        const rk = riskBy.get(p.id);
        const u = usageStatus({ stock_status: p.stock_status, risk_level: rk?.risk_level, events: rk?.events });
        // only the usage states the stock chip doesn't already say, so the card stays uncluttered
        const usageChip = ["order", "soon", "nomove"].includes(u.key)
          ? [{ label: u.label, tone: (u.key === "order" ? "bad" : u.key === "soon" ? "warn" : "neutral") as "bad" | "warn" | "neutral" }]
          : [];
        return [
          { label, tone },
          ...usageChip,
          ...(p.is_critical ? [{ label: "Critical", tone: "warn" as const, title: "A breakdown part, keep it stocked" }] : []),
        ];
      },
      ribbon: (row) => ((row as Row).part.stock_status === "risk" ? { text: "Last one", color: "#ab6400", icon: TriangleAlert } : undefined),
      action: {
        label: "Take",
        doneLabel: "Opening",
        icon: <Minus className="size-3.5" />,
        onClick: (row) => setModal({ parts: [(row as Row).part], type: "take" }),
      },
    }),
    [riskBy],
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
