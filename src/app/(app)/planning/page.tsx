"use client";
import { useCallback, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { PageHeader, Toast } from "@/components/ui";
import { CombinedTab, ReorderTab } from "@/components/planning/ReorderTabs";
import { DeadStockTab, KitsTab, WearTab } from "@/components/planning/UsageTabs";
import { CalendarTab, ServiceTab, WarrantyTab } from "@/components/planning/PlanTabs";
import { cn } from "@/lib/utils";

const TABS = [
  { key: "reorder", label: "Reorder" },
  { key: "combined", label: "Combined orders" },
  { key: "wear", label: "Wear cycles" },
  { key: "kits", label: "Kits" },
  { key: "service", label: "Service readiness" },
  { key: "warranty", label: "Warranty" },
  { key: "dead", label: "Dead stock" },
  { key: "calendar", label: "Calendar" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

function Planning() {
  const params = useSearchParams();
  const router = useRouter();
  const tab = (TABS.find((t) => t.key === params.get("tab"))?.key ?? "reorder") as TabKey;
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const say = useCallback((msg: string, ok = true) => setToast({ msg, ok }), []);

  return (
    <div>
      <PageHeader title="Planning" subtitle="Order before parts run out, and be ready for every service" />
      <div className="-mx-4 mb-4 overflow-x-auto px-4">
        <div className="flex w-max gap-1 rounded-xl bg-slate-100 p-1">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => router.replace(`/planning?tab=${t.key}`, { scroll: false })}
              className={cn(
                "rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap",
                tab === t.key ? "bg-white text-brand-700 shadow-sm" : "text-slate-600 hover:text-slate-900",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      {tab === "reorder" && <ReorderTab toast={say} />}
      {tab === "combined" && <CombinedTab />}
      {tab === "wear" && <WearTab />}
      {tab === "kits" && <KitsTab toast={say} />}
      {tab === "service" && <ServiceTab toast={say} />}
      {tab === "warranty" && <WarrantyTab toast={say} />}
      {tab === "dead" && <DeadStockTab />}
      {tab === "calendar" && <CalendarTab toast={say} />}
      <Toast msg={toast?.msg ?? null} kind={toast?.ok === false ? "err" : "ok"} onDone={() => setToast(null)} />
    </div>
  );
}

export default function PlanningPage() {
  return (
    <Suspense>
      <Planning />
    </Suspense>
  );
}
