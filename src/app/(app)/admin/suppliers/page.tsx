"use client";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { Loader2, Medal, Plus, Truck } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { LogoField } from "@/components/suppliers/LogoField";
import { Scorecard } from "@/components/suppliers/Scorecard";
import { SupplierLogo } from "@/components/suppliers/SupplierLogo";
import { DataTable } from "@/components/gustflow-table/DataTable";
import type { CatalogueDef, ColumnDef } from "@/components/gustflow-table/types";
import { Empty, Modal, PageHeader, PartImage, Toast } from "@/components/ui";
import { UnderlineTabs } from "@/components/ui/underline-tabs";
import { supabaseBrowser } from "@/lib/supabase/client";
import { switchTab } from "@/lib/switchTab";
import type { Supplier } from "@/lib/types";
import { cn, errMsg } from "@/lib/utils";

const BLANK: Partial<Supplier> = { name: "", contact_name: "", phone: "", email: "", lead_time_days: 14, shipping_cost: 0, notes: "" };
const TABS = [
  { id: "list", label: "Suppliers", icon: Truck },
  { id: "scorecard", label: "Scorecard", icon: Medal },
] as const;

type Row = Record<string, unknown> & { id: string; name: string; parts: number | null; supplier: Supplier; photos: string[] };

const fixed = { filterable: false, sortable: true } as const;
const COLUMNS: ColumnDef[] = [
  {
    ...fixed, sortable: false, key: "logo", label: "Logo", type: "text", width: 90,
    renderCell: (_, row) => <SupplierLogo name={(row as Row).name} path={(row as Row).supplier.logo_path} className="h-7 w-14 rounded-md text-sm" />,
  },
  { ...fixed, key: "name", label: "Supplier", type: "title", width: 260, grow: true, icon: "factory" },
  { ...fixed, key: "parts", label: "Parts", type: "number", width: 100, icon: "package" },
  { ...fixed, key: "lead", label: "Lead time", type: "number", width: 130, icon: "clock", renderCell: (v) => `${v} days` },
  { ...fixed, key: "contact", label: "Contact", type: "text", width: 160, icon: "circle-user" },
  { ...fixed, key: "phone", label: "Phone", type: "phone", width: 150 },
  { ...fixed, key: "email", label: "Email", type: "email", width: 200 },
  { ...fixed, key: "notes", label: "Notes", type: "text", width: 240, icon: "file-text" },
];

/** The supplier's logo. Without one, the card shows parts they supply, or their first letter. */
function Cover({ row }: { row: Row }) {
  if (row.supplier.logo_path) return <SupplierLogo name={row.supplier.name} path={row.supplier.logo_path} className="size-full rounded-none p-6 text-4xl ring-0" />;
  if (!row.photos.length)
    return (
      <span aria-hidden className="grid size-full place-items-center bg-[var(--indigo-3)] font-display text-4xl font-semibold text-[var(--indigo-11)]">
        {row.supplier.name.charAt(0).toUpperCase()}
      </span>
    );
  return (
    <span className={cn("grid size-full gap-px transition-transform duration-500 ease-out group-hover/card:scale-[1.04]", row.photos.length === 4 ? "grid-cols-2 grid-rows-2" : "grid-cols-1")}>
      {(row.photos.length === 4 ? row.photos : row.photos.slice(0, 1)).map((p) => (
        <PartImage key={p} path={p} className="size-full min-h-0 rounded-none ring-0" />
      ))}
    </span>
  );
}
const CATALOGUE: CatalogueDef = {
  cover: (row) => <Cover row={row as Row} />,
  fields: ["contact", "phone", "email"],
  chips: (row) => [
    { label: `${row.lead} days lead time` },
    ...(row.parts === null ? [] : [{ label: `${(row.parts as number).toLocaleString()} part${row.parts === 1 ? "" : "s"}`, tone: "ok" as const }]),
  ],
};

/** How many active parts each supplier has, and up to four of their photos. */
async function loadSupplied(ids: number[]) {
  const sb = supabaseBrowser();
  return new Map(
    await Promise.all(
      ids.map(async (id) => {
        const { data, count } = await sb
          .from("parts")
          .select("image_path", { count: "exact" })
          .eq("supplier_id", id)
          .eq("active", true)
          .order("image_path", { nullsFirst: false })
          .limit(4);
        return [id, { count, photos: (data ?? []).map((p) => p.image_path as string | null).filter((x): x is string => !!x) }] as const;
      }),
    ),
  );
}

export default function SuppliersPage() {
  return (
    <Suspense>
      <Suppliers />
    </Suspense>
  );
}

function Suppliers() {
  const tab = useSearchParams().get("tab") === "scorecard" ? "scorecard" : "list";
  const { can, suppliers, reloadLookups } = useApp();
  const [edit, setEdit] = useState<Partial<Supplier> | null>(null);
  const [supplied, setSupplied] = useState<Awaited<ReturnType<typeof loadSupplied>>>(new Map());
  useEffect(() => {
    loadSupplied(suppliers.map((s) => s.id)).then(setSupplied);
  }, [suppliers]);
  const rows: Row[] = useMemo(
    () =>
      suppliers.map((s) => ({
        id: String(s.id),
        supplier: s,
        name: s.name,
        logo: s.logo_path ? "Yes" : "No",
        parts: supplied.get(s.id)?.count ?? null,
        photos: supplied.get(s.id)?.photos ?? [],
        lead: s.lead_time_days,
        contact: s.contact_name ?? "",
        phone: s.phone ?? "",
        email: s.email ?? "",
        notes: s.notes ?? "",
      }))
      // most parts first; the table keeps this order until someone picks a sort
      .sort((a, b) => (b.parts ?? -1) - (a.parts ?? -1) || a.name.localeCompare(b.name)),
    [suppliers, supplied],
  );
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);

  if (!can("admin", "buyer")) return <Empty title="Buyers and admins only" />;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!edit) return;
    setBusy(true);
    const sb = supabaseBrowser();
    const body = {
      name: edit.name,
      contact_name: edit.contact_name || null,
      phone: edit.phone || null,
      email: edit.email || null,
      lead_time_days: edit.lead_time_days ?? 14,
      shipping_cost: edit.shipping_cost ?? 0,
      notes: edit.notes || null,
    };
    const { error } = edit.id ? await sb.from("suppliers").update(body).eq("id", edit.id) : await sb.from("suppliers").insert(body);
    setBusy(false);
    setToast(error ? { msg: errMsg(error), ok: false } : { msg: "Supplier saved", ok: true });
    if (!error) {
      setEdit(null);
      reloadLookups();
    }
  }

  return (
    <div>
      <PageHeader
        title="Suppliers"
        actions={
          tab === "list" && (
            <button className="btn-primary" onClick={() => setEdit(BLANK)}>
              <Plus className="size-4" /> Add supplier
            </button>
          )
        }
      />
      <UnderlineTabs label="Suppliers" tabs={[...TABS]} value={tab} onChange={(t) => switchTab(`/admin/suppliers?tab=${t}`)} />
      {tab === "scorecard" ? (
        <Scorecard />
      ) : suppliers.length === 0 ? (
        <Empty icon={Truck} title="No suppliers yet" />
      ) : (
        <DataTable
          columns={COLUMNS}
          data={rows}
          viewId="dlmi-suppliers"
          titleKey="name"
          catalogue={CATALOGUE}
          onRowClick={(row) => setEdit((row as Row).supplier)}
          noTotals
          canChangeType={false}
          exportable="dlmi-suppliers"
        />
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Edit supplier" : "Add supplier"}>
        {edit && (
          <form onSubmit={save} className="space-y-3">
            {can("admin") && edit.id && edit.logo_path !== undefined && (
              <LogoField
                supplier={edit as Supplier}
                onChange={(logo_path) => {
                  setEdit((e) => (e ? { ...e, logo_path } : e));
                  reloadLookups();
                }}
                onError={(msg) => setToast({ msg, ok: false })}
              />
            )}
            {(
              [
                ["name", "Name", true],
                ["contact_name", "Contact person"],
                ["phone", "Phone"],
                ["email", "Email"],
              ] as const
            ).map(([k, label, req]) => (
              <div key={k}>
                <label className="label">{label}</label>
                <input className="input" required={!!req} value={(edit[k] as string) ?? ""} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} />
              </div>
            ))}
            <div>
              <label className="label">Lead time (days)</label>
              <input className="input" type="number" value={edit.lead_time_days ?? 14} onChange={(e) => setEdit({ ...edit, lead_time_days: Number(e.target.value) })} />
            </div>
            <div>
              <label className="label">Delivery cost (RM)</label>
              <input className="input" type="number" min={0} step="0.01" placeholder="Not known" value={edit.shipping_cost || ""} onChange={(e) => setEdit({ ...edit, shipping_cost: Number(e.target.value) })} />
            </div>
            <div>
              <label className="label">Notes (holidays, minimum order…)</label>
              <textarea className="input" rows={2} value={edit.notes ?? ""} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} />
            </div>
            <button className="btn-primary w-full" disabled={busy}>
              {busy && <Loader2 className="size-4 animate-spin" />} Save
            </button>
          </form>
        )}
      </Modal>
      <Toast msg={toast?.msg ?? null} kind={toast?.ok === false ? "err" : "ok"} onDone={() => setToast(null)} />
    </div>
  );
}
