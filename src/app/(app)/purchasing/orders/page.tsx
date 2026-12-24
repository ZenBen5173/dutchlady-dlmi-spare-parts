"use client";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2, PackageCheck, Plus, X } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { NewOrderModal, type DraftLine } from "@/components/orders/NewOrderModal";
import { OrdersList, orderState } from "@/components/orders/OrdersList";
import { WaitingParts, type Waiting } from "@/components/orders/WaitingParts";
import { Empty, PageHeader } from "@/components/ui";
import { HelpPopover } from "@/components/ui/help-popover";
import { SheenRing } from "@/components/ui/sheen-ring";
import { supabaseBrowser } from "@/lib/supabase/client";
import { OPEN_ORDER, ORDER_SELECT, NOT_SET_UP_MSG, notSetUp, type OrderWithLines } from "@/lib/orders";
import { cn } from "@/lib/utils";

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
        .select("*, parts(id, code, description, unit, qty_on_hand, stock_status, restock_qty, supplier_id, is_critical, image_path)")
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
        .select("*, parts(id, code, description, unit, qty_on_hand, stock_status, restock_qty, supplier_id, is_critical, image_path)")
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
    // the phone and desktop lists are both in the page: take the one on screen
    const el = [...document.querySelectorAll<HTMLElement>(`[data-parts~="${highlightPart}"]`)].find((x) => x.offsetParent);
    if (!el) return;
    flashed.current = true;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("ring-2", "ring-brand-400", "ring-offset-2");
    setTimeout(() => el.classList.remove("ring-2", "ring-brand-400", "ring-offset-2"), 2400);
  }, [highlightPart, orders, waiting]);

  const count = (s: string) => orders?.filter((o) => orderState(o) === s).length ?? 0;
  const slices = [
    { key: "quotation", label: "Waiting for a quotation", n: count("quotation"), tint: "#f47230" },
    { key: "ordered", label: "Ordered, on the way", n: count("ordered"), tint: "#257de0" },
    { key: "late", label: "Delivery late", n: count("late"), tint: "#dc3c3d" },
    { key: "arrived", label: "Arrived, to shelve", n: count("arrived"), tint: "#00b894" },
  ];
  const picked = slices.findIndex((x) => x.key === filter);
  const shown = orders?.filter((o) => done || picked < 0 || orderState(o) === filter);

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
          <SheenRing
            caption="open orders"
            segments={slices.map((x) => ({ label: x.label, value: x.n, tint: x.tint }))}
            picked={picked < 0 ? null : picked}
            onPick={(i) => setFilter(i === picked ? null : slices[i].key)}
          />
        </section>
      )}

      {!done && waiting.length > 0 && <WaitingParts waiting={waiting} suppliers={suppliers} onRequest={canOrder ? setDraft : undefined} />}

      {!done && (
        <div className="mb-3 flex min-h-7 flex-wrap items-center gap-2">
          <h2 className="section-title">Orders in progress</h2>
          {picked >= 0 && (
            <button className="chip bg-muted py-1 text-foreground ring-border transition-colors hover:bg-accent" onClick={() => setFilter(null)} aria-label={`Showing ${slices[picked].label}. Show all orders`}>
              <span className="size-2 rounded-full" style={{ background: slices[picked].tint }} />
              {slices[picked].label}
              <X className="size-3.5" />
            </button>
          )}
        </div>
      )}
      {orders === null || !shown ? (
        <Loader2 className="mx-auto mt-10 size-6 animate-spin text-slate-400" />
      ) : shown.length === 0 ? (
        <Empty
          icon={PackageCheck}
          title={done ? "No finished orders yet" : picked >= 0 && orders.length > 0 ? "No orders here" : "No orders in progress"}
          text={done ? undefined : picked >= 0 && orders.length > 0 ? "Clear the filter to see the others." : "Request a quotation to start a restock order."}
        />
      ) : (
        <OrdersList orders={shown} suppliers={suppliers} done={done} />
      )}

      <NewOrderModal open={!!draft} onClose={() => setDraft(null)} supplierId={draft?.supplierId} lines={draft?.lines} />
    </div>
  );
}

export default function OrdersPage() {
  return (
    <Suspense>
      <Orders />
    </Suspense>
  );
}
