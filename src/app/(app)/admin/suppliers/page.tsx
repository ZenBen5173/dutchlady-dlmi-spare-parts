"use client";
import { useState } from "react";
import { Loader2, Pencil, Plus, Truck } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Empty, Modal, PageHeader, Toast } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Supplier } from "@/lib/types";
import { errMsg } from "@/lib/utils";

const BLANK: Partial<Supplier> = { name: "", contact_name: "", phone: "", email: "", lead_time_days: 14, notes: "" };

export default function SuppliersPage() {
  const { can, suppliers, reloadLookups } = useApp();
  const [edit, setEdit] = useState<Partial<Supplier> | null>(null);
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
        subtitle="Contacts and lead times used for reorder suggestions"
        actions={
          <button className="btn-primary" onClick={() => setEdit(BLANK)}>
            <Plus className="size-4" /> Add supplier
          </button>
        }
      />
      {suppliers.length === 0 ? (
        <Empty icon={Truck} title="No suppliers yet" text="Add Tetra Pak and local suppliers, then link them to parts on each part's page." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {suppliers.map((s) => (
            <div key={s.id} className="card p-4">
              <div className="flex items-start justify-between">
                <div className="font-semibold">{s.name}</div>
                <button className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" onClick={() => setEdit(s)} aria-label="Edit">
                  <Pencil className="size-4" />
                </button>
              </div>
              <div className="mt-1 space-y-0.5 text-sm text-slate-600">
                {s.contact_name && <div>{s.contact_name}</div>}
                {s.phone && <div>{s.phone}</div>}
                {s.email && <div>{s.email}</div>}
                <div className="text-slate-500">Lead time {s.lead_time_days} days</div>
                {s.notes && <div className="text-xs text-slate-400">{s.notes}</div>}
              </div>
            </div>
          ))}
        </div>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Edit supplier" : "Add supplier"}>
        {edit && (
          <form onSubmit={save} className="space-y-3">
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
