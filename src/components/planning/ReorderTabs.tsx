"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarDays, CalendarPlus, List, ShoppingCart, Trash2, Truck } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { PhoneCard, type Fact } from "@/components/PhoneCard";
import { AiMark, RiskBadge } from "@/components/model/AiPrediction";
import { StatusChip } from "@/components/ui";
import { NewOrderModal, type DraftLine } from "@/components/orders/NewOrderModal";
import { docRef, OPEN_ORDER, type PurchaseOrder } from "@/lib/orders";
import { HelpPopover } from "@/components/ui/help-popover";
import { DataTable } from "@/components/gustflow-table/DataTable";
import type { ColumnDef } from "@/components/gustflow-table/types";
import { supabaseBrowser } from "@/lib/supabase/client";
import { RISK_LABEL, RISK_ORDER, type RiskClass } from "@/lib/stockModel";
import type { StockStatus } from "@/lib/types";
import { useReorderPlan, type Suggestion } from "@/lib/useReorderPlan";
import { cn, errMsg, fmtDate, STATUS_STYLE } from "@/lib/utils";
import { CalEvent, KIND_LABEL, Loading, PartCell, Pill, TabHeader, daysFromToday, kindTone, money } from "./common";

/** Malaysia sales & service tax, applied to the parts subtotal in the combined-order estimate. */
const SST_RATE = 0.1;

function useSuggestions(horizonDays: number) {
  const { rows: plan, reload: reloadPlan, aiDown } = useReorderPlan();
  const [openTasks, setOpenTasks] = useState<Set<number>>(new Set());
  // parts already on a restock order that is still in progress, with that order
  const [onOrder, setOnOrder] = useState<Map<number, Pick<PurchaseOrder, "id" | "status" | "ordered_at" | "arrived_at">>>(new Map());
  const reloadOrders = useCallback(async () => {
    const sb = supabaseBrowser();
    const [t, o] = await Promise.all([
      sb.from("restock_tasks").select("part_id").in("status", ["alerted", "registered_in_sap", "ordered"]),
      sb
        .from("purchase_order_lines")
        .select("part_id, purchase_orders!inner(id, status, ordered_at, arrived_at)")
        .in("purchase_orders.status", OPEN_ORDER),
    ]);
    type OL = { part_id: number; purchase_orders: Pick<PurchaseOrder, "id" | "status" | "ordered_at" | "arrived_at"> };
    setOnOrder(new Map(((o.data as unknown as OL[]) ?? []).map((x) => [x.part_id, x.purchase_orders])));
    setOpenTasks(new Set((t.data ?? []).map((x) => x.part_id)));
  }, []);
  useEffect(() => {
    reloadOrders();
  }, [reloadOrders]);
  // on the list now, or to be ordered within the horizon. Parts never used are only listed at their limit.
  const rows = useMemo(
    () => plan && plan.filter((r) => r.needs_order || (r.pred.events > 0 && r.order_by_date != null && daysFromToday(r.order_by_date)! <= horizonDays)),
    [plan, horizonDays],
  );
  return { rows, openTasks, onOrder, aiDown, reload: () => Promise.all([reloadPlan(), reloadOrders()]) };
}

/** Shown when the list could not be loaded, or when the model could not. */
const PlanFailed = () => <p className="card p-6 text-sm text-slate-500">Couldn&apos;t load what to order. Refresh to try again.</p>;
const AiDown = () => <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">The AI could not load, so this list only shows parts at their limit. Refresh to try again.</p>;

/** One table row, carrying the full suggestion plus the scalar values the columns sort and filter on. */
type ReorderRow = {
  id: number;
  s: Suggestion;
  description: string;
  stock: StockStatus;
  lasts: number | null;
  orderby: number | null;
  lead: number;
  reorder: number;
  orderqty: number;
  estcost: number | null;
  supplier: string;
  risk: RiskClass;
};

export function ReorderTab({ toast }: { toast: (m: string, ok?: boolean) => void }) {
  const { can } = useApp();
  const router = useRouter();
  const { rows, openTasks, onOrder, aiDown } = useSuggestions(45);
  const [draft, setDraft] = useState<DraftLine[] | null>(null);

  // upcoming holidays / shutdowns, shared by the lead-time note and the calendar view
  const [events, setEvents] = useState<CalEvent[] | null>(null);
  const loadEvents = useCallback(async () => {
    const today = new Date().toISOString().slice(0, 10);
    const { data } = await supabaseBrowser().from("calendar_events").select("*").gte("ends_on", today).order("starts_on");
    setEvents((data as CalEvent[]) ?? []);
  }, []);
  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  // list / calendar view, remembered between visits
  const [view, setView] = useState<"list" | "calendar">("list");
  useEffect(() => {
    const v = sessionStorage.getItem("dlmi-reorder-view");
    if (v === "calendar" || v === "list") setView(v);
  }, []);
  const pickView = (v: "list" | "calendar") => {
    setView(v);
    sessionStorage.setItem("dlmi-reorder-view", v);
  };

  const data: ReorderRow[] = useMemo(
    () =>
      (rows ?? [])
        .filter((r) => r.needs_order)
        .map((r) => ({
          id: r.part_id,
          s: r,
          description: r.description ?? r.code,
          stock: r.stock_status,
          lasts: r.days_of_cover,
          orderby: daysFromToday(r.order_by_date),
          lead: r.lead_time_days,
          reorder: r.effective_reorder_point,
          orderqty: r.suggested_order_qty,
          estcost: r.unit_price == null ? null : r.unit_price * r.suggested_order_qty,
          supplier: r.supplier_name ?? "",
          risk: r.pred.risk,
        })),
    [rows],
  );

  /** What can be done about a part now: see its order, or start one. `short` is for the phone cards. */
  const action = (r: Suggestion, short = false) => {
    const order = onOrder.get(r.part_id);
    if (order)
      return (
        <Link
          href={`/purchasing/orders/${order.id}`}
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-100"
        >
          On {docRef(order)} <ArrowRight className="size-3.5" />
        </Link>
      );
    if (openTasks.has(r.part_id) && !can("storekeeper", "buyer", "admin"))
      return (
        <Link
          href={`/purchasing/orders?part=${r.part_id}`}
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-100"
        >
          Waiting to order <ArrowRight className="size-3.5" />
        </Link>
      );
    if (!can("storekeeper", "buyer", "admin")) return null;
    return (
      <button
        className={cn("whitespace-nowrap", short ? "btn-primary min-h-11" : "btn-secondary")}
        onClick={(e) => {
          e.stopPropagation();
          setDraft([{ part: { id: r.part_id, code: r.code, description: r.description, unit: r.unit, supplier_id: r.supplier_id }, qty: Math.max(1, r.suggested_order_qty) }]);
        }}
      >
        <ShoppingCart className="size-4" /> {short ? "Order" : "Request quotation"}
      </button>
    );
  };

  const phoneCard = (row: Record<string, unknown>) => {
    const r = (row as ReorderRow).s;
    const by = daysFromToday(r.order_by_date);
    const due = by != null && by <= 0;
    const lasts = r.days_of_cover == null ? null : Math.round(r.days_of_cover);
    return (
      <PhoneCard
        facts={[
          ["Order by", r.order_by_date ? <span className={cn(due && "font-medium text-red-700")}>{due ? "Today" : `${fmtDate(r.order_by_date)}, in ${by} days`}</span> : "—"],
          ["Runs out", r.qty_on_hand <= 0 ? "Already out" : r.runout_date ? `${fmtDate(r.runout_date)}, in ${lasts} ${lasts === 1 ? "day" : "days"}` : "—"],
          ...(r.qty_on_hand > 0 ? [["AI risk", <RiskBadge key="ai" pred={r.pred} />] as Fact] : []),
        ]}
        more={[
          ["Supplier", r.supplier_name ?? "—"],
          ["Lead time", `${r.lead_time_days} days${r.holiday_days > 0 ? `, +${r.holiday_days} for holidays` : ""}`],
          ["Reorder at", r.effective_reorder_point],
          ...(r.shelf_life_months ? [["Shelf life", `${r.shelf_life_months} months`] as Fact] : []),
        ]}
      >
        <div className="flex items-start justify-between gap-3">
          <PartCell id={r.part_id} code={r.code} description={r.description} image={r.image_path} />
          <StatusChip status={r.stock_status} qty={r.qty_on_hand} />
        </div>
        <div className="mt-3 flex items-center justify-between gap-3">
          <p>
            <span className="block figure-sm">Order {r.suggested_order_qty}</span>
            <span className="text-sm text-muted-foreground">{r.unit_price == null ? "No price yet" : money(r.unit_price * r.suggested_order_qty, r.price_estimated)}</span>
          </p>
          {action(r, true)}
        </div>
      </PhoneCard>
    );
  };

  const columns: ColumnDef[] = useMemo(
    () => [
      {
        key: "description",
        label: "Part",
        type: "text",
        sortable: true,
        filterable: true,
        width: 280,
        grow: true,
        renderCell: (_v, row) => {
          const r = (row as ReorderRow).s;
          return <PartCell id={r.part_id} code={r.code} description={r.description} image={r.image_path} />;
        },
      },
      {
        key: "stock",
        label: "Stock",
        type: "select",
        align: "center",
        sortable: true,
        filterable: true,
        width: 140,
        icon: "gauge",
        options: (Object.keys(STATUS_STYLE) as StockStatus[]).map((s) => ({ value: s, label: STATUS_STYLE[s].label })),
        renderCell: (_v, row) => {
          const r = (row as ReorderRow).s;
          return <StatusChip status={r.stock_status} qty={r.qty_on_hand} />;
        },
        help: "How many are on the shelf now. At risk means the part is down to its limit, usually the last one.",
      },
      {
        key: "risk",
        label: "AI risk",
        type: "select",
        align: "center",
        sortable: true,
        filterable: true,
        width: 120,
        options: RISK_ORDER.filter((r) => r !== "unknown").map((r) => ({ value: r, label: RISK_LABEL[r] })),
        help: "How likely the part is to run out before a new order could arrive. The same risk as in Reports and on the part's own page.",
        renderCell: (_v, row) => <RiskBadge pred={(row as ReorderRow).s.pred} />,
      },
      {
        key: "lasts",
        label: "Lasts",
        type: "number",
        align: "center",
        sortable: true,
        width: 120,
        help: "Days from today until the AI expects this part to run out. The date underneath is that day. A dash means not in the next three years.",
        renderCell: (_v, row) => {
          const r = (row as ReorderRow).s;
          if (r.days_of_cover == null) return "—";
          const d = Math.round(r.days_of_cover);
          return (
            <span>
              {d} {d === 1 ? "day" : "days"}
              {r.runout_date && <span className="block text-xs text-slate-500">{fmtDate(r.runout_date)}</span>}
            </span>
          );
        },
      },
      {
        key: "orderby",
        label: "Order by",
        type: "number",
        align: "center",
        sortable: true,
        width: 130,
        help: "The day the AI expects this part to become a Medium risk, so order before it. Red means order now.",
        renderCell: (_v, row) => {
          const r = (row as ReorderRow).s;
          if (!r.order_by_date) return "—";
          const d = daysFromToday(r.order_by_date);
          const due = d != null && d <= 0;
          return (
            <span className={due ? "font-medium text-red-700" : ""}>
              {fmtDate(r.order_by_date)}
              <span className={`block text-xs ${due ? "text-red-600" : "text-slate-500"}`}>{due ? "due now" : `in ${d} d`}</span>
            </span>
          );
        },
      },
      {
        key: "orderqty",
        label: "Order qty",
        type: "number",
        align: "center",
        sortable: true,
        width: 120,
        help: "How many to order: enough to cover the delivery time plus about two months, and never less than the part's restock amount.",
        renderCell: (_v, row) => {
          const r = (row as ReorderRow).s;
          return (
            <span className="font-semibold">
              {r.suggested_order_qty}
              {r.shelf_life_months && <span className="block text-xs font-normal text-slate-500">shelf life {r.shelf_life_months} mo</span>}
            </span>
          );
        },
      },
      {
        key: "lead",
        label: "Lead time",
        type: "number",
        align: "center",
        sortable: true,
        width: 120,
        help: (
          <div>
            <p>Days the supplier takes to deliver, plus extra days for public holidays and shutdowns.</p>
            {(events ?? []).length > 0 && (
              <>
                <p className="mt-2 font-medium text-slate-700">Coming up:</p>
                <ul className="mt-1 space-y-0.5">
                  {(events ?? []).slice(0, 6).map((e) => (
                    <li key={e.id} className="text-xs">
                      {e.title} — {fmtDate(e.starts_on)}
                      {e.ends_on !== e.starts_on && ` to ${fmtDate(e.ends_on)}`}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        ),
        renderCell: (_v, row) => {
          const r = (row as ReorderRow).s;
          return (
            <span>
              {r.lead_time_days} d
              {r.holiday_days > 0 && <span className="block text-xs text-amber-700">+{r.holiday_days} d holidays</span>}
            </span>
          );
        },
      },
      {
        key: "reorder",
        label: "Reorder at",
        type: "number",
        align: "center",
        sortable: true,
        width: 120,
        help: "When stock drops to this number, order more. A buyer can set it on the part's page. If not, it is the part's limit or the AI's number, whichever is higher.",
      },
      {
        key: "estcost",
        label: "Est. cost",
        type: "number",
        align: "center",
        sortable: true,
        width: 120,
        help: "Order qty times the unit price. Prices marked estimated are our guess, not a real quote.",
        renderCell: (_v, row) => {
          const r = (row as ReorderRow).s;
          return money(r.unit_price == null ? null : r.unit_price * r.suggested_order_qty, r.price_estimated);
        },
      },
      { key: "supplier", label: "Supplier", type: "text", sortable: true, filterable: true, width: 160, icon: "factory", renderCell: (v) => (v ? String(v) : "—") },
      {
        key: "action",
        label: "",
        type: "text",
        sortable: false,
        filterable: false,
        width: 190,
        renderCell: (_v, row) => {
          return action((row as ReorderRow).s);
        },
      },
    ],
    // openTasks / can change the action cell; events feed the lead-time note
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [openTasks, onOrder, can, events],
  );

  if (rows === null) return <PlanFailed />;
  if (!rows) return <Loading />;
  return (
    <div>
      {aiDown && <AiDown />}
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5">
            <h2 className="flex items-center gap-1.5 section-title">
              What to order <AiMark />
            </h2>
            <HelpPopover label="How are these worked out?">
              <p><strong>A part is listed</strong> when it is down to its limit, or when the AI says it could run out before a new order arrives.</p>
              <p><strong>The AI decides the order</strong>: out of stock first, then High, then Medium. Last come the parts that are at their limit but not in a hurry.</p>
              <p>The limit is the part&apos;s <strong>Alert threshold</strong>, on its Settings tab. Delivery time includes public holidays like Raya and CNY.</p>
              <p className="mt-2"><strong>Calendar</strong> shows what to order in the next weeks by date, alongside public holidays and shutdowns.</p>
            </HelpPopover>
          </div>
          <p className="mt-1 text-sm text-slate-500">Parts at their limit, and parts the AI says could run out. Most urgent first.</p>
        </div>
        <div className="flex shrink-0 rounded-lg bg-slate-100 p-0.5 text-sm">
          <ViewBtn active={view === "list"} onClick={() => pickView("list")} icon={List} label="List" />
          <ViewBtn active={view === "calendar"} onClick={() => pickView("calendar")} icon={CalendarDays} label="Calendar" />
        </div>
      </div>
      {view === "list" ? (
        <DataTable
          columns={columns}
          data={data}
          viewId="dlmi-reorder"
          phoneCard={phoneCard}
          titleKey="description"
          onRowClick={(row) => router.push(`/parts/${(row as ReorderRow).id}`)}
          loading={!rows}
          canChangeType={false}
          exportable="dlmi-reorder-suggestions"
          emptyState={
            <div className="card px-6 py-12 text-center text-sm text-muted-foreground">
              <p className="font-semibold text-foreground">Nothing needs ordering right now</p>
            </div>
          }
        />
      ) : (
        <ReorderCalendar suggestions={rows} events={events} reloadEvents={loadEvents} toast={toast} />
      )}
      <NewOrderModal open={!!draft} onClose={() => setDraft(null)} lines={draft ?? undefined} />
    </div>
  );
}

function ViewBtn({ active, onClick, icon: Icon, label }: { active: boolean; onClick: () => void; icon: typeof List; label: string }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex items-center gap-1.5 rounded-md px-3 py-1 font-medium transition-colors",
        active ? "bg-card text-brand-700 shadow-sm" : "text-slate-600 hover:text-slate-900",
      )}
    >
      <Icon className="size-4" />
      {label}
    </button>
  );
}

type AgendaItem =
  | { date: string; kind: "event"; ev: CalEvent }
  | { date: string; kind: "order"; s: Suggestion };

/** Calendar view of the Reorder tab: upcoming holidays/shutdowns and each part's order-by date, by month. */
function ReorderCalendar({
  suggestions,
  events,
  reloadEvents,
  toast,
}: {
  suggestions: Suggestion[];
  events: CalEvent[] | null;
  reloadEvents: () => void;
  toast: (m: string, ok?: boolean) => void;
}) {
  const { can, suppliers, machines, machineName } = useApp();
  const router = useRouter();
  const editable = can("storekeeper", "buyer", "admin");
  const [form, setForm] = useState({ title: "", kind: "holiday", starts_on: "", ends_on: "", supplier_id: "", machine_id: "" });

  async function add() {
    if (!form.title || !form.starts_on) return toast("Title and start date are needed", false);
    const { error } = await supabaseBrowser()
      .from("calendar_events")
      .insert({
        title: form.title,
        kind: form.kind,
        starts_on: form.starts_on,
        ends_on: form.ends_on || form.starts_on,
        supplier_id: form.kind === "supplier_holiday" && form.supplier_id ? Number(form.supplier_id) : null,
        machine_id: form.kind === "shutdown" && form.machine_id ? Number(form.machine_id) : null,
      });
    if (error) return toast(errMsg(error), false);
    setForm({ title: "", kind: "holiday", starts_on: "", ends_on: "", supplier_id: "", machine_id: "" });
    reloadEvents();
  }
  async function removeEvent(id: number) {
    await supabaseBrowser().from("calendar_events").delete().eq("id", id);
    reloadEvents();
  }

  const supName = (id: number | null) => suppliers.find((s) => s.id === id)?.name ?? "";

  const months = useMemo(() => {
    const items: AgendaItem[] = [];
    for (const e of events ?? []) items.push({ date: e.starts_on, kind: "event", ev: e });
    for (const s of suggestions) {
      if (!s.order_by_date) continue;
      const d = daysFromToday(s.order_by_date);
      if (d == null || d > 90) continue; // keep the agenda to the next ~3 months
      items.push({ date: s.order_by_date, kind: "order", s });
    }
    items.sort((a, b) => a.date.localeCompare(b.date));
    const groups: { label: string; items: AgendaItem[] }[] = [];
    for (const it of items) {
      const label = new Date(it.date).toLocaleDateString("en-MY", { month: "long", year: "numeric" });
      const g = groups.find((x) => x.label === label);
      if (g) g.items.push(it);
      else groups.push({ label, items: [it] });
    }
    return groups;
  }, [events, suggestions]);

  if (!events) return <Loading />;

  return (
    <div>
      {editable && (
        <div className="card mb-4 grid gap-2 p-3 sm:grid-cols-3 lg:grid-cols-6">
          <input className="input sm:col-span-2" placeholder="Add a holiday or shutdown" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <select className="input" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            {Object.entries(KIND_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          {form.kind === "supplier_holiday" ? (
            <select className="input" value={form.supplier_id} onChange={(e) => setForm({ ...form, supplier_id: e.target.value })}>
              <option value="">All suppliers</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          ) : form.kind === "shutdown" ? (
            <select className="input" value={form.machine_id} onChange={(e) => setForm({ ...form, machine_id: e.target.value })}>
              <option value="">Whole plant</option>
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          ) : (
            <div className="hidden lg:block" />
          )}
          <input className="input" type="date" value={form.starts_on} onChange={(e) => setForm({ ...form, starts_on: e.target.value })} aria-label="Start" />
          <div className="flex gap-2">
            <input className="input" type="date" value={form.ends_on} onChange={(e) => setForm({ ...form, ends_on: e.target.value })} aria-label="End" />
            <button className="btn-primary" onClick={add} aria-label="Add">
              <CalendarPlus className="size-4" />
            </button>
          </div>
        </div>
      )}

      {months.length === 0 ? (
        <div className="card p-8 text-center text-sm text-slate-500">Nothing on the calendar in the next three months.</div>
      ) : (
        <div className="space-y-5">
          {months.map((g) => (
            <div key={g.label}>
              <h3 className="mb-2 item-title">{g.label}</h3>
              <div className="card divide-y divide-slate-100 p-0">
                {g.items.map((it, i) => {
                  const d = daysFromToday(it.date);
                  const due = d != null && d <= 0;
                  return (
                    <div key={i} className="flex items-center gap-3 px-4 py-2.5">
                      <div className="w-24 shrink-0 text-xs">
                        <div className="font-medium text-slate-700">{fmtDate(it.date)}</div>
                        <div className={due ? "text-red-600" : "text-slate-400"}>{due ? "due now" : `in ${d} d`}</div>
                      </div>
                      {it.kind === "event" ? (
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <Pill tone={kindTone(it.ev.kind)}>{KIND_LABEL[it.ev.kind] ?? it.ev.kind}</Pill>
                          <span className="min-w-0 truncate text-sm">
                            {it.ev.title}
                            {it.ev.supplier_id ? ` · ${supName(it.ev.supplier_id)}` : it.ev.machine_id ? ` · ${machineName(it.ev.machine_id)}` : ""}
                            {it.ev.ends_on !== it.ev.starts_on && ` · to ${fmtDate(it.ev.ends_on)}`}
                          </span>
                          {editable && (
                            <button className="ml-auto shrink-0 p-1 text-slate-300 hover:text-red-600" onClick={() => removeEvent(it.ev.id)} aria-label="Delete">
                              <Trash2 className="size-4" />
                            </button>
                          )}
                        </div>
                      ) : (
                        <button
                          className="flex min-w-0 flex-1 items-center gap-2 text-left"
                          onClick={() => router.push(`/parts/${it.s.part_id}`)}
                        >
                          <span className={`shrink-0 rounded px-1.5 py-0.5 text-xs font-medium ${due ? "bg-red-50 text-red-700" : "bg-brand-50 text-brand-700"}`}>
                            Order by
                          </span>
                          <span className="min-w-0 flex-1">
                            <PartCell id={it.s.part_id} code={it.s.code} description={it.s.description} image={it.s.image_path} />
                          </span>
                          <span className="shrink-0 text-xs text-slate-500">× {it.s.suggested_order_qty}</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface OrderGroup {
  key: string;
  name: string;
  shipping: number;
  leadDays: number;
  anyEstimated: boolean;
  items: Suggestion[];
}

export function CombinedTab() {
  const { rows, onOrder, aiDown } = useSuggestions(30);
  const { can } = useApp();
  const [draft, setDraft] = useState<{ supplierId: number | null; lines: DraftLine[] } | null>(null);
  const groups = useMemo<OrderGroup[]>(() => {
    const m = new Map<string, OrderGroup>();
    for (const r of rows ?? []) {
      // already being ordered: it lives on its restock order now
      if (onOrder.has(r.part_id)) continue;
      const key = String(r.supplier_id ?? "none");
      if (!m.has(key))
        m.set(key, { key, name: r.supplier_name ?? "No supplier set", shipping: Number(r.shipping_cost ?? 0), leadDays: 0, anyEstimated: false, items: [] });
      const g = m.get(key)!;
      g.items.push(r);
      g.leadDays = Math.max(g.leadDays, r.lead_time_days || 0);
      if (r.price_estimated || r.unit_price == null) g.anyEstimated = true;
    }
    // keep only groups that actually have something to order, no-supplier card last
    return [...m.values()]
      .filter((g) => g.items.length > 0)
      .sort((a, b) => {
        if ((a.key === "none") !== (b.key === "none")) return a.key === "none" ? 1 : -1;
        return b.items.length - a.items.length;
      });
  }, [rows, onOrder]);

  if (rows === null) return <PlanFailed />;
  if (!rows) return <Loading />;

  return (
    <div>
      {aiDown && <AiDown />}
      <TabHeader
        title="Combined orders"
        line="Parts grouped by supplier, so you order them together in one delivery — one shipping fee, one PO per supplier."
      >
        <p>We group every part on the Reorder list, and those to order within 30 days, by supplier, like a draft invoice you can hand over.</p>
        <p className="mt-2">
          Prices and shipping are <b>estimates</b> from the last known cost — anything marked <span className="text-slate-400">est.</span> hasn&apos;t been
          confirmed with the supplier. SST is shown at {Math.round(SST_RATE * 100)}%. Treat totals as a guide, not a quote.
        </p>
      </TabHeader>

      {groups.length === 0 ? (
        <div className="card p-8 text-center text-sm text-slate-500">No parts need ordering right now.</div>
      ) : (
        <div className="space-y-4">
          {groups.map((g) => (
            <InvoiceCard
              key={g.key}
              g={g}
              onRequest={
                can("storekeeper", "buyer", "admin")
                  ? () =>
                      setDraft({
                        supplierId: g.items[0]?.supplier_id ?? null,
                        lines: g.items.map((r) => ({
                          part: { id: r.part_id, code: r.code, description: r.description, unit: r.unit, supplier_id: r.supplier_id },
                          qty: Math.max(1, r.suggested_order_qty),
                        })),
                      })
                  : undefined
              }
            />
          ))}
        </div>
      )}
      {onOrder.size > 0 && (
        <p className="mt-4 text-xs text-slate-500">
          Parts already on a restock order are left out. See them under{" "}
          <Link href="/purchasing/orders" className="font-medium text-brand-600 hover:underline">
            Restock orders
          </Link>
          .
        </p>
      )}
      <NewOrderModal open={!!draft} onClose={() => setDraft(null)} supplierId={draft?.supplierId} lines={draft?.lines} />
    </div>
  );
}

function InvoiceCard({ g, onRequest }: { g: OrderGroup; onRequest?: () => void }) {
  const [showAll, setShowAll] = useState(false);
  const noSupplier = g.key === "none";
  const LIMIT = 8;

  const amount = (r: Suggestion) => (r.unit_price ?? 0) * r.suggested_order_qty;
  const subtotal = g.items.reduce((s, r) => s + amount(r), 0);
  const sst = subtotal * SST_RATE;
  const total = subtotal + g.shipping + sst;
  const dueSoon = g.items.filter((r) => !r.needs_order).length;

  const shown = showAll ? g.items : g.items.slice(0, LIMIT);

  return (
    <div className={`card overflow-hidden p-0 ${noSupplier ? "opacity-90" : ""}`}>
      {/* header */}
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-3">
        <Truck className={`size-5 ${noSupplier ? "text-slate-400" : "text-brand-600"}`} />
        <div>
          <div className="font-semibold">{g.name}</div>
          <div className="text-xs text-slate-500">
            {g.items.length} {g.items.length === 1 ? "part" : "parts"}
            {!noSupplier && g.leadDays > 0 && <> · lead time ~{g.leadDays} days</>}
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {dueSoon > 0 && <Pill tone="amber">{dueSoon} due soon</Pill>}
          {onRequest && (
            <button className="btn-primary" onClick={onRequest}>
              <ShoppingCart className="size-4" /> Request quotation
            </button>
          )}
        </div>
      </div>

      {noSupplier && (
        <div className="px-4 pt-3 text-xs text-amber-700">No supplier set for these parts — add one on the part page to combine and cost them.</div>
      )}

      {/* items table */}
      <div className="px-4 py-2">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-xs text-slate-500">
              <th className="py-1.5 text-left font-medium">Part</th>
              <th className="py-1.5 text-center font-medium">Qty</th>
              <th className="py-1.5 text-right font-medium">Unit price</th>
              <th className="py-1.5 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.part_id} className="border-b border-slate-50 last:border-0">
                <td className="py-1.5 pr-2">
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <PartCell id={r.part_id} code={r.code} description={r.description} image={r.image_path} />
                    </div>
                    {!r.needs_order && (
                      <span className="shrink-0 rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-700">
                        by {fmtDate(r.order_by_date)} · {daysFromToday(r.order_by_date)}d
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-1.5 text-center tabular-nums">{r.suggested_order_qty}</td>
                <td className="py-1.5 text-right tabular-nums">
                  {r.unit_price == null ? (
                    <span className="text-slate-400">—</span>
                  ) : (
                    <>
                      {money(r.unit_price)}
                      {r.price_estimated && <span className="ml-1 text-xs text-slate-400">est.</span>}
                    </>
                  )}
                </td>
                <td className="py-1.5 text-right font-medium tabular-nums">
                  {r.unit_price == null ? <span className="text-slate-400">—</span> : money(amount(r))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {g.items.length > LIMIT && (
          <button onClick={() => setShowAll((v) => !v)} className="mt-2 text-xs font-medium text-brand-600 hover:underline">
            {showAll ? "Show less" : `Show ${g.items.length - LIMIT} more`}
          </button>
        )}
      </div>

      {/* totals */}
      {!noSupplier && (
        <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-3">
          <div className="ml-auto max-w-xs space-y-1 text-sm">
            <Row label="Subtotal" value={money(subtotal)} />
            <Row label="Shipping" value={money(g.shipping)} />
            <Row label={`SST ${Math.round(SST_RATE * 100)}%`} value={money(sst)} />
            <div className="flex items-center justify-between border-t border-slate-200 pt-1 font-semibold">
              <span>Total{g.anyEstimated && <span className="ml-1 text-xs font-normal text-slate-400">est.</span>}</span>
              <span className="tabular-nums">{money(total)}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between text-slate-600">
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
