"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { Modal } from "@/components/ui";
import { isoInDays, orderRef } from "@/lib/orders";
import { KIND_LABEL, type PriceKind } from "@/lib/prices";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Part } from "@/lib/types";
import { errMsg } from "@/lib/utils";

export interface PriceDraft {
  kind?: PriceKind;
  supplierId?: number | null;
  unit?: string;
  qty?: number;
  shipping?: string;
  date?: string;
  orderId?: number | null;
}

/** Saves one price of a part: what was paid, what a supplier quoted, or what a shop lists. */
export function AddPriceModal({ part, draft, onClose, onSaved }: { part: Part; draft: PriceDraft | null; onClose: () => void; onSaved: (msg: string) => void }) {
  const { suppliers } = useApp();
  const [v, setV] = useState({ kind: "quote" as PriceKind, supplier: "" as number | "", unit: "", qty: "1", shipping: "", date: "", note: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!draft) return;
    setError(null);
    setV({
      kind: draft.kind ?? "quote",
      supplier: draft.supplierId ?? "",
      unit: draft.unit ?? "",
      qty: String(draft.qty ?? Math.max(1, part.restock_qty)),
      shipping: draft.shipping ?? "",
      date: draft.date ?? isoInDays(0),
      note: "",
    });
  }, [draft, part.restock_qty]);

  const valid = v.supplier !== "" && Number(v.unit) > 0 && Number.isInteger(Number(v.qty)) && Number(v.qty) > 0 && Number(v.shipping || 0) >= 0 && !!v.date;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    const { error } = await supabaseBrowser().from("part_prices").insert({
      part_id: part.id,
      supplier_id: v.supplier,
      kind: v.kind,
      unit_price: Number(v.unit),
      qty: Number(v.qty),
      shipping_total: v.shipping === "" ? null : Number(v.shipping),
      priced_on: v.date,
      order_id: draft?.orderId ?? null,
      note: v.note.trim() || null,
    });
    setBusy(false);
    if (error) return setError(errMsg(error));
    onSaved("Price saved");
    onClose();
  }

  return (
    <Modal open={!!draft} onClose={onClose} title={draft?.orderId ? `Price paid on ${orderRef(draft.orderId)}` : "Add a price"}>
      <form onSubmit={save} className="grid grid-cols-2 gap-3">
        <label className="col-span-2">
          <span className="label">Supplier</span>
          <select className="input" value={v.supplier} onChange={(e) => setV({ ...v, supplier: e.target.value ? Number(e.target.value) : "" })}>
            <option value="">Choose a supplier</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">Kind of price</span>
          <select className="input" value={v.kind} disabled={!!draft?.orderId} onChange={(e) => setV({ ...v, kind: e.target.value as PriceKind })}>
            {Object.entries(KIND_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">Date</span>
          <input className="input" type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} />
        </label>
        <label>
          <span className="label">Price each (RM)</span>
          <input className="input" type="number" min={0.01} step="0.01" value={v.unit} onChange={(e) => setV({ ...v, unit: e.target.value })} />
        </label>
        <label>
          <span className="label">Quantity</span>
          <input className="input" type="number" min={1} step={1} value={v.qty} onChange={(e) => setV({ ...v, qty: e.target.value })} />
        </label>
        <label className="col-span-2">
          <span className="label">Shipping for the whole delivery (RM)</span>
          <input className="input" type="number" min={0} step="0.01" placeholder="Leave empty if not known" value={v.shipping} onChange={(e) => setV({ ...v, shipping: e.target.value })} />
        </label>
        <label className="col-span-2">
          <span className="label">Note</span>
          <input className="input" placeholder="Quotation number or web link" value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} />
        </label>
        {error && <p className="col-span-2 text-sm text-red-700">{error}</p>}
        <button className="btn-primary col-span-2" disabled={busy || !valid}>
          Save price
        </button>
      </form>
    </Modal>
  );
}
