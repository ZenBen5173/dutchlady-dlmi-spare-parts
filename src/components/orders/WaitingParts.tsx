"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronDown, ShoppingCart, Truck } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import type { DraftLine } from "@/components/orders/NewOrderModal";
import { SupplierLogo } from "@/components/suppliers/SupplierLogo";
import { PartImage, StatusChip } from "@/components/ui";
import { HelpPopover } from "@/components/ui/help-popover";
import { EASE } from "@/lib/motion";
import type { Part, RestockTask, Supplier } from "@/lib/types";
import { cn } from "@/lib/utils";

export type Waiting = RestockTask & {
  order_id: number | null;
  parts: Pick<Part, "id" | "code" | "description" | "unit" | "qty_on_hand" | "stock_status" | "restock_qty" | "supplier_id" | "is_critical" | "image_path">;
};

/** Parts shown per supplier before "Show more". Even, so the two columns end together. */
const LIMIT = 6;

const orderQty = (w: Waiting) => Math.max(1, w.parts.restock_qty);

/** Parts that need ordering, one block per supplier because one quotation goes to one supplier. */
export function WaitingParts({
  waiting,
  suppliers,
  onRequest,
}: {
  waiting: Waiting[];
  suppliers: Supplier[];
  /** Missing for people who may not order. */
  onRequest?: (draft: { supplierId: number | null; lines: DraftLine[] }) => void;
}) {
  const reduce = useReducedMotion();
  const groups = useMemo(() => {
    const m = new Map<number | null, Waiting[]>();
    for (const w of waiting) {
      const k = w.parts.supplier_id ?? null;
      m.set(k, [...(m.get(k) ?? []), w]);
    }
    const out = (ws: Waiting[]) => ws.filter((w) => w.parts.stock_status === "out").length;
    // most empty shelves first, parts without a supplier last
    return [...m.entries()]
      .map(([sid, ws]) => [sid, [...ws].sort((a, b) => a.parts.qty_on_hand - b.parts.qty_on_hand)] as const)
      .sort((a, b) => Number(a[0] === null) - Number(b[0] === null) || out(b[1]) - out(a[1]) || b[1].length - a[1].length);
  }, [waiting]);

  return (
    <section className="mb-8">
      <div className="mb-3 flex items-center gap-1.5">
        <h2 className="section-title">Waiting to be ordered</h2>
        <HelpPopover label="What is waiting to be ordered?">
          <p>Parts that ran out or were flagged, and are not on an order yet.</p>
          <p>Request a quotation to start an order with that supplier. You can change the parts and quantities first.</p>
        </HelpPopover>
      </div>
      <div className="card divide-y divide-border overflow-hidden">
        {groups.map(([sid, ws], i) => (
          <motion.div
            key={sid ?? "none"}
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: i * 0.06, ease: EASE.expressive }}
          >
            <SupplierBlock
              supplier={suppliers.find((s) => s.id === sid)}
              waiting={ws}
              onRequest={
                onRequest &&
                (() =>
                  onRequest({
                    supplierId: sid,
                    lines: ws.map((w) => ({
                      part: { id: w.parts.id, code: w.parts.code, description: w.parts.description, unit: w.parts.unit, supplier_id: w.parts.supplier_id },
                      qty: orderQty(w),
                    })),
                  }))
              }
            />
          </motion.div>
        ))}
      </div>
    </section>
  );
}

function SupplierBlock({ supplier, waiting: ws, onRequest }: { supplier?: Supplier; waiting: Waiting[]; onRequest?: () => void }) {
  const [all, setAll] = useState(false);
  const name = supplier?.name ?? "No supplier set";
  const shown = all ? ws : ws.slice(0, LIMIT);
  return (
    <div className="p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
        {supplier ? (
          <SupplierLogo name={name} path={supplier.logo_path} className="size-10 rounded-lg" />
        ) : (
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
            <Truck className="size-5" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-semibold">{name}</h3>
          <p className="text-xs text-muted-foreground">
            {ws.length} part{ws.length === 1 ? "" : "s"}
            {!!supplier?.lead_time_days && ` · delivers in about ${supplier.lead_time_days} days`}
          </p>
        </div>
        {onRequest && (
          <button className="btn-secondary group/ask max-sm:w-full" onClick={onRequest} aria-label={`Request quotation from ${name}`}>
            <ShoppingCart className="size-4 transition-transform duration-200 group-hover/ask:-rotate-6 group-hover/ask:scale-110" /> Request quotation
          </button>
        )}
      </div>

      <ul className="mt-3 grid gap-x-6 gap-y-1 lg:grid-cols-2">
        {shown.map((w) => (
          <li key={w.id} data-parts={w.part_id} className="min-w-0 rounded-lg transition-shadow">
            <Link href={`/parts/${w.part_id}`} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-muted">
              <PartImage path={w.parts.image_path} className="size-10 rounded-lg" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{w.parts.description ?? w.parts.code}</span>
                <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span className="truncate">{w.parts.code}</span>
                  {w.parts.is_critical && <span className="chip bg-purple-100 text-purple-800 ring-purple-200">Critical</span>}
                </span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <StatusChip status={w.parts.stock_status} qty={w.parts.qty_on_hand} />
                <span className="text-xs text-muted-foreground tabular-nums">
                  Order {orderQty(w)} {w.parts.unit}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {ws.length > LIMIT && (
        <button className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-brand-600 hover:underline" onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? "Show fewer" : `Show ${ws.length - LIMIT} more`}
          <ChevronDown className={cn("size-4 transition-transform duration-200", all && "rotate-180")} />
        </button>
      )}
    </div>
  );
}
