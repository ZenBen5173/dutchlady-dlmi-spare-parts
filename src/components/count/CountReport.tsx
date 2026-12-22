"use client";
import { useMemo } from "react";
import { DataTable } from "@/components/gustflow-table/DataTable";
import type { ColumnDef } from "@/components/gustflow-table/types";
import { byShelf, isDiff, signed, type StockCountLine } from "@/lib/counts";
import { cn } from "@/lib/utils";

const dash = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));
const col = { filterable: true, sortable: true } as const;
const num = { ...col, type: "number", align: "center", width: 120, renderCell: dash } as const;
const COLUMNS: ColumnDef[] = [
  { ...col, key: "part", label: "Part", type: "title", width: 210, grow: true, icon: "package" },
  { ...col, key: "bin", label: "Bin", type: "text", width: 90, icon: "warehouse" },
  { ...num, key: "system", label: "System", width: 110 },
  { ...num, key: "first", label: "First count", width: 160, help: "Only filled in when the part was counted twice." },
  { ...num, key: "counted", label: "Counted" },
  {
    ...num,
    key: "difference",
    width: 135,
    label: "Difference",
    renderCell: (v) =>
      v === null ? "—" : <span className={cn("font-medium", (v as number) > 0 ? "text-emerald-700" : (v as number) < 0 ? "text-red-600" : "text-muted-foreground")}>{signed(v as number)}</span>,
  },
  { ...col, key: "reason", label: "Reason", type: "text", width: 170, renderCell: dash },
];

/** A finished count, read only. Differences come first. */
export function CountReport({ lines }: { lines: StockCountLine[] }) {
  const rows = useMemo(
    () =>
      [...lines]
        .sort((a, b) => Number(isDiff(b)) - Number(isDiff(a)) || byShelf(a.part, b.part))
        .map((l) => ({
          id: String(l.id),
          part: l.part.description ?? l.part.code,
          bin: l.part.bin ?? "",
          system: l.system_unknown ? null : l.system_qty,
          first: l.first_qty,
          counted: l.counted_qty,
          difference: l.system_unknown ? null : l.variance,
          reason: l.reason ?? "",
        })),
    [lines],
  );
  return <DataTable columns={COLUMNS} data={rows} viewId="dlmi-count-report" titleKey="part" noTotals canChangeType={false} exportable="dlmi-stock-count" />;
}
