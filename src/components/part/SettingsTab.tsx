"use client";
import { useState } from "react";
import { Loader2, Save } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { TabHeader } from "@/components/planning/common";
import { Switch } from "@/components/ui/switch";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Part, PartRisk } from "@/lib/types";
import { errMsg } from "@/lib/utils";

const num = (v: string) => (v === "" ? null : Number(v));

/** The changes not saved yet live on the page, so looking at another tab does not lose them. */
export function SettingsTab({
  part,
  risk,
  edits,
  setEdits,
  reload,
  say,
}: {
  part: Part;
  risk: PartRisk | null;
  edits: Partial<Part>;
  setEdits: (e: Partial<Part>) => void;
  reload: () => void;
  say: (msg: string, ok: boolean) => void;
}) {
  const { can, suppliers, machines, stations } = useApp();
  const [saving, setSaving] = useState(false);
  const editable = can("admin", "buyer");
  const form = { ...part, ...edits };
  const set = (patch: Partial<Part>) => setEdits({ ...edits, ...patch });
  const dirty = (Object.keys(edits) as (keyof Part)[]).some((k) => edits[k] !== part[k]);

  async function save() {
    setSaving(true);
    // a price typed in by a person is no longer an estimate
    const priced = edits.unit_price != null && edits.unit_price !== part.unit_price ? { price_estimated: false } : {};
    const { error } = await supabaseBrowser().from("parts").update({ ...edits, ...priced }).eq("id", part.id);
    setSaving(false);
    say(error ? errMsg(error) : "Settings saved", !error);
    if (!error) setEdits({});
    reload();
  }

  const number = (key: "threshold" | "restock_qty" | "reorder_point" | "lead_time_days" | "unit_price" | "warranty_months" | "shelf_life_months", label: string, extra: React.ComponentProps<"input"> = {}) => (
    <label>
      <span className="label">{label}</span>
      <input
        className="input"
        type="number"
        min={0}
        value={form[key] ?? ""}
        onChange={(e) => set({ [key]: key === "threshold" || key === "restock_qty" ? Number(e.target.value) : num(e.target.value) })}
        {...extra}
      />
    </label>
  );

  return (
    <>
      <TabHeader title="Settings" line={editable ? "When to restock this part, where it goes and who supplies it." : "Only buyers and admins can change these."}>
        <p><strong>Alert threshold</strong>: at or below this many, the part shows as At risk and goes on the Reorder list.</p>
        <p><strong>Reorder point</strong>: order again when stock drops to this. Leave it empty to use the suggested one.</p>
        <p><strong>Restock amount</strong>: how many to order at a time.</p>
        <p><strong>Other makers</strong>: whether the same part from a different maker may be fitted.</p>
      </TabHeader>
      <fieldset disabled={!editable} className="space-y-6">
        <Group title="Stock">
          {number("threshold", "Alert threshold")}
          {number("reorder_point", "Reorder point", { placeholder: risk ? `Suggested ${risk.suggested_reorder_point}` : "" })}
          {number("restock_qty", "Restock amount")}
          <label>
            <span className="label">Bin</span>
            <input className="input" value={form.bin ?? ""} onChange={(e) => set({ bin: e.target.value || null })} />
          </label>
        </Group>
        <Group title="Buying">
          <label className="col-span-2">
            <span className="label">Main supplier</span>
            <select className="input" value={form.supplier_id ?? ""} onChange={(e) => set({ supplier_id: num(e.target.value) })}>
              <option value="">Not set</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          {number("unit_price", part.price_estimated && edits.unit_price === undefined ? "Price each (RM), estimate" : "Price each (RM)", { step: "0.01" })}
          {number("lead_time_days", "Lead time (days)")}
          <label>
            <span className="label">Other makers</span>
            <select className="input" value={form.sourcing} onChange={(e) => set({ sourcing: e.target.value as Part["sourcing"] })}>
              <option value="oem_only">Original maker only</option>
              <option value="equivalent_ok">Same spec allowed</option>
              <option value="generic_ok">Any make allowed</option>
            </select>
          </label>
          {number("warranty_months", "Warranty (months)")}
          {number("shelf_life_months", "Shelf life (months)")}
        </Group>
        <Group title="Where it is used">
          <label className="col-span-2 lg:col-span-1">
            <span className="label">Machine</span>
            <select className="input" value={form.machine_id ?? ""} onChange={(e) => set({ machine_id: num(e.target.value), station_id: null })}>
              <option value="">Not known</option>
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label className="col-span-2 lg:col-span-1">
            <span className="label">Station</span>
            <select className="input" value={form.station_id ?? ""} onChange={(e) => set({ station_id: num(e.target.value) })}>
              <option value="">Not known</option>
              {stations
                .filter((s) => !form.machine_id || s.machine_id === form.machine_id)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </label>
          <label className="flex items-center gap-2.5 text-sm lg:pt-4">
            <Switch checked={!!form.is_critical} onCheckedChange={(on) => set({ is_critical: on })} />
            Critical part
          </label>
          <label className="flex items-center gap-2.5 text-sm lg:pt-4">
            <Switch checked={!!form.is_food_contact} onCheckedChange={(on) => set({ is_food_contact: on })} />
            Touches food
          </label>
        </Group>
      </fieldset>
      {editable && (
        <div className="mt-6 flex items-center gap-3">
          <button className="btn-primary" onClick={save} disabled={saving || !dirty}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save settings
          </button>
          {dirty && (
            <button className="text-sm text-muted-foreground hover:text-foreground" onClick={() => setEdits({})}>
              Undo changes
            </button>
          )}
        </div>
      )}
    </>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-2 item-title">{title}</h3>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{children}</div>
    </div>
  );
}
