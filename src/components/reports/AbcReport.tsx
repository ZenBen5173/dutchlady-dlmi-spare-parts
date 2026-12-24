"use client";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { DataTable } from "@/components/gustflow-table/DataTable";
import type { ColumnDef } from "@/components/gustflow-table/types";
import { PartCell } from "@/components/planning/common";
import { SheenRing } from "@/components/ui/sheen-ring";
import { abc, unitsUsed, type AbcClass, type AbcRow } from "@/lib/spend";
import { cn } from "@/lib/utils";
import { Estimate, Loading, LoadError, ReportTitle, rm, rmShort, Toggle, usageBasis } from "./common";
import { useSpend, type SpendPart } from "./useSpend";

const CLASS: Record<AbcClass, { tint: string; chip: string }> = {
  A: { tint: "#3e63dd", chip: "bg-brand-100 text-brand-700 ring-brand-200" },
  B: { tint: "#f59e0b", chip: "bg-amber-100 text-amber-800 ring-amber-200" },
  C: { tint: "#8b8d98", chip: "bg-slate-100 text-slate-600 ring-slate-200" },
};
const CLASSES = ["A", "B", "C"] as const;
type By = "used" | "stock";
type Row = { id: string; r: AbcRow<SpendPart>; name: string; code: string; cls: AbcClass; units: number; price: number; value: number; share: number; basis: string };

export function AbcReport() {
  const router = useRouter();
  const { spend, error } = useSpend();
  const [by, setBy] = useState<By>("used");
  const [cls, setCls] = useState<AbcClass | null>(null);
  const rows = useMemo(() => {
    if (!spend) return [];
    const used = unitsUsed(spend.moves);
    return abc(spend.parts, by === "used" ? (p) => used.get(p.id) ?? 0 : (p) => (p.qty_unknown ? 0 : p.qty_on_hand));
  }, [spend, by]);
  const data: Row[] = useMemo(
    () =>
      rows.filter((r) => !cls || r.cls === cls).map((r) => ({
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
    [rows, cls],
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
      { key: "code", label: "Code", type: "text", sortable: true, width: 130, hidden: true },
      {
        key: "cls", label: "Class", type: "select", sortable: true, width: 100, align: "center",
        options: CLASSES.map((c) => ({ value: c, label: c })),
        renderCell: (v) => <span className={cn("chip", CLASS[v as AbcClass].chip)}>{String(v)}</span>,
      },
      { key: "units", label: by === "used" ? "Units used" : "In stock", type: "number", sortable: true, width: 120, align: "center" },
      { key: "price", label: "Unit price", type: "number", sortable: true, width: 130, align: "center", hidden: true, renderCell: (v, row) => rm(v as number, (row as Row).r.part.price_estimated) },
      { key: "value", label: "Money", type: "number", sortable: true, width: 130, align: "center", renderCell: (v, row) => <b className="font-semibold">{rm(v as number, (row as Row).r.part.price_estimated)}</b> },
      { key: "share", label: "Share", type: "number", sortable: true, width: 100, align: "center", hidden: true, renderCell: (v) => `${((v as number) * 100).toFixed(1)}%` },
      {
        key: "basis", label: "Price is", type: "select", sortable: true, filterable: true, width: 120, align: "center", hidden: true,
        help: "Exact means a price was found for this part number. Estimated is a typical price for this kind of part, shown with a ~.",
        options: ["Exact", "Estimated"].map((v) => ({ value: v, label: v })),
      },
    ],
    [by],
  );

  if (error) return <LoadError msg={error} />;
  if (!spend) return <Loading what="ABC analysis" />;
  const total = rows.reduce((s, r) => s + r.value, 0);
  const guessed = rows.reduce((s, r) => s + (r.part.price_estimated ? r.value : 0), 0);
  const noPrice = spend.parts.filter((p) => p.unit_price == null).length;

  const groups = CLASSES.map((c) => {
    const of = rows.filter((r) => r.cls === c);
    return { c, parts: of.length, value: of.reduce((t, r) => t + r.value, 0) };
  });
  const pick = (c: AbcClass) => setCls((was) => (was === c ? null : c));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ReportTitle title="ABC analysis">
          <p>
            Parts ranked by money. <strong>A</strong> parts make up about the first 80%, <strong>B</strong> the next 15% and <strong>C</strong> the rest, so A parts deserve the closest control.
          </p>
          <p>Money used is the last 12 months. Money in stock is what is on the shelf today.</p>
        </ReportTitle>
        <Toggle
          value={by}
          onChange={(b) => {
            setBy(b);
            setCls(null);
          }}
          options={[
            { value: "used", label: "Money used" },
            { value: "stock", label: "Money in stock" },
          ]}
        />
      </div>

      {rows.length === 0 ? (
        <p className="card p-6 text-sm text-slate-500">{by === "used" ? "No priced part was used in the last 12 months." : "No priced part is in stock."}</p>
      ) : (
        <>
          <section className="card relative flex flex-col items-center gap-x-10 gap-y-6 p-6 md:flex-row md:px-10">
            <div className="absolute top-4 right-4">
              <Estimate
                lines={[
                  guessed > 0 && `${Math.round((guessed / total) * 100)}% of this money uses typical prices, marked with ~.`,
                  ...(by === "used" ? usageBasis(spend.moves) : []),
                  noPrice > 0 && `${noPrice.toLocaleString()} parts without a price are left out.`,
                ]}
              />
            </div>
            <SheenRing
              legend={false}
              size={232}
              stroke={24}
              caption={by === "used" ? "in 12 months" : "on the shelf"}
              format={(v) => rmShort(v, guessed > 0)}
              picked={cls ? CLASSES.indexOf(cls) : null}
              onPick={(i) => pick(CLASSES[i])}
              segments={groups.map((g) => ({ label: `${g.c} parts`, value: g.value, tint: CLASS[g.c].tint }))}
            />
            <div className="grid w-full flex-1 grid-cols-3 gap-2 sm:gap-3">
              {groups.map((g) => (
                <button
                  key={g.c}
                  aria-pressed={cls === g.c}
                  onClick={() => pick(g.c)}
                  className={cn("rounded-2xl px-2 py-5 text-center transition-[background-color,opacity] hover:bg-muted", cls === g.c && "bg-muted", cls && cls !== g.c && "opacity-50")}
                >
                  <span className="mx-auto grid size-9 place-items-center rounded-full text-base font-semibold text-white" style={{ background: CLASS[g.c].tint }}>
                    {g.c}
                  </span>
                  <span className="mt-3 block font-display text-3xl font-semibold tracking-tight tabular-nums md:text-4xl">{Math.round((g.value / total) * 100)}%</span>
                  <span className="mt-1 block text-sm text-muted-foreground">
                    {g.parts.toLocaleString()} {g.parts === 1 ? "part" : "parts"}
                  </span>
                </button>
              ))}
            </div>
          </section>
          <DataTable key={`${by}-${cls}`} columns={columns} data={data} viewId={`dlmi-abc2-${by}`} titleKey="name" onRowClick={(row) => router.push(`/parts/${(row as Row).id}`)} pageSize={25} paginated canChangeType={false} exportable={`dlmi-abc-${by}`} />
        </>
      )}
    </div>
  );
}
