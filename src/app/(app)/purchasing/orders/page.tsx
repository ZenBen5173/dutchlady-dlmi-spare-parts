"use client";
import Link from "next/link";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CalendarClock, ChevronRight, Loader2, PackageCheck, Plus, ShoppingCart } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { NewOrderModal, type DraftLine } from "@/components/orders/NewOrderModal";
import { Empty, PageHeader, StatusChip } from "@/components/ui";
import { HelpPopover } from "@/components/ui/help-popover";
import { SheenRing } from "@/components/ui/sheen-ring";
import { supabaseBrowser } from "@/lib/supabase/client";
import {
  OPEN_ORDER,
  ORDER_LABEL,
  ORDER_SELECT,
  ORDER_STEPS,
  ORDER_STYLE,
  daysUntil,
  dueText,
  fmtDay,
  docRef,
  stepsDone,
  NOT_SET_UP_MSG,
  notSetUp,
  type OrderWithLines,
} from "@/lib/orders";
import type { Part, RestockTask } from "@/lib/types";
import { cn, timeAgo } from "@/lib/utils";

type Waiting = RestockTask & {
  order_id: number | null;
  parts: Pick<Part, "id" | "code" | "description" | "unit" | "qty_on_hand" | "stock_status" | "restock_qty" | "supplier_id" | "is_critical">;
};

function Orders() {
  const { can, suppliers } = useApp();
  const params = useSearchParams();
  const highlightPart = Number(params.get("part")) || null;
  const [done, setDone] = useState(false);
  const [orders, setOrders] = useState<OrderWithLines[] | null>(null);
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const [missing, setMissing] = useState(false);
  const [filter, setFilter] = useState<string | null>(params.get("show"));
  const [draft, setDraft] = useState<{ supplierId: number | null; lines: DraftLine[] } | null>(null);
  const canOrder = can("storekeeper", "buyer", "admin");

  const load = useCallback(async () => {
    const sb = supabaseBrowser();
    const [o, w] = await Promise.all([
      sb
        .from("purchase_orders")
        .select(ORDER_SELECT)
        .in("status", done ? ["shelved", "cancelled"] : OPEN_ORDER)
        .order("created_at", { ascending: false })
        .limit(200),
      sb
        .from("restock_tasks")
        .select("*, parts(id, code, description, unit, qty_on_hand, stock_status, restock_qty, supplier_id, is_critical)")
        .in("status", ["alerted", "registered_in_sap"])
        .is("order_id", null)
        .order("created_at"),
    ]);
    setMissing(notSetUp(o.error));
    setOrders((o.data as OrderWithLines[]) ?? []);
    if (w.error && notSetUp(w.error)) {
      // before migration 0015 there is no order_id: every open alert is still waiting
      const old = await sb
        .from("restock_tasks")
        .select("*, parts(id, code, description, unit, qty_on_hand, stock_status, restock_qty, supplier_id, is_critical)")
        .in("status", ["alerted", "registered_in_sap"])
        .order("created_at");
      setWaiting((old.data as Waiting[]) ?? []);
    } else setWaiting((w.data as Waiting[]) ?? []);
  }, [done]);

  useEffect(() => {
    load();
    const sb = supabaseBrowser();
    let t: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(t);
      t = setTimeout(load, 300);
    };
    const ch = sb
      .channel("orders-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "purchase_orders" }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "purchase_order_lines" }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "restock_tasks" }, soon)
      .subscribe();
    return () => {
      clearTimeout(t);
      sb.removeChannel(ch);
    };
  }, [load]);

  // Arriving from Planning with ?part=: flash the order or the waiting group holding that part.
  const flashed = useRef(false);
  useEffect(() => {
    if (!highlightPart || flashed.current || !orders) return;
    const el = document.querySelector(`[data-parts~="${highlightPart}"]`);
    if (!el) return;
    flashed.current = true;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("ring-2", "ring-brand-400", "ring-offset-2");
    setTimeout(() => el.classList.remove("ring-2", "ring-brand-400", "ring-offset-2"), 2400);
  }, [highlightPart, orders, waiting]);

  const groups = useMemo(() => {
    const m = new Map<number | null, Waiting[]>();
    for (const w of waiting) {
      const k = w.parts.supplier_id ?? null;
      m.set(k, [...(m.get(k) ?? []), w]);
    }
    return [...m.entries()].sort((a, b) => (a[0] === null ? 1 : b[0] === null ? -1 : 0));
  }, [waiting]);

  const supplierName = (id: number | null) => (id == null ? null : (suppliers.find((s) => s.id === id)?.name ?? null));
  const count = (s: string) => orders?.filter((o) => o.status === s).length ?? 0;
  const isLate = (o: OrderWithLines) => o.status === "ordered" && !!o.expected_on && daysUntil(o.expected_on) < 0;
  const late = orders?.filter(isLate).length ?? 0;
  const slices = [
    { key: "quotation", label: "Waiting for a quotation", n: count("quotation"), tint: "#f47230" },
    { key: "ordered", label: "Ordered, on the way", n: count("ordered") - late, tint: "#257de0" },
    { key: "late", label: "Delivery late", n: late, tint: "#dc3c3d" },
    { key: "arrived", label: "Arrived, to shelve", n: count("arrived"), tint: "#00b894" },
  ];
  const shown = orders?.filter(
    (o) => done || !filter || (filter === "late" ? isLate(o) : filter === "ordered" ? o.status === "ordered" && !isLate(o) : o.status === filter),
  );

  return (
    <div>
      <PageHeader
        title="Restock orders"
        actions={
          <>
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/60 p-1 text-sm">
              <button className={cn("rounded-lg px-3 py-1.5 font-semibold", !done && "bg-card shadow-sm")} onClick={() => setDone(false)}>
                In progress
              </button>
              <button className={cn("rounded-lg px-3 py-1.5 font-semibold", done && "bg-card shadow-sm")} onClick={() => setDone(true)}>
                Done
              </button>
            </div>
            {canOrder && (
              <button className="btn-primary" onClick={() => setDraft({ supplierId: null, lines: [] })}>
                <Plus className="size-4" /> Request quotation
              </button>
            )}
          </>
        }
      />

      {missing && (
        <div className="card mb-6 border-l-4 border-amber-400 p-4 text-sm">
          <p className="font-semibold">Not set up yet</p>
          <p className="mt-1 text-slate-600">{NOT_SET_UP_MSG}</p>
        </div>
      )}

      {!done && orders && orders.length > 0 && (
        <section className="card mb-6 min-w-0 p-5">
          <div className="mb-4 flex items-center gap-1.5">
            <h2 className="section-title">Where the orders are</h2>
            <HelpPopover label="How restock orders work">
              <p>Every restock is an order that can hold many parts. It goes through the same steps as in AutoCount.</p>
              <p className="mt-2">
                <strong>RFQ</strong>: ask the supplier for a quotation. <strong>PO</strong>: the order is placed, with an expected delivery date.{" "}
                <strong>GRN</strong>: the goods arrive and are added to stock. Last, the storekeeper sorts them onto the shelves.
              </p>
              <p className="mt-2">One order keeps one number through all three documents, so RFQ-0007 becomes PO-0007 and then GRN-0007.</p>
            </HelpPopover>
          </div>
          <SheenRing caption="open orders" segments={slices.map((x) => ({ label: x.label, value: x.n, tint: x.tint }))} />
        </section>
      )}

      {!done && groups.length > 0 && (
        <section className="mb-6">
          <h2 className="section-title mb-1">Waiting to be ordered</h2>
          <p className="mb-3 text-sm text-slate-500">Parts that ran out or were flagged, and are not on an order yet. Request a quotation to start an order.</p>
          <div className="grid gap-3 lg:grid-cols-2">
            {groups.map(([sid, ws]) => (
              <div key={sid ?? "none"} className="card p-4 transition-shadow" data-parts={ws.map((w) => w.part_id).join(" ")}>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="font-semibold">{supplierName(sid) ?? "No supplier set"}</div>
                  <span className="text-xs text-slate-500">
                    {ws.length} part{ws.length === 1 ? "" : "s"}
                  </span>
                </div>
                <ul className="space-y-1.5">
                  {ws.slice(0, 5).map((w) => (
                    <li key={w.id} className="flex items-center gap-2 text-sm">
                      <Link href={`/parts/${w.part_id}`} className="min-w-0 flex-1 truncate hover:underline">
                        {w.parts.description ?? w.parts.code}
                        <span className="ml-1.5 text-xs text-slate-500">{w.parts.code}</span>
                      </Link>
                      {w.parts.is_critical && <span className="chip bg-purple-100 text-purple-800 ring-purple-200">Critical</span>}
                      <StatusChip status={w.parts.stock_status} qty={w.parts.qty_on_hand} />
                    </li>
                  ))}
                  {ws.length > 5 && <li className="text-xs text-slate-500">and {ws.length - 5} more</li>}
                </ul>
                {canOrder && (
                  <button
                    className="btn-secondary mt-3 w-full"
                    onClick={() =>
                      setDraft({
                        supplierId: sid,
                        lines: ws.map((w) => ({
                          part: { id: w.parts.id, code: w.parts.code, description: w.parts.description, unit: w.parts.unit, supplier_id: w.parts.supplier_id },
                          qty: Math.max(1, w.parts.restock_qty),
                        })),
                      })
                    }
                  >
                    <ShoppingCart className="size-4" /> Request quotation
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {!done && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="section-title mr-2">Orders in progress</h2>
          {orders && orders.length > 0 &&
            [{ key: null as string | null, label: "All", n: orders.length }, ...slices].map((x) => (
              <button
                key={x.key ?? "all"}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium ring-1 transition-colors",
                  filter === x.key ? "bg-foreground text-background ring-foreground" : "bg-card text-slate-600 ring-slate-200 hover:bg-slate-100",
                )}
                onClick={() => setFilter(x.key)}
              >
                {x.label} · {x.n}
              </button>
            ))}
        </div>
      )}
      {orders === null || !shown ? (
        <Loader2 className="mx-auto mt-10 size-6 animate-spin text-slate-400" />
      ) : shown.length === 0 ? (
        <Empty
          icon={PackageCheck}
          title={done ? "No finished orders yet" : "No orders in progress"}
          text={done ? undefined : "Request a quotation to start a restock order."}
        />
      ) : (
        <ul className="space-y-3">
          {shown.map((o) => (
            <li key={o.id}>
              <OrderCard order={o} supplier={supplierName(o.supplier_id)} />
            </li>
          ))}
        </ul>
      )}

      <NewOrderModal open={!!draft} onClose={() => setDraft(null)} supplierId={draft?.supplierId} lines={draft?.lines} />
    </div>
  );
}

function OrderCard({ order: o, supplier }: { order: OrderWithLines; supplier: string | null }) {
  const lines = o.purchase_order_lines;
  const n = stepsDone(o);
  const late = o.status === "ordered" && o.expected_on && daysUntil(o.expected_on) < 0;
  return (
    <Link
      href={`/purchasing/orders/${o.id}`}
      data-parts={lines.map((l) => l.part_id).join(" ")}
      className="card group flex flex-col gap-3 p-4 transition-shadow hover:shadow-md sm:flex-row sm:items-center"
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm font-semibold text-slate-500">{docRef(o)}</span>
          <span className={cn("chip", ORDER_STYLE[o.status])}>{ORDER_LABEL[o.status]}</span>
        </div>
        <div className="mt-1 truncate font-semibold">{o.title}</div>
        <div className="mt-0.5 truncate text-xs text-slate-500">
          {supplier ?? "No supplier yet"} · {lines.length} item{lines.length === 1 ? "" : "s"}:{" "}
          {lines
            .slice(0, 3)
            .map((l) => l.parts.code)
            .join(", ")}
          {lines.length > 3 && ` +${lines.length - 3}`}
        </div>
      </div>

      <div className="sm:w-64">
        {o.status !== "cancelled" && (
          <ol className="grid grid-cols-5 gap-1" aria-label={`${n} of 5 steps done`}>
            {ORDER_STEPS.map((s, i) => (
              <li key={s} title={s} className={cn("h-1.5 rounded-full", i < n ? "bg-brand-500" : "bg-slate-200", i === n && late && "bg-red-400")} />
            ))}
          </ol>
        )}
        <div className={cn("mt-1.5 flex items-center gap-1 text-xs", late ? "font-semibold text-red-600" : "text-slate-500")}>
          {o.status === "quotation" && <>Requested {timeAgo(o.created_at)}</>}
          {o.status === "ordered" && (
            <>
              <CalendarClock className="size-3.5" />
              {o.expected_on ? `${dueText(o.expected_on)} · ${fmtDay(o.expected_on)}` : "No delivery date yet"}
            </>
          )}
          {o.status === "arrived" && <>Arrived {o.arrived_at && timeAgo(o.arrived_at)}, waiting to be shelved</>}
          {o.status === "shelved" && <>On the shelves {o.shelved_at && timeAgo(o.shelved_at)}</>}
          {o.status === "cancelled" && <>Cancelled {o.cancelled_at && timeAgo(o.cancelled_at)}</>}
        </div>
      </div>
      <ChevronRight className="hidden size-5 text-slate-300 group-hover:text-slate-500 sm:block" />
    </Link>
  );
}

export default function OrdersPage() {
  return (
    <Suspense>
      <Orders />
    </Suspense>
  );
}
