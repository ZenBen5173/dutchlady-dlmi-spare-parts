"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { DataTable } from "@/components/gustflow-table/DataTable";
import type { ColumnDef } from "@/components/gustflow-table/types";
import { PartCell } from "@/components/planning/common";
import { StatusBadge } from "@/components/ui/status-badge";
import { cheaperSwaps, unitsUsed, type Swap } from "@/lib/spend";
import { supabaseBrowser } from "@/lib/supabase/client";
import { SwapRow } from "./SwapRow";
import { Estimate, Loading, LoadError, ReportTitle, rm, Toggle, usageBasis } from "./common";
import { useSpend, type SpendPart } from "./useSpend";

type Row = { id: string; s: Swap<SpendPart>; name: string; code: string; price: number; cheaper: string; cheaperPrice: number; perUnit: number; perYear: number; use: string; basis: string };

const ALLOWED = { key: "ok", label: "Allowed", tone: "green" } as const;
const APPROVAL = { key: "ask", label: "Needs approval", tone: "amber" } as const;

/** Shipping saved by ordering each supplier's due parts together, the same sum as Planning > Combined orders. */
type Shipping = { supplier: string; parts: number; saved: number };
async function loadShipping(): Promise<Shipping[] | null> {
  const { data, error } = await supabaseBrowser().from("reorder_suggestions").select("supplier_name, shipping_cost").eq("needs_order", true).not("supplier_id", "is", null).limit(1000);
  if (error) return null;
  const by = new Map<string, { n: number; cost: number }>();
  for (const r of (data ?? []) as { supplier_name: string; shipping_cost: number | null }[]) by.set(r.supplier_name, { n: (by.get(r.supplier_name)?.n ?? 0) + 1, cost: Number(r.shipping_cost ?? 0) });
  return [...by].map(([supplier, { n, cost }]) => ({ supplier, parts: n, saved: cost * (n - 1) })).sort((a, b) => b.saved - a.saved);
}

export function SavingsReport() {
  const router = useRouter();
  const { suppliers, can } = useApp();
  const { spend, error } = useSpend();
  const [view, setView] = useState<"list" | "table">("list");
  const [more, setMore] = useState(false);
  const [shipping, setShipping] = useState<Shipping[] | null | undefined>(undefined);
  useEffect(() => {
    loadShipping().then(setShipping, () => setShipping(null));
  }, []);
  const swaps = useMemo(() => (spend ? cheaperSwaps(spend.parts, unitsUsed(spend.moves)) : []), [spend]);
  const supplier = useMemo(() => new Map(suppliers.map((s) => [s.id, s.name])), [suppliers]);
  const data: Row[] = useMemo(
    () =>
      swaps.map((s) => ({
        id: String(s.part.id),
        s,
        name: s.part.description ?? s.part.code,
        code: s.part.code,
        price: s.part.unit_price!,
        cheaper: s.cheaper.description ?? s.cheaper.code,
        cheaperPrice: s.cheaper.unit_price!,
        perUnit: s.perUnit,
        perYear: s.perYear,
        use: s.allowed ? ALLOWED.label : APPROVAL.label,
        basis: s.exact ? "Exact" : "Estimated",
      })),
    [swaps],
  );
  const columns: ColumnDef[] = useMemo(() => {
    const priced = (p: SpendPart) => (
      <span className="block leading-tight">
        <span className="block font-medium tabular-nums">{rm(p.unit_price!, p.price_estimated)}</span>
        <span className="block truncate text-xs text-muted-foreground">{(p.supplier_id && supplier.get(p.supplier_id)) || "No supplier set"}</span>
      </span>
    );
    return [
      {
        key: "name", label: "Part", type: "title", sortable: true, width: 210, grow: true,
        renderCell: (_v, row) => {
          const p = (row as Row).s.part;
          return <PartCell id={p.id} code={p.code} description={p.description} image={p.image_path} />;
        },
      },
      { key: "price", label: "Price now", type: "number", sortable: true, width: 135, align: "center", renderCell: (_v, row) => priced((row as Row).s.part) },
      {
        key: "cheaper", label: "Cheaper option", type: "text", sortable: true, width: 220,
        renderCell: (_v, row) => {
          const { cheaper: p } = (row as Row).s;
          return (
            <div onClick={(e) => e.stopPropagation()}>
              <PartCell id={p.id} code={p.code} description={p.description} image={p.image_path} />
            </div>
          );
        },
      },
      { key: "cheaperPrice", label: "Its price", type: "number", sortable: true, width: 135, align: "center", renderCell: (_v, row) => priced((row as Row).s.cheaper) },
      { key: "perUnit", label: "Saved each", type: "number", sortable: true, width: 125, align: "center", renderCell: (v, row) => rm(v as number, !(row as Row).s.exact) },
      {
        key: "perYear", label: "Saved a year", type: "number", sortable: true, width: 140, align: "center", aggregate: "sum",
        help: "The saving on each unit times the units used in the last 12 months.",
        renderCell: (v, row) => ((v as number) > 0 ? <b className="font-semibold">{rm(v as number, !(row as Row).s.exact)}</b> : <span className="text-muted-foreground">Not used</span>),
      },
      {
        key: "use", label: "Swap", type: "select", sortable: true, filterable: true, width: 150, align: "center",
        help: "Needs approval when the part is marked OEM only or touches food. Change it on the part page once an equivalent is accepted.",
        options: [ALLOWED, APPROVAL].map((x) => ({ value: x.label, label: x.label })),
        renderCell: (_v, row) => <StatusBadge status={(row as Row).s.allowed ? ALLOWED : APPROVAL} />,
      },
      {
        key: "basis", label: "Prices are", type: "select", sortable: true, filterable: true, width: 130, align: "center",
        help: "Exact when both prices were found for the exact part number. Otherwise at least one is a typical price, shown with a ~.",
        options: ["Exact", "Estimated"].map((v) => ({ value: v, label: v })),
      },
    ];
  }, [supplier]);

  if (error) return <LoadError msg={error} />;
  if (!spend) return <Loading what="savings" />;
  // the total and the short list hold only parts that were used and have two exact prices
  const main = swaps.filter((s) => s.exact && s.perYear > 0);
  const others = swaps.filter((s) => !main.includes(s));
  const year = main.reduce((t, s) => t + s.perYear, 0);
  const costed = shipping?.filter((s) => s.saved > 0) ?? [];
  const nameOf = (p: SpendPart) => (p.supplier_id && supplier.get(p.supplier_id)) || "No supplier set";

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ReportTitle title="Cheaper parts of the same spec">
            <p>Pairs in the catalogue with the same type, size and material, where one costs less.</p>
            <p>Check the drawing before buying. OEM only and food contact parts need approval first.</p>
          </ReportTitle>
          {swaps.length > 0 && (
            <Toggle
              value={view}
              onChange={setView}
              options={[
                { value: "list", label: "List" },
                { value: "table", label: "Table" },
              ]}
            />
          )}
        </div>
        {swaps.length === 0 ? (
          <p className="card p-6 text-sm text-slate-500">No cheaper part of the same spec was found.</p>
        ) : (
          <>
            <div className="card flex flex-wrap items-center gap-x-3 gap-y-2 px-6 py-6">
              <p className="flex items-baseline gap-2.5">
                <span className="font-display text-4xl font-semibold tracking-tight tabular-nums md:text-5xl">{rm(year)}</span>
                <span className="text-lg text-muted-foreground">a year</span>
              </p>
              <div className="flex gap-1.5 sm:ml-auto">
                {main.some((s) => !s.allowed) && <StatusBadge status={APPROVAL} />}
                <Estimate lines={[...usageBasis(spend.moves), "Only used parts with two exact prices are counted."]} />
              </div>
            </div>
            {view === "table" ? (
              <DataTable columns={columns} data={data} viewId="dlmi-savings" titleKey="name" onRowClick={(row) => router.push(`/parts/${(row as Row).id}`)} pageSize={25} paginated canChangeType={false} exportable="dlmi-savings" />
            ) : (
              <>
                {(main.length > 0 || more) && (
                  <ul className="card divide-y divide-border overflow-hidden">
                    {(more ? [...main, ...others] : main).map((s) => (
                      <SwapRow key={s.part.id} swap={s} supplierOf={nameOf} />
                    ))}
                  </ul>
                )}
                {others.length > 0 && (
                  <button className="btn-secondary mx-auto flex" aria-expanded={more} onClick={() => setMore(!more)}>
                    {more ? "Show less" : `Show ${others.length} more`}
                  </button>
                )}
              </>
            )}
          </>
        )}
      </section>

      {costed.length > 0 && (
        <section className="space-y-4">
          <ReportTitle title="Shipping saved by ordering together">
            <p>One delivery for each supplier instead of one for each part that needs ordering now.</p>
          </ReportTitle>
          <ul className="card divide-y divide-border">
            {costed.map((s) => (
              <li key={s.supplier} className="flex items-center gap-4 px-5 py-4">
                <span className="min-w-0 flex-1 truncate font-medium">{s.supplier}</span>
                <span className="text-sm text-muted-foreground">{s.parts} parts</span>
                <span className="w-24 text-right font-semibold tabular-nums">{rm(s.saved, true)}</span>
              </li>
            ))}
          </ul>
          {can("storekeeper", "buyer", "admin") && (
            <Link href="/planning?tab=combined" className="inline-block text-sm font-medium text-brand-700 hover:underline">
              Open combined orders
            </Link>
          )}
        </section>
      )}
    </div>
  );
}
