"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Search, X } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Modal } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import { NOT_SET_UP_MSG, notSetUp } from "@/lib/orders";
import { errMsg } from "@/lib/utils";

export type DraftPart = { id: number; code: string; description: string | null; unit: string; supplier_id?: number | null };
export type DraftLine = { part: DraftPart; qty: number };

/**
 * Start a restock order by requesting a quotation. Opened empty from the Restock page, or filled in
 * from Planning (one part from Reorder, a whole supplier from Combined orders).
 */
export function NewOrderModal({
  open,
  onClose,
  supplierId = null,
  lines: initial = [],
  note = "",
}: {
  open: boolean;
  onClose: () => void;
  supplierId?: number | null;
  lines?: DraftLine[];
  /** What the order note starts with. */
  note?: string;
}) {
  const { suppliers } = useApp();
  const router = useRouter();
  const [supplier, setSupplier] = useState<number | "">("");
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSupplier(supplierId ?? initial.find((l) => l.part.supplier_id)?.part.supplier_id ?? "");
    setLines(initial);
    setTitle("");
    setNotes(note);
    setErr(null);
    // only when the modal opens: the caller's arrays are new on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const add = (p: DraftPart) => {
    setLines((ls) => (ls.some((l) => l.part.id === p.id) ? ls : [...ls, { part: p, qty: 1 }]));
    if (supplier === "" && p.supplier_id) setSupplier(p.supplier_id);
  };

  async function submit() {
    setBusy(true);
    setErr(null);
    const { data, error } = await supabaseBrowser().rpc("create_purchase_order", {
      p_supplier_id: supplier === "" ? null : supplier,
      p_lines: lines.map((l) => ({ part_id: l.part.id, qty: l.qty })),
      p_title: title.trim() || null,
      p_notes: notes.trim() || null,
    });
    setBusy(false);
    if (error) return setErr(notSetUp(error) ? NOT_SET_UP_MSG : errMsg(error));
    onClose();
    router.push(`/purchasing/orders/${(data as { id: number }).id}`);
  }

  return (
    <Modal open={open} onClose={onClose} title="Request a quotation" wide>
      <p className="mb-4 text-sm text-slate-500">
        This starts a restock order. Ask the supplier for a price, then mark the order as placed once you have it.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Supplier</span>
          <select className="input" value={supplier} onChange={(e) => setSupplier(e.target.value ? Number(e.target.value) : "")}>
            <option value="">Not decided yet</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Short description</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Filled in for you if left empty" />
        </label>
      </div>

      <div className="mt-4 text-sm font-medium">Parts on this order</div>
      <ul className="mt-2 divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
        {lines.length === 0 && <li className="px-3 py-4 text-center text-sm text-slate-500">No parts yet. Search below to add some.</li>}
        {lines.map((l, i) => (
          <li key={l.part.id} className="flex items-center gap-3 px-3 py-2">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{l.part.description ?? l.part.code}</div>
              <div className="text-xs text-slate-500">{l.part.code}</div>
            </div>
            <input
              className="input w-20 text-right"
              type="number"
              min={1}
              value={l.qty}
              onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, qty: Math.max(0, Number(e.target.value)) } : x)))}
              aria-label={`Quantity of ${l.part.code}`}
            />
            <span className="w-8 text-xs text-slate-500">{l.part.unit}</span>
            <button className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} aria-label="Remove">
              <X className="size-4" />
            </button>
          </li>
        ))}
      </ul>
      <PartPicker onPick={add} exclude={lines.map((l) => l.part.id)} />

      <label className="mt-4 block text-sm">
        <span className="mb-1 block font-medium">Note for the order (optional)</span>
        <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>

      {err && <p className="mt-3 text-sm text-red-600">{err}</p>}
      <button className="btn-primary mt-4 w-full" disabled={busy || lines.length === 0 || lines.some((l) => l.qty <= 0)} onClick={submit}>
        {busy && <Loader2 className="size-4 animate-spin" />} Request quotation for {lines.length} part{lines.length === 1 ? "" : "s"}
      </button>
    </Modal>
  );
}

/** Search the parts list by code or words and pick one. */
export function PartPicker({ onPick, exclude = [] }: { onPick: (p: DraftPart) => void; exclude?: number[] }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<DraftPart[]>([]);
  useEffect(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return setHits([]);
    let live = true;
    const t = setTimeout(async () => {
      let query = supabaseBrowser().from("parts").select("id, code, description, unit, supplier_id").eq("active", true);
      for (const w of words) query = query.ilike("search_text", `%${w.replace(/[%_]/g, "")}%`);
      const { data } = await query.order("code").limit(8);
      if (live) setHits((data as DraftPart[]) ?? []);
    }, 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);
  return (
    <div className="relative mt-2">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
      <input className="input pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Add a part by code or name" />
      {hits.length > 0 && (
        <ul className="absolute inset-x-0 top-full z-10 mt-1 max-h-64 overflow-y-auto rounded-xl bg-card py-1 shadow-lg ring-1 ring-slate-200">
          {hits.map((p) => (
            <li key={p.id}>
              <button
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-slate-100 disabled:opacity-40"
                disabled={exclude.includes(p.id)}
                onClick={() => {
                  onPick(p);
                  setQ("");
                }}
              >
                <Plus className="size-4 shrink-0 text-slate-400" />
                <span className="min-w-0 flex-1 truncate">{p.description ?? p.code}</span>
                <span className="text-xs text-slate-500">{p.code}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
