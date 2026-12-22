"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Equal, Plus, Trash2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { DataTable } from "@/components/gustflow-table/DataTable";
import type { ColumnDef } from "@/components/gustflow-table/types";
import { Loading, TabHeader } from "@/components/planning/common";
import { docRef, fmtDay, fmtRM } from "@/lib/orders";
import { fairPrice, FRESH_MONTHS, KIND_LABEL, landed, latestBySupplier, verdict, type PartOrderLine, type PriceEntry } from "@/lib/prices";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Part } from "@/lib/types";
import { cn, errMsg } from "@/lib/utils";
import { AddPriceModal, type PriceDraft } from "./AddPriceModal";
import { EstimateChip } from "./PartHeader";
import { PriceChart } from "./PriceChart";

const KIND_STYLE = {
  paid: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  quote: "bg-amber-100 text-amber-800 ring-amber-200",
  list: "bg-slate-100 text-slate-600 ring-slate-200",
};

export function PriceTab({
  part,
  entries,
  orders,
  missing,
  reload,
  say,
}: {
  part: Part;
  entries: PriceEntry[] | null;
  orders: PartOrderLine[] | null;
  missing: boolean;
  reload: () => void;
  say: (msg: string, ok: boolean) => void;
}) {
  const { can, suppliers } = useApp();
  const [draft, setDraft] = useState<PriceDraft | null>(null);
  const editable = can("buyer", "admin") && !missing;
  const names = useMemo(() => new Map(suppliers.map((s) => [s.id, s.name])), [suppliers]);
  const supplierName = (id: number | null) => (id == null ? "No supplier" : (names.get(id) ?? "—"));

  if (!entries || !orders) return <Loading />;

  const qty = Math.max(1, part.restock_qty);
  const fair = fairPrice({
    entries,
    reference: part.unit_price,
    referenceEstimated: !!part.price_estimated,
    supplierShipping: suppliers.find((s) => s.id === part.supplier_id)?.shipping_cost ?? null,
    qty,
  });
  const paid = entries.filter((e) => e.kind === "paid");
  const last = paid[0];
  const before = paid[1];
  const others = last ? [...latestBySupplier(entries).values()].filter((e) => e.supplierId !== last.supplierId) : [];
  const other = others.sort((a, b) => a.unit - b.unit)[0];
  const priced = new Set(entries.map((e) => e.orderId));
  const unpriced = orders.filter((l) => l.purchase_orders.ordered_at && l.purchase_orders.status !== "cancelled" && !priced.has(l.order_id));

  async function remove(e: PriceEntry) {
    if (!confirm(`Remove the price ${fmtRM(e.unit)} from ${supplierName(e.supplierId)}?`)) return;
    const { error } = await supabaseBrowser().from("part_prices").delete().eq("id", e.id!);
    say(error ? errMsg(error) : "Price removed", !error);
    reload();
  }

  return (
    <>
      <TabHeader title="Price history" line="What this part has cost, and whether a new price is a good one.">
        <p>
          <strong>Paid</strong> is what an order really cost. <strong>Quote</strong> is what a supplier offered, and <strong>List price</strong> is what a shop shows on its website.
        </p>
        <p>
          The <strong>suggested price</strong> takes the newest price from each supplier in the last {FRESH_MONTHS} months, picks the middle one, and adds each part&apos;s share of the shipping. The more suppliers
          you record, the closer it gets to the market.
        </p>
        <p>It does not include exchange rates, tax or rush fees.</p>
        <p>When an order holds only this part, its price is worked out from the order&apos;s total, which may include shipping. For other orders, add the price yourself.</p>
      </TabHeader>

      <div className="grid gap-6 lg:grid-cols-2">
        <Suggested fair={fair} part={part} qty={qty} />
        <CheckPrice fair={fair} last={last} qty={qty} supplierName={supplierName} onSave={editable ? setDraft : undefined} />
      </div>

      {last && (before || other) && (
        <div className="mt-5 space-y-2 border-t border-border pt-4 text-sm">
          {before && (
            <Compare now={last.unit} then={before.unit}>
              Last bought for {fmtRM(last.unit)} each, {fmtDay(last.date)}. The time before was {fmtRM(before.unit)}
              {before.supplierId === last.supplierId ? " from the same supplier" : ` from ${supplierName(before.supplierId)}`}.
            </Compare>
          )}
          {other && (
            <Compare now={other.unit} then={last.unit}>
              {supplierName(other.supplierId)} asks {fmtRM(other.unit)} each ({KIND_LABEL[other.kind].toLowerCase()}, {fmtDay(other.date)}), against the {fmtRM(last.unit)} last paid to {supplierName(last.supplierId)}, before shipping.
            </Compare>
          )}
        </div>
      )}

      {entries.length > 1 && (
        <div className="mt-6 border-t border-border pt-5">
          <PriceChart entries={entries} supplierName={supplierName} />
        </div>
      )}

      {editable && unpriced.length > 0 && (
        <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-border pt-4 text-sm">
          <span className="text-muted-foreground">Orders with no price for this part yet:</span>
          {unpriced.slice(0, 5).map((l) => (
            <button
              key={l.id}
              className="btn-secondary px-2.5 py-1"
              onClick={() => setDraft({ kind: "paid", supplierId: l.purchase_orders.supplier_id, qty: l.received_qty || l.qty, date: l.purchase_orders.ordered_at!.slice(0, 10), orderId: l.order_id })}
            >
              <Plus className="size-3.5" /> {docRef(l.purchase_orders)}
            </button>
          ))}
        </div>
      )}

      <div className="mt-6">
        <DataTable
          columns={columns(orders, supplierName, editable ? remove : undefined)}
          data={entries.map((e) => ({ id: e.key, date: e.date, kind: KIND_LABEL[e.kind], supplier: supplierName(e.supplierId), unit: e.unit, qty: e.qty, shipping: e.shipping, total: landed(e.unit, e.shipping, e.qty), note: e.note ?? "", entry: e }))}
          viewId="dlmi-part-prices"
          canChangeType={false}
          noTotals
          paginated={entries.length > 25}
          pageSize={25}
          exportable={`${part.code}-prices`}
          leading={
            editable && (
              <button className="btn-secondary mb-2" onClick={() => setDraft({ supplierId: part.supplier_id })}>
                <Plus className="size-4" /> Add price
              </button>
            )
          }
          emptyState={
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium">No prices recorded yet</p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
                {missing ? "Saving prices needs database update 0017. An admin can run it in Supabase." : "Add what you paid or were quoted, and the history builds up from there."}
              </p>
            </div>
          }
        />
      </div>
      <AddPriceModal
        part={part}
        draft={draft}
        onClose={() => setDraft(null)}
        onSaved={(m) => {
          say(m, true);
          reload();
        }}
      />
    </>
  );
}

/** The suggested price and what it is made of. */
function Suggested({ fair, part, qty }: { fair: ReturnType<typeof fairPrice>; part: Part; qty: number }) {
  if (!fair)
    return (
      <div>
        <h3 className="text-sm font-medium">Suggested price</h3>
        <p className="mt-1 text-sm text-muted-foreground">There is no price for this part yet, so there is nothing to base a suggestion on.</p>
      </div>
    );
  return (
    <div>
      <h3 className="flex items-center gap-1.5 text-sm font-medium">
        Suggested price {fair.estimated && <EstimateChip />}
      </h3>
      <div className="mt-1 text-3xl font-semibold tabular-nums">
        {fmtRM(fair.total)} <span className="text-sm font-normal text-muted-foreground">each</span>
      </div>
      {fair.low !== fair.high && (
        <p className="text-sm text-muted-foreground tabular-nums">
          {fmtRM(fair.low)} to {fmtRM(fair.high)} between suppliers
        </p>
      )}
      <dl className="mt-3 max-w-md divide-y divide-border text-sm">
        <Factor
          label="Part"
          hint={fair.basis === "prices" ? (fair.suppliers === 1 ? "Newest price, 1 supplier" : `Middle of ${fair.suppliers} suppliers`) : part.price_estimated ? "Estimated, not from a seller" : "Price in Settings"}
          value={fmtRM(fair.base)}
        />
        <Factor
          label="Shipping"
          hint={fair.shipping == null ? "Not known, so not included" : `${fmtRM(fair.shipping)} shared by ${qty} ${part.unit}`}
          value={fair.shipping == null ? "—" : `+ ${fmtRM(fair.shippingEach)}`}
        />
      </dl>
    </div>
  );
}

function Factor({ label, hint, value }: { label: string; hint: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt>
        {label} <span className="ml-1 text-xs text-muted-foreground">{hint}</span>
      </dt>
      <dd className="font-medium whitespace-nowrap tabular-nums">{value}</dd>
    </div>
  );
}

/** Type in a new quote and see at once how it compares. */
function CheckPrice({
  fair,
  last,
  qty: usual,
  supplierName,
  onSave,
}: {
  fair: ReturnType<typeof fairPrice>;
  last?: PriceEntry;
  qty: number;
  supplierName: (id: number | null) => string;
  onSave?: (d: PriceDraft) => void;
}) {
  const [v, setV] = useState({ unit: "", qty: String(usual), shipping: "" });
  const unit = Number(v.unit);
  const qty = Math.max(1, Math.floor(Number(v.qty)) || 1);
  const shipping = v.shipping === "" ? null : Math.max(0, Number(v.shipping));
  // like with like: shipping only counts when both sides know it
  const withShipping = shipping != null && fair?.shipping != null;
  const mine = withShipping ? landed(unit, shipping, qty) : unit;
  const market = fair ? (withShipping ? landed(fair.base, fair.shipping, qty) : fair.base) : null;
  return (
    <div className="lg:border-l lg:border-border lg:pl-6">
      <h3 className="text-sm font-medium">Is a new price worth it?</h3>
      <p className="mt-1 text-sm text-muted-foreground">Type in a quote to compare it.</p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <label>
          <span className="label">Price each (RM)</span>
          <input className="input" type="number" min={0} step="0.01" value={v.unit} onChange={(e) => setV({ ...v, unit: e.target.value })} />
        </label>
        <label>
          <span className="label">Quantity</span>
          <input className="input" type="number" min={1} value={v.qty} onChange={(e) => setV({ ...v, qty: e.target.value })} />
        </label>
        <label>
          <span className="label">Shipping (RM)</span>
          <input className="input" type="number" min={0} step="0.01" value={v.shipping} onChange={(e) => setV({ ...v, shipping: e.target.value })} />
        </label>
      </div>
      {unit > 0 && (
        <div className="mt-3 space-y-2 text-sm" aria-live="polite">
          {shipping != null && <p>{fmtRM(landed(unit, shipping, qty))} each once shipping is added.</p>}
          {last && (
            <Compare now={unit} then={last.unit}>
              against the {fmtRM(last.unit)} last paid to {supplierName(last.supplierId)}
            </Compare>
          )}
          {market != null && (
            <Compare now={mine} then={market}>
              against the suggested {fmtRM(market)}{withShipping ? ", both with shipping" : " before shipping"}{fair?.estimated ? ", which is only an estimate" : ""}
            </Compare>
          )}
          {!last && market == null && <p className="text-muted-foreground">There is no earlier price to compare with.</p>}
          {onSave && (
            <button className="btn-secondary" onClick={() => onSave({ kind: "quote", unit: v.unit, qty, shipping: v.shipping })}>
              <Plus className="size-4" /> Save this quote
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** "12% cheaper" with an arrow, then what it is compared to. */
function Compare({ now, then, children }: { now: number; then: number; children: React.ReactNode }) {
  const r = verdict(now, then);
  const Icon = r.word === "cheaper" ? ArrowDown : r.word === "more expensive" ? ArrowUp : Equal;
  const pct = Math.abs(r.pct) >= 10 ? Math.round(Math.abs(r.pct)) : Math.round(Math.abs(r.pct) * 10) / 10;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className={cn("chip", { green: "bg-emerald-100 text-emerald-800 ring-emerald-200", red: "bg-red-100 text-red-800 ring-red-200", slate: "bg-slate-100 text-slate-600 ring-slate-200" }[r.tone])}>
        <Icon className="size-3" />
        {r.word === "about the same" ? "About the same" : `${pct}% ${r.word}`}
      </span>
      <span className="min-w-0 text-muted-foreground">{children}</span>
    </div>
  );
}

function columns(orders: PartOrderLine[], supplierName: (id: number | null) => string, onRemove?: (e: PriceEntry) => void): ColumnDef[] {
  const entry = (row: Record<string, unknown>) => row.entry as PriceEntry;
  const orderOf = new Map(orders.map((l) => [l.order_id, l.purchase_orders]));
  const cols: ColumnDef[] = [
    { key: "date", label: "Date", type: "date", sortable: true, width: 130, renderCell: (v) => fmtDay(v as string) },
    {
      key: "kind",
      label: "Kind",
      type: "select",
      options: Object.values(KIND_LABEL).map((l) => ({ value: l, label: l })),
      sortable: true,
      width: 120,
      renderCell: (v, row) => <span className={cn("chip", KIND_STYLE[entry(row).kind])}>{String(v)}</span>,
    },
    { key: "supplier", label: "Supplier", type: "text", sortable: true, grow: true, width: 200 },
    { key: "unit", label: "Price each", type: "number", sortable: true, align: "center", width: 130, renderCell: (v) => fmtRM(v as number) },
    { key: "qty", label: "Qty", type: "number", sortable: true, align: "center", width: 80 },
    { key: "shipping", label: "Shipping", type: "number", sortable: true, align: "center", width: 150, help: "For the whole delivery. A dash means it was not recorded.", renderCell: (v) => fmtRM(v as number | null) },
    { key: "total", label: "With shipping", type: "number", sortable: true, align: "center", width: 180, help: "Price each plus its share of the shipping.", renderCell: (v, row) => (entry(row).shipping == null ? "—" : fmtRM(v as number)) },
    {
      key: "note",
      label: "From",
      type: "text",
      sortable: true,
      width: 220,
      renderCell: (v, row) => {
        const o = orderOf.get(entry(row).orderId ?? -1);
        return (
          <span className="flex min-w-0 items-center gap-1.5">
            {o && (
              <Link href={`/purchasing/orders/${o.id}`} className="font-mono text-xs font-semibold whitespace-nowrap text-brand-600 hover:underline">
                {docRef(o)}
              </Link>
            )}
            <span className="truncate text-muted-foreground">{v ? String(v) : o ? "" : "—"}</span>
          </span>
        );
      },
    },
  ];
  if (onRemove)
    cols.push({
      key: "remove",
      label: "",
      type: "text",
      sortable: false,
      filterable: false,
      width: 60,
      renderCell: (_v, row) =>
        entry(row).id == null ? null : (
          <button className="rounded-lg p-0.5 text-slate-400 hover:bg-slate-100 hover:text-red-600" onClick={() => onRemove(entry(row))} aria-label={`Remove price from ${supplierName(entry(row).supplierId)}`}>
            <Trash2 className="size-4" />
          </button>
        ),
    });
  return cols;
}
