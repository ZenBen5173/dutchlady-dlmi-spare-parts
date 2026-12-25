"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { ChevronRight } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { DataTable } from "@/components/gustflow-table/DataTable";
import type { ColumnDef } from "@/components/gustflow-table/types";
import { TYPE_LABEL, useUserNames } from "@/components/MovementList";
import { Loading, TabHeader } from "@/components/planning/common";
import { docRef, dueText, OPEN_ORDER, ORDER_LABEL, ORDER_STYLE, type OrderStatus } from "@/lib/orders";
import type { PartOrderLine } from "@/lib/prices";
import type { Movement, Part } from "@/lib/types";
import { cn, fmtDate } from "@/lib/utils";

type Row = Record<string, unknown> & { id: string; orderId: number | null; orderStatus: OrderStatus | null; pending: boolean };

const WHAT = [...Object.values(TYPE_LABEL), "On order", "Order cancelled"];

const COLUMNS: ColumnDef[] = [
  { key: "when", label: "When", type: "date", sortable: true, width: 170, renderCell: (v) => <span className="whitespace-nowrap">{fmtDate(v as string, true)}</span> },
  {
    key: "what",
    label: "What",
    type: "select",
    options: WHAT.map((w) => ({ value: w, label: w })),
    sortable: true,
    width: 130,
    renderCell: (v, row) => (
      <span className="flex items-center gap-1.5">
        {String(v)}
        {(row as Row).pending && <span className="chip bg-amber-100 text-amber-800 ring-amber-200">pending</span>}
      </span>
    ),
  },
  {
    key: "qty",
    label: "Qty",
    type: "number",
    sortable: true,
    align: "center",
    width: 90,
    renderCell: (v, row) => {
      const n = v as number;
      const booked = (row as Row).what !== "On order" && (row as Row).what !== "Order cancelled";
      return <span className={cn("font-semibold tabular-nums", !booked ? "text-muted-foreground" : n < 0 ? "text-red-600" : "text-emerald-600")}>{booked && n > 0 ? `+${n}` : n}</span>;
    },
  },
  { key: "balance", label: "Left", type: "number", sortable: true, align: "center", width: 110, help: "How many were in stock right after this. Empty for an order that has not arrived.", renderCell: (v) => <span className="tabular-nums">{v == null ? "—" : String(v)}</span> },
  {
    key: "order",
    label: "Order",
    type: "text",
    sortable: true,
    width: 215,
    help: "Click a row that has an order to open the full order and its papers.",
    renderCell: (v, row) => {
      const r = row as Row;
      if (!r.orderStatus) return <span className="text-muted-foreground">—</span>;
      return (
        <Link href={`/purchasing/orders/${r.orderId}`} onClick={(e) => e.stopPropagation()} className="flex items-center gap-1.5 whitespace-nowrap text-brand-600 hover:underline">
          <span className="text-xs tabular-nums font-semibold">{String(v)}</span>
          <span className={cn("chip", ORDER_STYLE[r.orderStatus])}>{ORDER_LABEL[r.orderStatus]}</span>
          <ChevronRight className="size-3.5" />
        </Link>
      );
    },
  },
  { key: "who", label: "Who", type: "text", sortable: true, width: 120 },
  { key: "why", label: "Where and why", type: "text", sortable: true, grow: true, width: 220 },
];

/** Everything that came in and went out, with the orders that brought it in the same list. */
export function StockMovementTab({ part, moves, orders }: { part: Part; moves: Movement[] | null; orders: PartOrderLine[] | null }) {
  const router = useRouter();
  const { machineName, stationName } = useApp();
  const people = useMemo(() => [...(moves ?? []).map((m) => m.user_id), ...(orders ?? []).map((l) => l.purchase_orders.created_by)], [moves, orders]);
  const userName = useUserNames(people);

  if (!moves || !orders) return <Loading />;

  const byOrder = new Map(orders.map((l) => [l.order_id, l]));
  const arrived = new Set<number>();
  const past: Row[] = moves.map((m) => {
    // receiving an order writes its number into the movement's note
    const ref = m.type === "receive" ? Number(/\bPO-(\d+)\b/.exec(m.note ?? "")?.[1]) : NaN;
    const line = byOrder.get(ref);
    if (line) arrived.add(ref);
    const where = [m.machine_id != null && machineName(m.machine_id), m.station_id != null && stationName(m.station_id)].filter(Boolean).join(", ");
    return {
      id: `m${m.id}`,
      when: m.created_at,
      what: TYPE_LABEL[m.type],
      qty: m.qty,
      balance: m.balance_after,
      order: line ? docRef(line.purchase_orders) : "",
      who: userName(m.user_id, m.actor_name),
      why: [m.type !== "receive" && where, m.reason, !line && m.note].filter(Boolean).join(" · ") || "—",
      orderId: line ? ref : null,
      orderStatus: line?.purchase_orders.status ?? null,
      pending: m.status === "pending",
    };
  });
  const waiting: Row[] = [];
  for (const l of orders) {
    if (arrived.has(l.order_id)) continue;
    const o = l.purchase_orders;
    const open = OPEN_ORDER.includes(o.status);
    const row: Row = {
      id: `o${l.order_id}`,
      when: o.cancelled_at ?? o.arrived_at ?? o.ordered_at ?? o.created_at,
      what: o.status === "cancelled" ? "Order cancelled" : open && !o.arrived_at ? "On order" : TYPE_LABEL.receive,
      qty: o.arrived_at ? (l.received_qty ?? 0) : l.qty,
      balance: null,
      order: docRef(o),
      who: userName(o.created_by),
      why: [o.title, o.status === "ordered" && o.expected_on && dueText(o.expected_on)].filter(Boolean).join(" · "),
      orderId: l.order_id,
      orderStatus: o.status,
      pending: false,
    };
    (open ? waiting : past).push(row);
  }
  past.sort((a, b) => String(b.when).localeCompare(String(a.when)));
  const rows = [...waiting, ...past];

  return (
    <>
      <TabHeader title="Stock movement" line="Everything taken, returned and received, with the orders for this part.">
        <p>Orders still on their way are at the top. Once an order arrives, it becomes a <strong>Received</strong> line and the stock goes up.</p>
        <p>Click a line that has an order number to open the full order.</p>
      </TabHeader>
      <DataTable
        columns={COLUMNS}
        data={rows}
        viewId="dlmi-part-moves"
        onRowClick={(row) => {
          const id = (row as Row).orderId;
          if (id != null) router.push(`/purchasing/orders/${id}`);
        }}
        rowClassName={(row) => ((row as Row).orderId == null ? "cursor-default" : undefined)}
        canChangeType={false}
        layouts={["table", "chart"]}
        noTotals
        exportable={`${part.code}-movements`}
      />
    </>
  );
}
