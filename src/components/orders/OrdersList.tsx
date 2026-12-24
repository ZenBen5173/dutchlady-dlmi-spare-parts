"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { ChevronRight, Hourglass, PackageOpen, PhoneCall, ShoppingCart, type LucideIcon } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { DataTable } from "@/components/gustflow-table/DataTable";
import type { ColumnDef } from "@/components/gustflow-table/types";
import { SupplierLogo } from "@/components/suppliers/SupplierLogo";
import { PartImage } from "@/components/ui";
import { EASE } from "@/lib/motion";
import { ORDER_LABEL, ORDER_STEPS, ORDER_STYLE, daysUntil, docRef, dueText, fmtDay, stepsDone, type OrderStatus, type OrderWithLines } from "@/lib/orders";
import type { Supplier } from "@/lib/types";
import { cn, fmtDate, timeAgo } from "@/lib/utils";

/** An order's status, with a late delivery told apart from one still on its way. */
export type OrderState = OrderStatus | "late";

export const orderState = (o: OrderWithLines): OrderState =>
  o.status === "ordered" && !!o.expected_on && daysUntil(o.expected_on) < 0 ? "late" : o.status;

const LABEL: Record<OrderState, string> = { ...ORDER_LABEL, late: "Delivery late" };
const STYLE: Record<OrderState, string> = { ...ORDER_STYLE, late: "bg-red-100 text-red-800 ring-red-200" };

/** What someone here has to do about it, most pressing first. Finished orders have nothing left. */
const NEXT: Partial<Record<OrderState, { text: string; icon: LucideIcon; wait?: boolean }>> = {
  late: { text: "Chase the supplier", icon: PhoneCall },
  arrived: { text: "Put on the shelves", icon: PackageOpen },
  quotation: { text: "Place the order", icon: ShoppingCart },
  ordered: { text: "Wait for delivery", icon: Hourglass, wait: true },
};
const PRESSING = Object.keys(NEXT);

/** The date that matters now, and the plain date behind it. */
function when(o: OrderWithLines): { text: string; day: string; sort: string | null } {
  const ago = (what: string, at: string | null) => ({ text: at ? `${what} ${timeAgo(at)}` : what, day: fmtDate(at), sort: at });
  if (o.status === "quotation") return ago("Asked", o.created_at);
  if (o.status === "arrived") return ago("Arrived", o.arrived_at);
  if (o.status === "shelved") return ago("Shelved", o.shelved_at);
  if (o.status === "cancelled") return ago("Cancelled", o.cancelled_at);
  return o.expected_on ? { text: dueText(o.expected_on), day: fmtDay(o.expected_on), sort: o.expected_on } : { text: "No date yet", day: "", sort: null };
}

/** The supplier has its own column, so it is left out of the name the system gave the order. */
const shortTitle = (o: OrderWithLines, supplier?: Supplier) => {
  const tail = supplier ? ` from ${supplier.name}` : "";
  return tail && o.title.endsWith(tail) ? o.title.slice(0, -tail.length) : o.title;
};

const itemCount = (o: OrderWithLines) => `${o.purchase_order_lines.length} part${o.purchase_order_lines.length === 1 ? "" : "s"}`;

export function OrdersList({ orders, suppliers, done }: { orders: OrderWithLines[]; suppliers: Supplier[]; done: boolean }) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const rows = useMemo(() => {
    const byId = new Map(suppliers.map((s) => [s.id, s]));
    const list = orders.map((o) => {
      const supplier = o.supplier_id == null ? undefined : byId.get(o.supplier_id);
      const state = orderState(o);
      return {
        id: o.id,
        title: shortTitle(o, supplier),
        ref: docRef(o),
        codes: o.purchase_order_lines.map((l) => l.parts.code).join(", "),
        supplier: supplier?.name ?? "",
        status: LABEL[state],
        next: NEXT[state]?.text ?? "",
        when: when(o).sort,
        state,
        order: o,
        sup: supplier,
      };
    });
    if (done) return list;
    const due = (r: (typeof list)[number]) => r.when ?? "9999";
    return list.sort((a, b) => PRESSING.indexOf(a.state) - PRESSING.indexOf(b.state) || due(a).localeCompare(due(b)));
  }, [orders, suppliers, done]);
  type Row = (typeof rows)[number];

  const columns = useMemo<ColumnDef[]>(() => {
    const cell = (draw: (r: Row) => React.ReactNode) => (_v: unknown, r: Record<string, unknown>) => draw(r as unknown as Row);
    const states: OrderState[] = done ? ["shelved", "cancelled"] : ["late", "arrived", "quotation", "ordered"];
    return [
      { key: "title", label: "Order", type: "text", sortable: true, grow: true, width: 260, renderCell: cell((r) => <OrderName row={r} link />) },
      {
        key: "supplier",
        label: "Supplier",
        type: "text",
        sortable: true,
        width: 200,
        renderCell: cell((r) =>
          r.sup ? (
            <span className="flex min-w-0 items-center gap-2">
              <SupplierLogo name={r.sup.name} path={r.sup.logo_path} className="size-7 rounded-md text-xs" />
              <span className="line-clamp-2 min-w-0 text-sm leading-tight whitespace-normal" title={r.sup.name}>{r.sup.name}</span>
            </span>
          ) : (
            <span className="text-muted-foreground">Not decided yet</span>
          ),
        ),
      },
      {
        key: "status",
        label: "Status",
        type: "select",
        options: states.map((s) => ({ value: LABEL[s], label: LABEL[s] })),
        sortable: true,
        width: 165,
        renderCell: cell((r) => <Progress row={r} />),
      },
      ...(done ? [] : [{ key: "next", label: "Next step", type: "text", sortable: true, width: 170, renderCell: cell((r) => <NextStep state={r.state} />) } satisfies ColumnDef]),
      { key: "when", label: "When", type: "date", sortable: true, width: 140, renderCell: cell((r) => <When row={r} />) },
      { key: "ref", label: "Number", type: "text", sortable: true, hidden: true, width: 120 },
      { key: "codes", label: "Part codes", type: "text", sortable: false, hidden: true, width: 220 },
    ];
  }, [done]);

  const open = (id: unknown) => router.push(`/purchasing/orders/${id}`);
  return (
    <>
      {/* phones: one card per order, nothing to scroll sideways */}
      <ul className="space-y-3 sm:hidden">
        {rows.map((r, i) => (
          <motion.li
            key={r.id}
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: Math.min(i, 8) * 0.05, ease: EASE.expressive }}
          >
            <Link href={`/purchasing/orders/${r.id}`} className="card block p-4 active:bg-muted">
              <span className="flex items-center gap-2">
                <span className="min-w-0 flex-1">
                  <OrderName row={r} />
                </span>
                <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
              </span>
              <span className="mt-1 block truncate pl-12 text-xs text-muted-foreground">{r.supplier || "No supplier yet"}</span>
              <span className="mt-3 flex items-end justify-between gap-3">
                <Progress row={r} />
                <When row={r} right />
              </span>
              {NEXT[r.state] && (
                <span className="mt-3 block border-t border-border pt-3">
                  <NextStep state={r.state} />
                </span>
              )}
            </Link>
          </motion.li>
        ))}
      </ul>
      <div className="max-sm:hidden">
        <DataTable
          key={done ? "done" : "open"}
          columns={columns}
          data={rows}
          viewId={done ? "dlmi-orders-done" : "dlmi-orders-open"}
          onRowClick={(r) => open(r.id)}
          canChangeType={false}
          searchable={rows.length > 8}
          paginated={rows.length > 25}
          pageSize={25}
          noTotals
          exportable="restock-orders"
        />
      </div>
    </>
  );
}

type RowLike = { id: number; title: string; ref: string; codes: string; state: OrderState; order: OrderWithLines };

function OrderName({ row: r, link }: { row: RowLike; link?: boolean }) {
  const lines = r.order.purchase_order_lines;
  const name = "line-clamp-2 text-sm leading-tight font-medium whitespace-normal";
  return (
    <span data-parts={lines.map((l) => l.part_id).join(" ")} className="flex min-w-0 items-center gap-3 rounded-lg transition-shadow">
      <PartImage path={lines[0]?.parts.image_path ?? null} className="size-9 rounded-lg" />
      <span className="min-w-0">
        {link ? (
          <Link href={`/purchasing/orders/${r.id}`} onClick={(e) => e.stopPropagation()} className={cn(name, "hover:underline")} title={r.title}>
            {r.title}
          </Link>
        ) : (
          <span className={name}>{r.title}</span>
        )}
        <span className="block truncate text-xs text-muted-foreground" title={r.codes}>
          <span className="font-mono">{r.ref}</span> · {itemCount(r.order)}
        </span>
      </span>
    </span>
  );
}

/** The status in words, with how far through the five steps it is underneath. */
function Progress({ row: r }: { row: RowLike }) {
  const n = stepsDone(r.order);
  return (
    <span className="inline-flex flex-col items-start gap-1.5">
      <span className={cn("chip", STYLE[r.state])}>{LABEL[r.state]}</span>
      {r.state !== "cancelled" && (
        <span className="flex w-32 gap-1" role="img" aria-label={`${n} of ${ORDER_STEPS.length} steps done`}>
          {ORDER_STEPS.map((s, i) => (
            <span
              key={s}
              title={`${s}${i < n ? ": done" : ""}`}
              className={cn("h-1 flex-1 rounded-full", i < n ? "bg-brand-500" : i === n && r.state === "late" ? "bg-red-400" : "bg-slate-200")}
            />
          ))}
        </span>
      )}
    </span>
  );
}

function NextStep({ state }: { state: OrderState }) {
  const next = NEXT[state];
  if (!next) return null;
  return (
    <span className={cn("flex items-center gap-2 text-sm", next.wait ? "text-muted-foreground" : "font-medium")}>
      <next.icon className="size-4 shrink-0 text-muted-foreground" />
      {next.text}
    </span>
  );
}

function When({ row: r, right }: { row: RowLike; right?: boolean }) {
  const w = when(r.order);
  return (
    <span className={cn("block shrink-0 whitespace-nowrap", right && "text-right")}>
      <span className={cn("block text-sm", r.state === "late" && "font-semibold text-red-600")}>{w.text}</span>
      {w.day && <span className="block text-xs text-muted-foreground">{w.day}</span>}
    </span>
  );
}
