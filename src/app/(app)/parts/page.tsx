"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Flag, Minus, Plus, QrCode, TriangleAlert, Warehouse } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { MovementModal } from "@/components/MovementModal";
import { PageHeader, StatusChip, Toast } from "@/components/ui";
import { DataTable } from "@/components/gustflow-table/DataTable";
import type { CatalogueDef, ColumnDef } from "@/components/gustflow-table/types";
import { SearchBox } from "@/components/ui/search-bar";
import { StatusBadge, USAGE_STATUS_ORDER, WARRANTY_STATUS_ORDER, usageStatus, warrantyStatus } from "@/components/ui/status-badge";
import { usePartSearch } from "@/lib/usePartSearch";
import { useReorderPlan } from "@/lib/useReorderPlan";
import { useScrollRestore } from "@/lib/useScrollRestore";
import { useLastSeen } from "@/lib/lastSeen";
import { supabaseBrowser } from "@/lib/supabase/client";
import { OPEN_TASK, requestRestock, RESTOCK_SENT } from "@/lib/tasks";
import type { Part, StockStatus, TaskStatus } from "@/lib/types";
import { errMsg, STATUS_STYLE } from "@/lib/utils";
import { AiMark, RiskBadge, usePredictions } from "@/components/model/AiPrediction";
import { RISK_LABEL, RISK_ORDER } from "@/lib/stockModel";

type Row = Record<string, unknown> & { id: string; part: Part };

/** Just the risk fields the Usage and Warranty columns need, by part id. */
type RiskRow = { events: number; last_out: string | null; lead_time_days: number };

export default function PartsPage() {
  const router = useRouter();
  const { machineName, stationName, can } = useApp();
  const { all, parts, loading, photos, partOf, search } = usePartSearch("parts");
  const [modal, setModal] = useState<{ parts: Part[]; type: "take" | "return" } | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  // Put the list back where it was when returning from a part's page.
  useScrollRestore("parts", !loading && parts.length > 0);

  // parts already on the Restock list, so a card never offers to ask for them twice
  const [asked, setAsked] = useLastSeen<Map<number, TaskStatus>>("open-restock", new Map());
  const loadAsked = useCallback(async () => {
    const { data } = await supabaseBrowser().from("restock_tasks").select("part_id, status").in("status", OPEN_TASK).limit(1000);
    if (data) setAsked(new Map(data.map((t) => [t.part_id as number, t.status as TaskStatus])));
  }, [setAsked]);
  useEffect(() => {
    loadAsked();
  }, [loadAsked]);

  // Usage/warranty come from part_risk. Load it in the background and fill the two columns when it arrives —
  // the table paints first from the parts query without waiting for this.
  const [riskBy, setRiskBy] = useLastSeen<Map<number, RiskRow>>("part-risk", new Map());
  useEffect(() => {
    (async () => {
      const sb = supabaseBrowser();
      const out = new Map<number, RiskRow>();
      for (let from = 0; from < 6000; from += 1000) {
        const { data, error } = await sb.from("part_risk").select("part_id, events, last_out, lead_time_days").range(from, from + 999);
        if (error || !data) break;
        for (const r of data as (RiskRow & { part_id: number })[]) out.set(r.part_id, { events: r.events, last_out: r.last_out, lead_time_days: r.lead_time_days });
        if (data.length < 1000) break;
      }
      setRiskBy(out);
    })();
  }, [setRiskBy]);

  // The self-learning model's run-out risk, stock-out date and reorder point for every part (lead time from the supplier when the part has none).
  const leadBy = useMemo(() => new Map([...riskBy].map(([id, r]) => [id, r.lead_time_days])), [riskBy]);
  const { predictions } = usePredictions(parts, leadBy);

  // The same reorder plan as Planning, so a part's status here always agrees with that list. Worked out again when stock changes.
  const { rows: plan } = useReorderPlan(undefined, all);
  const planBy = useMemo(() => new Map(plan?.map((r) => [r.part_id, r])), [plan]);
  const statusOf = useCallback((p: Part) => usageStatus({ stock_status: p.stock_status, events: riskBy.get(p.id)?.events, plan: planBy.get(p.id) }), [riskBy, planBy]);

  const rows: Row[] = useMemo(
    () =>
      parts.map((p) => {
        const rk = riskBy.get(p.id);
        const warranty = warrantyStatus(p.warranty_months, rk?.last_out);
        const pr = predictions.get(p.id);
        return {
          id: String(p.id),
          part: p,
          description: p.description ?? "(no description)",
          code: p.code,
          bin: p.bin ?? "",
          machine: machineName(p.machine_id),
          station: p.station_id ? stationName(p.station_id) : "",
          status: p.stock_status,
          usage: statusOf(p)?.label ?? null,
          warranty: warranty.label,
          qty: p.qty_unknown ? null : p.qty_on_hand,
          unit: p.unit,
          photo: p.image_path ? photos.get(p.image_path) : undefined,
          ai_risk: pr ? RISK_LABEL[pr.risk] : null,
          ai_stockout: pr?.stockOutDate ?? null,
          ai_reorder: pr && !p.qty_unknown ? pr.reorderPoint : null,
        };
      }),
    [parts, photos, machineName, stationName, riskBy, predictions, statusOf],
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
        help: "The same as Planning's list. Order now: it could run out before a new order arrives. Reorder soon: down to its quantity limit, but the order can wait a little.",
        options: USAGE_STATUS_ORDER.map((s) => ({ value: s, label: s })),
        renderCell: (_v, row) => {
          const s = statusOf((row as Row).part);
          return s ? <StatusBadge status={s} /> : <span className="text-muted-foreground">{plan === undefined ? "…" : "—"}</span>;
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
      {
        key: "ai_risk",
        label: "Run-out risk",
        type: "select",
        sortable: true,
        filterable: true,
        width: 160,
        icon: "sparkles",
        align: "center",
        help: <AiHelp what="The chance this part runs out before a new order could arrive." />,
        options: RISK_ORDER.map((r) => ({ value: RISK_LABEL[r], label: RISK_LABEL[r] })),
        renderCell: (_v, row) => {
          const pr = predictions.get((row as Row).part.id);
          return pr ? <RiskBadge pred={pr} /> : <span className="text-muted-foreground">…</span>;
        },
      },
      {
        key: "ai_stockout",
        label: "Stock-out date",
        type: "date",
        sortable: true,
        filterable: true,
        width: 150,
        icon: "sparkles",
        align: "center",
        help: <AiHelp what="When today's stock is expected to be used up. Empty when it will last more than 3 years or nothing is known." />,
      },
      {
        key: "ai_reorder",
        label: "Reorder point",
        type: "number",
        sortable: true,
        filterable: true,
        width: 140,
        icon: "sparkles",
        align: "center",
        help: <AiHelp what="Order more when stock falls to this. It covers the lead time 95% of the time." />,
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
    [riskBy, predictions, statusOf, plan],
  );

  const catalogue: CatalogueDef = useMemo(
    () => ({
      image: (row) => row.photo as string | undefined,
      subtitle: (row) => (
        <>
          <span className="tabular-nums">
            {row.code as string}
            {row.bin ? ` · Bin ${row.bin}` : ""}
          </span>
          {/* wraps rather than cuts off, so a long station name is never hidden */}
          <span className="mt-1 block whitespace-normal text-foreground">{machineAndStation((row as Row).part, machineName, stationName)}</span>
        </>
      ),
      chips: (row) => {
        const p = (row as Row).part;
        const tone = p.stock_status === "ok" ? "ok" : p.stock_status === "risk" ? "warn" : p.stock_status === "out" ? "bad" : "neutral";
        const label = p.qty_unknown ? "Qty unknown" : p.qty_on_hand === 0 ? "Out of stock" : `${p.qty_on_hand} ${p.unit}`;
        const u = statusOf(p);
        // only the usage states the stock chip doesn't already say, so the card stays uncluttered
        const usageChip = u && ["order", "soon", "nomove"].includes(u.key)
          ? [{ label: u.label, tone: (u.key === "order" ? "bad" : u.key === "soon" ? "warn" : "neutral") as "bad" | "warn" | "neutral" }]
          : [];
        return [
          { label, tone },
          ...usageChip,
          ...(p.is_critical ? [{ label: "Critical", tone: "warn" as const, title: "A breakdown part, keep it stocked" }] : []),
        ];
      },
      ribbon: (row) => ((row as Row).part.stock_status === "risk" ? { text: (row as Row).part.qty_on_hand === 1 ? "Last one" : "At risk", color: "#ab6400", icon: TriangleAlert } : undefined),
      action: (row) => {
        const p = (row as Row).part;
        if (p.qty_unknown || p.qty_on_hand > 0)
          return { label: "Take", doneLabel: "Opening", icon: <Minus className="size-3.5" />, onClick: () => setModal({ parts: [p], type: "take" }) };
        // none left, so there is nothing to take
        const task = asked.get(p.id);
        if (task)
          return { label: task === "ordered" ? "On order" : "In Restock", doneLabel: "Opening", icon: <ArrowRight className="size-3.5" />, onClick: () => router.push(`/purchasing/orders?part=${p.id}`) };
        return {
          label: "Request restock",
          doneLabel: "Sending",
          icon: <Flag className="size-3.5" />,
          onClick: async () => {
            const { error } = await requestRestock(p.id);
            setToast({ msg: error ? errMsg(error) : RESTOCK_SENT, ok: !error });
            loadAsked();
          },
        };
      },
    }),
    [statusOf, machineName, stationName, asked, loadAsked, router],
  );

  const pick = (ids: string[]) => ids.map((id) => partOf(id)).filter((p): p is Part => !!p);

  return (
    <div>
      <PageHeader
        title="Parts"
        actions={
          <>
            <Link href="/store" className="btn-secondary group max-sm:h-11">
              <Warehouse className="size-4 transition-transform duration-200 group-hover:scale-110" /> Store room
            </Link>
            {can("storekeeper", "admin") && (
              <Link href="/labels" className="btn-secondary group max-sm:h-11">
                <QrCode className="size-4 transition-transform duration-200 group-hover:scale-110" /> Print labels
              </Link>
            )}
          </>
        }
      />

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
        layouts={["gallery", "table", "board", "chart"]}
        onRowClick={(row) => router.push(`/parts/${(row as Row).part.id}`)}
        rowClassName={(row) => ((row as Row).part.stock_status === "out" ? "opacity-70" : undefined)}
        loading={loading && parts.length === 0}
        hideSearch
        canChangeType={false}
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
        onDone={(msg, ok) => {
          setToast({ msg, ok });
          loadAsked();
        }}
      />
      <Toast msg={toast?.msg ?? null} kind={toast?.ok === false ? "err" : "ok"} onDone={() => setToast(null)} />
    </div>
  );
}

/** Where a part is used, as one line for its card: "A3S Filler, Jaw System", or whichever of the two is known. */
function machineAndStation(p: Part, machineName: (id: number | null) => string, stationName: (id: number | null) => string) {
  const known = [p.machine_id && machineName(p.machine_id), p.station_id && stationName(p.station_id)].filter((n) => n && n !== "—");
  return known.length ? known.join(", ") : <span className="text-muted-foreground">Machine unknown</span>;
}

/** Column help for the prediction model's columns: what the value is, and that it comes from the model. */
function AiHelp({ what }: { what: string }) {
  return (
    <span className="block space-y-1.5">
      <span className="flex items-center gap-1.5">
        <AiMark /> <span className="text-xs text-muted-foreground">From the prediction model, which learns from every stock movement</span>
      </span>
      <span className="block">{what}</span>
      <Link href="/model" className="block text-brand-600 underline">
        How the model works
      </Link>
    </span>
  );
}
