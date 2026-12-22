"use client";
import { useSearchParams } from "next/navigation";
import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, ArrowLeftRight, FileText, Settings, Tag, Truck } from "lucide-react";
import { MovementModal } from "@/components/MovementModal";
import { DocumentsTab } from "@/components/part/DocumentsTab";
import { PartHeader } from "@/components/part/PartHeader";
import { PriceTab } from "@/components/part/PriceTab";
import { SettingsTab } from "@/components/part/SettingsTab";
import { StockMovementTab } from "@/components/part/StockMovementTab";
import { SuppliersTab } from "@/components/part/SuppliersTab";
import { UsageTab } from "@/components/part/UsageTab";
import { usePartData } from "@/components/part/usePartData";
import { Loading } from "@/components/planning/common";
import { Toast } from "@/components/ui";
import { BackLink } from "@/components/ui/back-link";
import { UnderlineTabs, type UnderlineTab } from "@/components/ui/underline-tabs";
import type { Part } from "@/lib/types";
import { useScrollRestore } from "@/lib/useScrollRestore";

type Tab = "usage" | "stock" | "prices" | "suppliers" | "documents" | "settings";
const TABS: UnderlineTab<Tab>[] = [
  { id: "usage", label: "Usage and prediction", icon: Activity },
  { id: "stock", label: "Stock movement", icon: ArrowLeftRight },
  { id: "prices", label: "Price history", icon: Tag },
  { id: "suppliers", label: "Suppliers", icon: Truck },
  { id: "documents", label: "Documents", icon: FileText },
  { id: "settings", label: "Settings", icon: Settings },
];

/** Keeps the open tab in the address, so Back from an order lands on the same tab. */
function setParam(key: string, value: string | null) {
  const q = new URLSearchParams(window.location.search);
  if (value) q.set(key, value);
  else q.delete(key);
  const s = q.toString();
  window.history.replaceState(null, "", window.location.pathname + (s ? `?${s}` : ""));
}

export default function PartDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <PartPage key={id} partId={Number(id)} />;
}

function PartPage({ partId }: { partId: number }) {
  const query = useSearchParams();
  const tab = TABS.find((t) => t.id === query.get("tab"))?.id ?? "usage";
  const { part, codes, moves, risk, task, orders, entries, documents, missing, failed, load } = usePartData(partId);
  const [modal, setModal] = useState<"take" | "return" | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [edits, setEdits] = useState<Partial<Part>>({});
  const say = useCallback((msg: string, ok: boolean) => setToast({ msg, ok }), []);
  const movable = useMemo(() => (part ? [part] : []), [part]);
  useScrollRestore(`part-${partId}`, !!part && !!moves && !!orders);

  // on a phone, slide the row of tabs so the open one is in view
  const tabRow = useRef<HTMLDivElement>(null);
  const shown = !!part;
  useEffect(() => {
    const row = tabRow.current;
    const on = row?.querySelector<HTMLElement>("[aria-current=page]");
    if (row && on) row.scrollLeft += on.getBoundingClientRect().left - row.getBoundingClientRect().left - 16;
  }, [tab, shown]);

  if (!part)
    return (
      <div>
        <BackLink fallback="/parts" label="Parts" />
        {failed ? <p className="mt-6 text-sm text-red-700">This part could not be loaded: {failed}</p> : part === null ? <p className="mt-6 text-sm text-muted-foreground">This part was not found.</p> : <Loading />}
      </div>
    );

  return (
    <div className="flex flex-col gap-4">
      <div className="self-start">
        <BackLink fallback="/parts" label="Parts" />
      </div>
      {failed && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          Some of this page could not be loaded, so it may be incomplete: {failed}{" "}
          <button className="font-medium underline" onClick={load}>
            Try again
          </button>
        </p>
      )}
      <PartHeader part={part} codes={codes} risk={risk} task={task} more={query.get("more") === "1"} onMore={(open) => setParam("more", open ? "1" : null)} onMove={setModal} reload={load} say={say} />

      <section className="card min-w-0 p-4">
        {/* on a phone the row of tabs slides sideways */}
        <div ref={tabRow} className="no-native-scrollbar -mx-4 overflow-x-auto overflow-y-hidden px-4 whitespace-nowrap [&>nav]:w-max [&>nav]:min-w-full">
          <UnderlineTabs tabs={TABS} value={tab} onChange={(t) => setParam("tab", t === "usage" ? null : t)} label="Part views" />
        </div>
        {tab === "usage" && <UsageTab part={part} risk={risk} moves={moves} />}
        {tab === "stock" && <StockMovementTab part={part} moves={moves} orders={orders} />}
        {tab === "prices" && <PriceTab part={part} entries={entries} orders={orders} missing={missing.prices} reload={load} say={say} />}
        {tab === "suppliers" && <SuppliersTab part={part} entries={entries} missing={missing.prices} reload={load} say={say} />}
        {tab === "documents" && <DocumentsTab part={part} documents={documents} missing={missing.documents} reload={load} say={say} />}
        {tab === "settings" && <SettingsTab part={part} risk={risk} edits={edits} setEdits={setEdits} reload={load} say={say} />}
      </section>

      <MovementModal open={!!modal} onClose={() => setModal(null)} parts={movable} initialType={modal ?? "take"} onDone={(msg, ok) => setToast({ msg, ok })} />
      <Toast msg={toast?.msg ?? null} kind={toast?.ok === false ? "err" : "ok"} onDone={() => setToast(null)} />
    </div>
  );
}
