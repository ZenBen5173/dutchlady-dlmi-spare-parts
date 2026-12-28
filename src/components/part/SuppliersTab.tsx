"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { PhoneCard } from "@/components/PhoneCard";
import { DataTable } from "@/components/gustflow-table/DataTable";
import type { ColumnDef } from "@/components/gustflow-table/types";
import { Loading, TabHeader } from "@/components/planning/common";
import { fmtDay, fmtRM } from "@/lib/orders";
import { cheapest, KIND_LABEL, landed, latestBySupplier, type PriceEntry } from "@/lib/prices";
import { sameSpec } from "@/lib/sameSpec";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Part } from "@/lib/types";
import { usePhone } from "@/lib/usePhone";
import { AddPriceModal, type PriceDraft } from "./AddPriceModal";
import { EstimateChip } from "./PartHeader";

type Row = Record<string, unknown> & { id: string; main: boolean; estimated: boolean; cheapest: boolean; twin: Part | null };

/** Who sells this same part. The main supplier first, then everyone a price was recorded from, then other makers' versions already in the store. */
export function SuppliersTab({ part, entries, missing, reload, say }: { part: Part; entries: PriceEntry[] | null; missing: boolean; reload: () => void; say: (msg: string, ok: boolean) => void }) {
  const { can, suppliers } = useApp();
  const [twins, setTwins] = useState<Part[] | null>(null);
  const [draft, setDraft] = useState<PriceDraft | null>(null);
  const editable = can("buyer", "admin") && !missing;
  const phone = usePhone();
  // which supplier is cheapest depends on how many are bought, so use the number Planning says to order
  const [planned, setPlanned] = useState<number | null | undefined>(undefined);

  const { id, standard } = part;
  useEffect(() => {
    if (!standard) return setTwins([]);
    let alive = true;
    supabaseBrowser()
      .from("parts")
      .select("*")
      .eq("active", true)
      .eq("standard", standard)
      .neq("id", id)
      .then(({ data }) => alive && setTwins((data as Part[]) ?? []));
    return () => {
      alive = false;
    };
  }, [id, standard]);

  useEffect(() => {
    let alive = true;
    supabaseBrowser()
      .from("reorder_suggestions")
      .select("suggested_order_qty")
      .eq("part_id", id)
      .maybeSingle()
      .then(({ data }) => alive && setPlanned(data?.suggested_order_qty ?? null));
    return () => {
      alive = false;
    };
  }, [id, part.qty_on_hand]);

  if (!entries || !twins || planned === undefined) return <Loading />;

  const qty = Math.max(1, planned ?? part.restock_qty);
  const newest = latestBySupplier(entries);
  const byId = new Map(suppliers.map((s) => [s.id, s]));
  const ids = [...new Set([...(part.supplier_id != null ? [part.supplier_id] : []), ...newest.keys()])];
  const rows: Row[] = ids.map((sid) => {
    const s = byId.get(sid);
    const e = newest.get(sid);
    const main = sid === part.supplier_id;
    // with no recorded price, the main supplier shows the part's own price, marked when it is a guess
    const unit = e?.unit ?? (main && part.unit_price != null ? Number(part.unit_price) : null);
    // a price worked out from an order's total may hold the shipping already, so none is added to it
    const shipping = e && e.id == null ? null : e?.shipping ?? (s?.shipping_cost ? Number(s.shipping_cost) : null);
    return {
      id: `s${sid}`,
      supplier: s?.name ?? "—",
      maker: part.brand ?? "",
      unit,
      shipping,
      total: unit == null || shipping == null ? null : landed(unit, shipping, qty),
      lead: main ? (part.lead_time_days ?? s?.lead_time_days ?? null) : (s?.lead_time_days ?? null),
      seen: e ? `${KIND_LABEL[e.kind]}, ${fmtDay(e.date)}` : "",
      contact: [s?.contact_name, s?.phone, s?.email].filter(Boolean).join(", "),
      main,
      estimated: !e && !!part.price_estimated,
      cheapest: false,
      twin: null,
    };
  });
  for (const t of twins.filter((t) => sameSpec(part, t))) {
    const s = byId.get(t.supplier_id ?? -1);
    const shipping = s?.shipping_cost ? Number(s.shipping_cost) : null;
    const unit = t.unit_price == null ? null : Number(t.unit_price);
    rows.push({
      id: `t${t.id}`,
      supplier: s?.name ?? "No supplier",
      maker: t.brand ?? "",
      unit,
      shipping,
      total: unit == null || shipping == null ? null : landed(unit, shipping, qty),
      lead: t.lead_time_days ?? s?.lead_time_days ?? null,
      seen: "",
      contact: [s?.contact_name, s?.phone, s?.email].filter(Boolean).join(", "),
      main: false,
      estimated: !!t.price_estimated,
      cheapest: false,
      twin: t,
    });
  }
  // a guess can be neither the cheapest nor beaten
  const real = rows.filter((r) => !r.estimated);
  const best = cheapest(real as unknown as { unit: number | null; total: number | null }[]);
  if (best >= 0) real[best].cheapest = true;
  // on a phone only the first card is seen at once, so the cheapest goes first
  const shown = phone ? [...rows].sort((a, b) => Number(b.cheapest) - Number(a.cheapest)) : rows;

  return (
    <>
      <TabHeader title="Suppliers" line="Who sells this same part, in the same size and spec.">
        <p>
          <strong>Main</strong> is the supplier used for restock orders. You can change it in Settings.
        </p>
        <p>Others appear here once you save a price from them.</p>
        <p>
          <strong>In store as</strong> means the same item is already kept under another number. It only shows when the type, standard, size and material all match.
        </p>
      </TabHeader>
      {part.sourcing === "oem_only" && rows.length > 1 && (
        <p className="mb-3 text-sm text-amber-800">This part is set to original maker only. Ask engineering before you buy another make.</p>
      )}
      <DataTable
        columns={columns(qty, part.unit)}
        data={shown}
        viewId="dlmi-part-suppliers"
        phoneCard={(row) => <SupplierCard row={row as Row} qty={qty} unit={part.unit} />}
        canChangeType={false}
        noTotals
        exportable={`${part.code}-suppliers`}
        leading={
          editable && (
            <button className="btn-secondary mb-2" onClick={() => setDraft({})}>
              <Plus className="size-4" /> Add supplier price
            </button>
          )
        }
        emptyState={
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium">No supplier yet</p>
            <p className="mt-1 text-sm text-muted-foreground">Choose the main supplier in Settings.</p>
          </div>
        }
      />
      {missing && <p className="mt-3 text-sm text-muted-foreground">Adding more suppliers needs database update 0017. An admin can run it in Supabase.</p>}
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

/** A supplier on a phone: what the whole order costs, delivery included, before anything else. */
function SupplierCard({ row: r, qty, unit }: { row: Row; qty: number; unit: string }) {
  const [each, shipping, lead] = [r.unit, r.shipping, r.lead] as (number | null)[];
  return (
    <PhoneCard
      best={r.cheapest}
      facts={[
        ["Price each", <span key="p">{fmtRM(each)} {each != null && r.estimated && <EstimateChip />}</span>],
        ["Shipping", shipping == null ? "Not known" : fmtRM(shipping)],
        ["Lead time", lead == null ? "—" : `${lead} days`],
        ["Price from", String(r.seen || "—")],
      ]}
      more={[
        ["Maker", String(r.maker || "—")],
        ["Contact", String(r.contact || "—")],
      ]}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 font-medium">{String(r.supplier)}</p>
        {r.cheapest ? <span className="chip bg-emerald-100 text-emerald-800 ring-emerald-200">Cheapest</span> : r.main ? <span className="chip bg-brand-50 text-brand-700 ring-brand-200">Main</span> : null}
      </div>
      {r.twin && (
        <Link href={`/parts/${r.twin.id}`} className="text-sm text-brand-600 hover:underline">
          In store as {r.twin.code}
        </Link>
      )}
      <p className="mt-2 figure-sm">{each == null ? "No price yet" : fmtRM(each * qty + (shipping ?? 0))}</p>
      {each != null && (
        <p className="text-sm text-muted-foreground">
          for {qty} {unit}, {shipping == null ? "shipping not included" : "with shipping"}
        </p>
      )}
    </PhoneCard>
  );
}

const columns = (qty: number, unit: string): ColumnDef[] => [
  {
    key: "supplier",
    label: "Supplier",
    type: "text",
    sortable: true,
    grow: true,
    width: 260,
    renderCell: (v, row) => {
      const r = row as Row;
      return (
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate font-medium">{String(v)}</span>
          {r.main && <span className="chip bg-brand-50 text-brand-700 ring-brand-200">Main</span>}
          {r.cheapest && <span className="chip bg-emerald-100 text-emerald-800 ring-emerald-200">Cheapest</span>}
          {r.twin && (
            <Link href={`/parts/${r.twin.id}`} className="truncate text-xs text-brand-600 hover:underline">
              In store as {r.twin.code}
            </Link>
          )}
        </span>
      );
    },
  },
  { key: "maker", label: "Maker", type: "text", sortable: true, width: 100, renderCell: (v) => (v ? String(v) : "—") },
  {
    key: "unit",
    label: "Price each",
    type: "number",
    sortable: true,
    align: "center",
    width: 160,
    renderCell: (v, row) => (
      <span className="flex w-full items-center justify-center gap-1.5 whitespace-nowrap">
        {fmtRM(v as number | null)}
        {v != null && (row as Row).estimated && <EstimateChip />}
      </span>
    ),
  },
  { key: "shipping", label: "Shipping", type: "number", sortable: true, align: "center", width: 150, help: "For one delivery. A dash means it is not known.", renderCell: (v) => fmtRM(v as number | null) },
  { key: "total", label: "With shipping", type: "number", sortable: true, align: "center", width: 180, help: `Price each plus its share of the shipping, for the ${qty} ${unit} that Planning suggests.`, renderCell: (v) => fmtRM(v as number | null) },
  { key: "lead", label: "Lead time", type: "number", sortable: true, align: "center", width: 130, renderCell: (v) => (v == null ? "—" : `${v} days`) },
  { key: "seen", label: "Price from", type: "text", sortable: true, width: 170, renderCell: (v) => (v ? String(v) : "—") },
  { key: "contact", label: "Contact", type: "text", sortable: true, width: 220, renderCell: (v) => (v ? String(v) : "—") },
];
