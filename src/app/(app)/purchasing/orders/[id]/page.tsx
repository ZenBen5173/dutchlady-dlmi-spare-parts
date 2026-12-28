"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useCallback, useEffect, useState } from "react";
import { Check, Loader2, Pencil, QrCode, Trash2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { PhoneCard, type Fact } from "@/components/PhoneCard";
import { PartPicker } from "@/components/orders/NewOrderModal";
import { Modal, StatusChip, Toast } from "@/components/ui";
import { DataTable } from "@/components/gustflow-table/DataTable";
import type { ColumnDef } from "@/components/gustflow-table/types";
import { PartCell } from "@/components/planning/common";
import { BackLink } from "@/components/ui/back-link";
import { supabaseBrowser } from "@/lib/supabase/client";
import {
  ORDER_LABEL,
  ORDER_SELECT,
  ORDER_STEPS,
  ORDER_STYLE,
  arrivedText,
  daysUntil,
  dueText,
  fmtDay,
  fmtRM,
  isoInDays,
  docRef,
  grnRef,
  orderRef,
  rfqRef,
  stepsDone,
  NOT_SET_UP_MSG,
  notSetUp,
  type OrderStatus,
  type OrderWithLines,
} from "@/lib/orders";
import { cn, errMsg, fmtDate } from "@/lib/utils";

type Line = OrderWithLines["purchase_order_lines"][number];
type OnQty = (partId: number, qty: number, ok: string) => Promise<boolean>;

export default function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number(use(params).id);
  const { can, suppliers } = useApp();
  const router = useRouter();
  const [o, setO] = useState<OrderWithLines | null | undefined>(undefined);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [modal, setModal] = useState<"place" | "receive" | "edit" | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const canEdit = can("storekeeper", "buyer", "admin");

  const load = useCallback(async () => {
    const sb = supabaseBrowser();
    const { data, error } = await sb.from("purchase_orders").select(ORDER_SELECT).eq("id", id).maybeSingle();
    setMissing(notSetUp(error));
    const order = data as OrderWithLines | null;
    if (order) order.purchase_order_lines.sort((a, b) => a.id - b.id);
    setO(order);
    const ids = order
      ? [order.created_by, order.ordered_by, order.arrived_by, order.shelved_by, order.cancelled_by].filter((x): x is string => !!x)
      : [];
    if (ids.length) {
      const { data: ps } = await sb.from("profiles").select("id, full_name").in("id", ids);
      setNames(new Map((ps ?? []).map((p) => [p.id as string, p.full_name as string])));
    }
  }, [id]);

  useEffect(() => {
    load();
    const sb = supabaseBrowser();
    const ch = sb
      .channel(`order-${id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "purchase_orders", filter: `id=eq.${id}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "purchase_order_lines", filter: `order_id=eq.${id}` }, load)
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [id, load]);

  async function run(fn: () => PromiseLike<{ error: unknown }>, ok: string) {
    setBusy(true);
    const { error } = await fn();
    setBusy(false);
    setToast(error ? { msg: errMsg(error), ok: false } : { msg: ok, ok: true });
    if (!error) {
      setModal(null);
      load();
    }
    return !error;
  }

  const advance = (status: OrderStatus, extra: Record<string, unknown> = {}, ok = ORDER_LABEL[status]) =>
    run(() => supabaseBrowser().rpc("advance_purchase_order", { p_order_id: id, p_status: status, ...extra }), ok);
  const setLine = (partId: number, qty: number, ok: string) =>
    run(() => supabaseBrowser().rpc("set_purchase_order_line", { p_order_id: id, p_part_id: partId, p_qty: qty }), ok);

  if (o === undefined) return <Loader2 className="mx-auto mt-10 size-6 animate-spin text-slate-400" />;
  if (o === null)
    return (
      <div>
        <BackLink fallback="/purchasing/orders" />
        <p className="mt-6 text-slate-500">{missing ? NOT_SET_UP_MSG : "This order was not found."}</p>
      </div>
    );

  const supplier = suppliers.find((s) => s.id === o.supplier_id);
  const who = (u: string | null) => (u ? names.get(u) : undefined);
  const lines = o.purchase_order_lines;
  const estimate = lines.every((l) => l.unit_price != null) ? lines.reduce((s, l) => s + l.qty * Number(l.unit_price), 0) : null;
  const editingLines = canEdit && o.status === "quotation";
  const showArrived = o.status === "arrived" || o.status === "shelved";

  return (
    <div>
      <BackLink fallback="/purchasing/orders" label="Restock orders" />

      <div className="mt-3 mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm tabular-nums font-semibold text-slate-500">{docRef(o)}</span>
            <span className={cn("chip", ORDER_STYLE[o.status])}>{ORDER_LABEL[o.status]}</span>
            <span className="text-xs tabular-nums text-slate-400">
              {[
                [rfqRef(o.id), true],
                [orderRef(o.id), !!o.ordered_at],
                [grnRef(o.id), !!o.arrived_at],
              ].map(([ref, reached], i) => (
                <span key={String(ref)}>
                  {i > 0 && " → "}
                  <span className={cn(reached ? "text-slate-600" : "text-slate-300")}>{ref}</span>
                </span>
              ))}
            </span>
          </div>
          <h1 className="page-title mt-1">{o.title}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {supplier?.name ?? "No supplier yet"}
            {o.supplier_ref && ` · Supplier ref ${o.supplier_ref}`}
            {o.notes && ` · ${o.notes}`}
          </p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary" onClick={() => setModal("edit")}>
              <Pencil className="size-4" /> Edit details
            </button>
            {(o.status === "quotation" || o.status === "ordered") && can("buyer", "admin") && (
              <button
                className="btn-secondary text-red-600"
                onClick={() => confirm(`Cancel ${docRef(o)}? Its parts go back to "waiting to be ordered".`) && advance("cancelled")}
              >
                Cancel order
              </button>
            )}
          </div>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
        <section className="card h-fit p-5">
          <h2 className="section-title mb-1">Progress</h2>
          <p className="mb-4 text-sm text-slate-500">RFQ, then PO, then goods received (GRN), then onto the shelves.</p>
          <Timeline order={o} who={who} leadDays={supplier?.lead_time_days}>
            {(step) =>
              canEdit && (
                <>
                  {step === 1 && (
                    <button className="btn-primary mt-2" disabled={busy} onClick={() => setModal("place")}>
                      Place purchase order
                    </button>
                  )}
                  {step === 2 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button className="btn-primary" disabled={busy} onClick={() => setModal("receive")}>
                        Goods received
                      </button>
                      <button className="btn-secondary" onClick={() => setModal("edit")}>
                        Change date
                      </button>
                    </div>
                  )}
                  {step === 4 && (
                    <button className="btn-primary mt-2" disabled={busy} onClick={() => advance("shelved", {}, "Marked as on the shelves")}>
                      All on the shelves
                    </button>
                  )}
                </>
              )
            }
          </Timeline>
        </section>

        <section className="card min-w-0 p-5">
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h2 className="section-title">
              Items <span className="text-sm font-normal text-slate-500">({lines.length})</span>
            </h2>
            {showArrived && can("storekeeper", "admin") && (
              <Link href={`/labels?order=${o.id}`} className="btn-secondary">
                <QrCode className="size-4" /> Print labels
              </Link>
            )}
          </div>
          <DataTable
            columns={itemColumns(editingLines, showArrived, setLine)}
            data={lines.map((l) => ({
              id: l.id,
              part: l.parts.description ?? l.parts.code,
              code: l.parts.code,
              bin: l.parts.bin ?? "",
              stock: l.parts.qty_on_hand,
              ordered: l.qty,
              arrived: l.received_qty,
              price: l.unit_price == null ? null : Number(l.unit_price),
              line: l,
            }))}
            viewId="dlmi-order-items"
            phoneCard={(row) => <ItemCard line={row.line as Line} editing={editingLines} showArrived={showArrived} onQty={setLine} />}
            titleKey="part"
            onRowClick={(row) => router.push(`/parts/${(row.line as Line).part_id}`)}
            canChangeType={false}
            searchable={lines.length > 8}
            exportable={`${docRef(o)}-items`}
          />
          {editingLines && (
            <div className="mt-3">
              <PartPicker
                exclude={lines.map((l) => l.part_id)}
                onPick={(p) => setLine(p.id, 1, `Added ${p.code}`)}
              />
            </div>
          )}
          <div className="mt-4 flex flex-wrap justify-end gap-x-6 gap-y-1 border-t border-slate-200 pt-3 text-sm">
            <span className="text-slate-500">
              Estimate from part prices <b className="ml-1 font-semibold text-foreground">{fmtRM(estimate)}</b>
            </span>
            <span className="text-slate-500">
              Quoted total <b className="ml-1 font-semibold text-foreground">{fmtRM(o.quoted_total)}</b>
            </span>
          </div>
        </section>
      </div>

      <PlaceModal
        open={modal === "place"}
        onClose={() => setModal(null)}
        busy={busy}
        defaultDate={isoInDays(supplier?.lead_time_days ?? 14)}
        onConfirm={(v) => advance("ordered", { p_supplier_ref: v.ref || null, p_expected_on: v.date || null, p_quoted_total: v.total }, "Order placed")}
      />
      <ReceiveModal
        open={modal === "receive"} onClose={() => setModal(null)} busy={busy} lines={lines} defaultDate={isoInDays(supplier?.lead_time_days ?? 14)}
        onConfirm={(r, restOn) => advance("arrived", { p_received: r, ...(restOn && { p_rest_on: restOn }) }, restOn ? "Added to stock. The rest is still on order." : "Delivery received and added to stock")}
      />
      <EditModal
        open={modal === "edit"}
        onClose={() => setModal(null)}
        busy={busy}
        order={o}
        onSave={(v) =>
          run(
            () =>
              supabaseBrowser().rpc("update_purchase_order", {
                p_order_id: id,
                p_title: v.title,
                p_supplier_id: v.supplier,
                p_supplier_ref: v.ref,
                p_expected_on: v.date || null,
                p_quoted_total: v.total,
                p_notes: v.notes,
              }),
            "Saved",
          )
        }
      />
      <Toast msg={toast?.msg ?? null} kind={toast?.ok === false ? "err" : "ok"} onDone={() => setToast(null)} />
    </div>
  );
}

/** The five steps, top to bottom. `children(step)` draws the action under the step that is next. */
function Timeline({
  order: o,
  who,
  leadDays,
  children,
}: {
  order: OrderWithLines;
  who: (u: string | null) => string | undefined;
  leadDays?: number;
  children: (step: number) => React.ReactNode;
}) {
  const done = stepsDone(o);
  const by = (u: string | null) => (who(u) ? ` · ${who(u)}` : "");

  const detail: React.ReactNode[] = [
    <>
      <span className="tabular-nums">{rfqRef(o.id)}</span> · {fmtDate(o.created_at, true) + by(o.created_by)}
    </>,
    o.ordered_at ? (
      <>
        <span className="tabular-nums">{orderRef(o.id)}</span> · {fmtDate(o.ordered_at, true) + by(o.ordered_by)}
        {o.supplier_ref && <div>Supplier ref {o.supplier_ref}</div>}
        {o.quoted_total != null && <div>Quoted {fmtRM(o.quoted_total)}</div>}
      </>
    ) : (
      <>Waiting for the supplier&apos;s quotation. Once it is accepted, mark the order as placed.</>
    ),
    o.status === "quotation" ? (
      <>Set when the order is placed{leadDays ? ` (this supplier usually takes ${leadDays} days)` : ""}.</>
    ) : !o.expected_on ? (
      <>No date yet.</>
    ) : o.arrived_at ? (
      <>
        {fmtDay(o.expected_on)}
        <div>{arrivedText(o.expected_on, o.arrived_at)}</div>
      </>
    ) : (
      <>
        {fmtDay(o.expected_on)} · <span className={cn(daysUntil(o.expected_on) < 0 && "font-semibold text-red-600")}>{dueText(o.expected_on)}</span>
      </>
    ),
    o.arrived_at ? (
      <>
        <span className="tabular-nums">{grnRef(o.id)}</span> · {fmtDate(o.arrived_at, true) + by(o.arrived_by)}. Added to stock.
      </>
    ) : <>Count what came in. The quantities are added to stock.</>,
    o.shelved_at ? <>{fmtDate(o.shelved_at, true) + by(o.shelved_by)}</> : <>Sort each part into its bin.</>,
  ];
  // the step that is "next": order placed while quoting, the delivery while ordered, shelving once arrived
  const next = o.status === "quotation" ? 1 : o.status === "ordered" ? 2 : o.status === "arrived" ? 4 : -1;

  return (
    <ol className="relative">
      {ORDER_STEPS.map((label, i) => {
        const isDone = o.status !== "cancelled" && (i < done || (i === 2 && done >= 4));
        const isNext = i === next;
        const last = i === ORDER_STEPS.length - 1;
        return (
          <li key={label} className="relative flex gap-3 pb-6 last:pb-0">
            {!last && <span className={cn("absolute top-7 left-[13px] h-[calc(100%-1.75rem)] w-0.5", isDone ? "bg-brand-500" : "bg-slate-200")} />}
            <span
              className={cn(
                "relative z-[1] grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold",
                isDone ? "bg-brand-500 text-white" : isNext ? "bg-card text-brand-600 ring-2 ring-brand-500" : "bg-slate-100 text-slate-400",
              )}
            >
              {isDone ? <Check className="size-4" /> : i + 1}
            </span>
            <div className="min-w-0 pt-0.5">
              <div className={cn("font-semibold", !isDone && !isNext && "text-slate-400")}>{label}</div>
              <div className={cn("mt-0.5 text-xs", isDone || isNext ? "text-slate-500" : "text-slate-400")}>{detail[i]}</div>
              {isNext && children(i)}
            </div>
          </li>
        );
      })}
      {o.status === "cancelled" && <li className="mt-2 text-sm font-semibold text-red-600">Cancelled {fmtDate(o.cancelled_at, true)}{by(o.cancelled_by)}</li>}
    </ol>
  );
}

/** The items table's columns. Quantities can be changed, and parts removed, only before the PO is placed. */
function itemColumns(editing: boolean, showArrived: boolean, onQty: (partId: number, qty: number, ok: string) => Promise<boolean>): ColumnDef[] {
  const line = (row: Record<string, unknown>) => row.line as Line;
  const cols: ColumnDef[] = [
    {
      key: "part",
      label: "Part",
      type: "text",
      sortable: true,
      grow: true,
      width: 260,
      renderCell: (_v, row) => {
        const l = line(row);
        return <PartCell id={l.part_id} code={l.parts.code} description={l.parts.description} image={l.parts.image_path} />;
      },
    },
    { key: "bin", label: "Bin", type: "text", sortable: true, width: 110, renderCell: (v) => <span className="text-xs tabular-nums">{v ? String(v) : "—"}</span> },
    {
      key: "stock",
      label: "In stock",
      type: "number",
      sortable: true,
      align: "center",
      width: 140,
      renderCell: (_v, row) => <StatusChip status={line(row).parts.stock_status} qty={line(row).parts.qty_on_hand} />,
    },
    {
      key: "ordered",
      label: "Ordered",
      type: "number",
      sortable: true,
      align: "center",
      width: 120,
      help: editing ? "You can still change quantities until the purchase order is placed." : undefined,
      renderCell: (_v, row) => (editing ? <QtyInput line={line(row)} onQty={onQty} /> : `${line(row).qty} ${line(row).parts.unit}`),
    },
  ];
  if (showArrived)
    cols.push({
      key: "arrived",
      label: "Arrived",
      type: "number",
      sortable: true,
      align: "center",
      width: 110,
      help: "What came in on the goods received note. Amber means the supplier sent less than ordered.",
      renderCell: (_v, row) => {
        const l = line(row);
        return <span className={cn("tabular-nums", l.received_qty != null && l.received_qty < l.qty && "font-semibold text-amber-700")}>{l.received_qty ?? "—"}</span>;
      },
    });
  cols.push({ key: "price", label: "Unit price", type: "number", sortable: true, align: "right", width: 120, renderCell: (v) => fmtRM(v as number | null) });
  if (editing)
    cols.push({
      key: "remove",
      label: "",
      type: "text",
      sortable: false,
      filterable: false,
      width: 60,
      renderCell: (_v, row) => {
        const l = line(row);
        return <RemoveLine line={l} onQty={onQty} />;
      },
    });
  return cols;
}

/** An ordered part on a phone: how many to count, and which bin to put them in. */
function ItemCard({ line: l, editing, showArrived, onQty }: { line: Line; editing: boolean; showArrived: boolean; onQty: OnQty }) {
  const arrived = showArrived && l.received_qty != null ? l.received_qty : null;
  const short = arrived != null && arrived < l.qty;
  const n = arrived ?? l.qty;
  return (
    <PhoneCard
      facts={[
        ["In stock", <StatusChip key="s" status={l.parts.stock_status} qty={l.parts.qty_on_hand} />],
        ["Price each", fmtRM(l.unit_price)],
        ...(arrived != null ? [["Ordered", `${l.qty} ${l.parts.unit}`] as Fact] : []),
        ["Total", l.unit_price == null ? "—" : fmtRM(Number(l.unit_price) * n)],
      ]}
    >
      <div className="flex items-start justify-between gap-2">
        <PartCell id={l.part_id} code={l.parts.code} description={l.parts.description} image={l.parts.image_path} />
        {editing && <RemoveLine line={l} onQty={onQty} />}
      </div>
      <div className="mt-3 flex items-end justify-between gap-3">
        <div>
          {editing ? <QtyInput line={l} onQty={onQty} /> : <p className={cn("figure-sm", short && "text-amber-700")}>{n} {l.parts.unit}</p>}
          <p className="text-sm text-muted-foreground">{arrived == null ? "ordered" : "arrived"}</p>
        </div>
        <div className="text-right">
          <p className="figure-sm">{l.parts.bin || "—"}</p>
          <p className="text-sm text-muted-foreground">{!l.parts.bin ? "no bin yet" : arrived == null ? "bin" : "put in this bin"}</p>
        </div>
      </div>
    </PhoneCard>
  );
}

function RemoveLine({ line: l, onQty }: { line: Line; onQty: OnQty }) {
  return (
    <button
      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600 max-sm:grid max-sm:size-11 max-sm:shrink-0 max-sm:place-items-center"
      onClick={(e) => {
        e.stopPropagation();
        onQty(l.part_id, 0, `Removed ${l.parts.code}`);
      }}
      aria-label={`Remove ${l.parts.code}`}
    >
      <Trash2 className="size-4" />
    </button>
  );
}

function QtyInput({ line: l, onQty }: { line: Line; onQty: (partId: number, qty: number, ok: string) => Promise<boolean> }) {
  const [qty, setQty] = useState(l.qty);
  useEffect(() => setQty(l.qty), [l.qty]);
  return (
    <input
      className="input w-20 text-center"
      type="number"
      min={1}
      value={qty}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setQty(Number(e.target.value))}
      onBlur={() => qty !== l.qty && qty > 0 && onQty(l.part_id, qty, `${l.parts.code}: ${qty} ${l.parts.unit}`)}
      aria-label={`Quantity of ${l.parts.code}`}
    />
  );
}

function PlaceModal({
  open,
  onClose,
  busy,
  defaultDate,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  busy: boolean;
  defaultDate: string;
  onConfirm: (v: { ref: string; date: string; total: number | null }) => void;
}) {
  const [ref, setRef] = useState("");
  const [date, setDate] = useState(defaultDate);
  const [total, setTotal] = useState("");
  useEffect(() => {
    if (open) setDate(defaultDate);
  }, [open, defaultDate]);
  return (
    <Modal open={open} onClose={onClose} title="Purchase order placed">
      <p className="mb-4 text-sm text-slate-500">The supplier has accepted the order. Note their reference and when they will deliver.</p>
      <label className="mb-3 block text-sm">
        <span className="mb-1 block font-medium">Supplier quotation or PO number</span>
        <input className="input" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Optional" />
      </label>
      <label className="mb-3 block text-sm">
        <span className="mb-1 block font-medium">Expected delivery date</span>
        <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <label className="mb-4 block text-sm">
        <span className="mb-1 block font-medium">Quoted total (RM)</span>
        <input className="input" type="number" min={0} step="0.01" value={total} onChange={(e) => setTotal(e.target.value)} placeholder="Optional" />
      </label>
      <button className="btn-primary w-full" disabled={busy} onClick={() => onConfirm({ ref: ref.trim(), date, total: total === "" ? null : Number(total) })}>
        Mark order placed
      </button>
    </Modal>
  );
}

function ReceiveModal({
  open,
  onClose,
  busy,
  lines,
  defaultDate,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  busy: boolean;
  lines: Line[];
  defaultDate: string;
  /** `restOn` is the new date for what is missing, or null when nothing more will come. */
  onConfirm: (r: { line_id: number; qty: number }[], restOn: string | null) => void;
}) {
  const [qty, setQty] = useState<Record<number, number>>({});
  const [coming, setComing] = useState(true);
  const [date, setDate] = useState(defaultDate);
  useEffect(() => {
    if (!open) return;
    setQty(Object.fromEntries(lines.map((l) => [l.id, l.qty])));
    setComing(true);
    setDate(defaultDate);
  }, [open, lines, defaultDate]);
  const missing = lines.reduce((s, l) => s + Math.max(0, l.qty - (qty[l.id] ?? 0)), 0);
  const total = Object.values(qty).reduce((s, n) => s + (n > 0 ? n : 0), 0);
  return (
    <Modal open={open} onClose={onClose} title={`Goods received note ${grnRef(lines[0]?.order_id ?? 0)}`} wide>
      <p className="mb-3 text-sm text-slate-500">Count what came in. Change a number if the supplier sent less. These amounts are added to stock now.</p>
      <ul className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
        {lines.map((l) => (
          <li key={l.id} className="flex items-center gap-3 px-3 py-2">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{l.parts.description ?? l.parts.code}</div>
              <div className="text-xs text-slate-500">
                {l.parts.code} · ordered {l.qty} {l.parts.unit}
              </div>
            </div>
            <input
              className="input w-20 text-right"
              type="number"
              min={0}
              value={qty[l.id] ?? 0}
              onChange={(e) => setQty((q) => ({ ...q, [l.id]: Math.max(0, Number(e.target.value)) }))}
              aria-label={`Arrived quantity of ${l.parts.code}`}
            />
          </li>
        ))}
      </ul>
      {missing > 0 && total > 0 && (
        <fieldset className="mt-4">
          <legend className="mb-2 text-sm font-medium">{missing === 1 ? "1 piece is missing. Will it still come?" : `${missing} pieces are missing. Will they still come?`}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {[
              { on: true, label: "Yes, keep it on order" },
              { on: false, label: "No, close the order" },
            ].map((c) => (
              <button
                key={c.label}
                type="button"
                aria-pressed={coming === c.on}
                onClick={() => setComing(c.on)}
                className={cn("rounded-lg border px-3 py-2.5 text-left text-sm font-medium transition-colors", coming === c.on ? "border-primary bg-primary/5" : "border-border hover:bg-muted")}
              >
                {c.label}
              </button>
            ))}
          </div>
          {coming && (
            <label className="mt-3 block text-sm">
              <span className="mb-1 block font-medium">New delivery date</span>
              <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
          )}
        </fieldset>
      )}
      <button
        className="btn-primary mt-4 w-full"
        disabled={busy || total <= 0 || (missing > 0 && coming && !date)}
        onClick={() => onConfirm(lines.map((l) => ({ line_id: l.id, qty: qty[l.id] ?? 0 })), missing > 0 && coming ? date : null)}
      >
        Add to stock
      </button>
    </Modal>
  );
}

function EditModal({
  open,
  onClose,
  busy,
  order: o,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  busy: boolean;
  order: OrderWithLines;
  onSave: (v: { title: string; supplier: number | null; ref: string; date: string; total: number | null; notes: string }) => void;
}) {
  const { suppliers } = useApp();
  const [v, setV] = useState({ title: "", supplier: "" as number | "", ref: "", date: "", total: "", notes: "" });
  useEffect(() => {
    if (open)
      setV({
        title: o.title,
        supplier: o.supplier_id ?? "",
        ref: o.supplier_ref ?? "",
        date: o.expected_on ?? "",
        total: o.quoted_total == null ? "" : String(o.quoted_total),
        notes: o.notes ?? "",
      });
  }, [open, o]);
  return (
    <Modal open={open} onClose={onClose} title={`Edit ${docRef(o)}`}>
      <label className="mb-3 block text-sm">
        <span className="mb-1 block font-medium">Short description</span>
        <input className="input" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} />
      </label>
      <label className="mb-3 block text-sm">
        <span className="mb-1 block font-medium">Supplier</span>
        <select className="input" value={v.supplier} onChange={(e) => setV({ ...v, supplier: e.target.value ? Number(e.target.value) : "" })}>
          <option value="">Not decided yet</option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <div className="mb-3 grid grid-cols-2 gap-3">
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Supplier ref</span>
          <input className="input" value={v.ref} onChange={(e) => setV({ ...v, ref: e.target.value })} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Expected delivery</span>
          <input className="input" type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} />
        </label>
      </div>
      <label className="mb-3 block text-sm">
        <span className="mb-1 block font-medium">Quoted total (RM)</span>
        <input className="input" type="number" min={0} step="0.01" value={v.total} onChange={(e) => setV({ ...v, total: e.target.value })} />
      </label>
      <label className="mb-4 block text-sm">
        <span className="mb-1 block font-medium">Note</span>
        <input className="input" value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} />
      </label>
      <button
        className="btn-primary w-full"
        disabled={busy || !v.title.trim()}
        onClick={() =>
          onSave({
            title: v.title,
            supplier: v.supplier === "" ? null : v.supplier,
            ref: v.ref,
            date: v.date,
            total: v.total === "" ? null : Number(v.total),
            notes: v.notes,
          })
        }
      >
        Save
      </button>
    </Modal>
  );
}
