"use client";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { DataTable } from "@/components/gustflow-table/DataTable";
import type { ColumnDef } from "@/components/gustflow-table/types";
import { PartCell, TabHeader } from "@/components/planning/common";
import { SheenRing } from "@/components/ui/sheen-ring";
import { abc, unitsUsed, type AbcClass, type AbcRow } from "@/lib/spend";
import { cn } from "@/lib/utils";
import { Basis, Loading, LoadError, rm, usageBasis } from "./common";
import { useSpend, type SpendPart } from "./useSpend";

const CLASS: Record<AbcClass, { tint: string; chip: string; label: string }> = {
  A: { tint: "#3e63dd", chip: "bg-brand-100 text-brand-700 ring-brand-200", label: "A, first 80%" },
  B: { tint: "#f59e0b", chip: "bg-amber-100 text-amber-800 ring-amber-200", label: "B, next 15%" },
  C: { tint: "#8b8d98", chip: "bg-slate-100 text-slate-600 ring-slate-200", label: "C, last 5%" },
};
type By = "used" | "stock";
type Row = { id: string; r: AbcRow<SpendPart>; name: string; code: string; cls: AbcClass; units: number; price: number; value: number; share: number; basis: string };

export function AbcReport() {
  const router = useRouter();
  const { spend, error } = useSpend();
  const [by, setBy] = useState<By>("used");
  const rows = useMemo(() => {
    if (!spend) return [];
    const used = unitsUsed(spend.moves);
    return abc(spend.parts, by === "used" ? (p) => used.get(p.id) ?? 0 : (p) => (p.qty_unknown ? 0 : p.qty_on_hand));
  }, [spend, by]);
  const data: Row[] = useMemo(
    () =>
      rows.map((r) => ({
        id: String(r.part.id),
        r,
        name: r.part.description ?? r.part.code,
        code: r.part.code,
        cls: r.cls,
        units: r.units,
        price: r.part.unit_price!,
        value: r.value,
        share: r.share,
        basis: r.part.price_estimated ? "Estimated" : "Exact",
      })),
    [rows],
  );
  const columns: ColumnDef[] = useMemo(
    () => [
      {
        key: "name", label: "Part", type: "title", sortable: true, width: 240, grow: true,
        renderCell: (_v, row) => {
          const p = (row as Row).r.part;
          return <PartCell id={p.id} code={p.code} description={p.description} image={p.image_path} />;
        },
      },
      { key: "code", label: "Code", type: "text", sortable: true, width: 130 },
      {
        key: "cls", label: "Class", type: "select", sortable: true, filterable: true, width: 100, align: "center",
        options: (["A", "B", "C"] as const).map((c) => ({ value: c, label: c })),
        renderCell: (v) => <span className={cn("chip", CLASS[v as AbcClass].chip)}>{String(v)}</span>,
      },
      { key: "units", label: by === "used" ? "Units used" : "In stock", type: "number", sortable: true, width: 120, align: "center" },
      { key: "price", label: "Unit price", type: "number", sortable: true, width: 130, align: "center", renderCell: (v, row) => rm(v as number, (row as Row).r.part.price_estimated) },
      { key: "value", label: "Money", type: "number", sortable: true, width: 130, align: "center", renderCell: (v, row) => <b className="font-semibold">{rm(v as number, (row as Row).r.part.price_estimated)}</b> },
      { key: "share", label: "Share", type: "number", sortable: true, width: 100, align: "center", renderCell: (v) => `${((v as number) * 100).toFixed(1)}%` },
      {
        key: "basis", label: "Price is", type: "select", sortable: true, filterable: true, width: 120, align: "center",
        help: "Exact means a price was found for this part number. Estimated is a typical price for this kind of part, shown with a ~.",
        options: ["Exact", "Estimated"].map((v) => ({ value: v, label: v })),
      },
    ],
    [by],
  );

  if (error) return <LoadError msg={error} />;
  if (!spend) return <Loading />;
  const total = rows.reduce((s, r) => s + r.value, 0);
  const guessed = rows.reduce((s, r) => s + (r.part.price_estimated ? r.value : 0), 0);
  const noPrice = spend.parts.filter((p) => p.unit_price == null).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <TabHeader title="ABC analysis" line="Which few parts take most of the money, so they get the closest control.">
          <p>Each part&apos;s units are multiplied by its price, and the parts are ranked from most money to least.</p>
          <p>
            <strong>A</strong> parts make up the first 80% of the money, <strong>B</strong> the next 15% and <strong>C</strong> the rest.
          </p>
          <p>Money used counts what was taken in the last 12 months, less what came back. Money in stock counts what is on the shelf today.</p>
        </TabHeader>
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/60 p-1 text-sm">
          {(["used", "stock"] as const).map((b) => (
            <button key={b} aria-pressed={by === b} onClick={() => setBy(b)} className={cn("rounded-lg px-3 py-1.5 font-semibold whitespace-nowrap", by === b && "bg-card shadow-sm")}>
              {b === "used" ? "Money used" : "Money in stock"}
            </button>
          ))}
        </div>
      </div>

      <Basis
        lines={[
          ...(by === "used" ? usageBasis(spend.moves) : []),
          total > 0 && guessed > 0 && `${Math.round((guessed / total) * 100)}% of this money rests on estimated prices.`,
          noPrice > 0 && `${noPrice.toLocaleString()} parts have no price and are left out.`,
        ]}
      />

      {rows.length === 0 ? (
        <p className="card p-6 text-sm text-slate-500">{by === "used" ? "No priced part was used in the last 12 months." : "No priced part is in stock."}</p>
      ) : (
        <>
          <section className="card p-5">
            <div className="grid items-center gap-6 lg:grid-cols-[1fr_auto]">
              <SheenRing caption={by === "used" ? "parts used" : "parts in stock"} segments={(["A", "B", "C"] as const).map((c) => ({ label: CLASS[c].label, value: rows.filter((r) => r.cls === c).length, tint: CLASS[c].tint }))} />
              <div className="lg:pr-6 lg:text-right">
                <p className="text-sm text-muted-foreground">{by === "used" ? "Used in the last 12 months" : "On the shelf today"}</p>
                <p className="font-display text-3xl font-semibold tracking-tight tabular-nums">{rm(total, guessed > 0)}</p>
              </div>
            </div>
          </section>
          <DataTable key={by} columns={columns} data={data} viewId={`dlmi-abc-${by}`} titleKey="name" onRowClick={(row) => router.push(`/parts/${(row as Row).id}`)} pageSize={25} paginated canChangeType={false} exportable={`dlmi-abc-${by}`} />
        </>
      )}
    </div>
  );
}
