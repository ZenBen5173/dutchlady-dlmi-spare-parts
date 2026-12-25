"use client";
import { useCallback, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { PageHeader, Toast } from "@/components/ui";
import { CombinedTab, ReorderTab } from "@/components/planning/ReorderTabs";
import { DowntimeTab } from "@/components/planning/DowntimeTab";
import { KitsTab } from "@/components/planning/UsageTabs";
import { WarrantyTab } from "@/components/planning/PlanTabs";
import { switchTab } from "@/lib/switchTab";
import { cn } from "@/lib/utils";

const TABS = [
  { key: "reorder", label: "Reorder" },
  { key: "downtime", label: "Downtime" },
  { key: "combined", label: "Combined orders" },
  { key: "kits", label: "Kits" },
  { key: "warranty", label: "Warranty" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

function Planning() {
  const params = useSearchParams();
  const tab = (TABS.find((t) => t.key === params.get("tab"))?.key ?? "reorder") as TabKey;
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const say = useCallback((msg: string, ok = true) => setToast({ msg, ok }), []);

  return (
    <div>
      <PageHeader title="Planning" />
      <div className="-mx-4 mb-4 overflow-x-auto px-4">
        <div className="flex w-max gap-1 rounded-xl bg-slate-100 p-1">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => switchTab(`/planning?tab=${t.key}`)}
              className={cn(
                "rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap",
                tab === t.key ? "bg-card text-brand-700 shadow-sm" : "text-slate-600 hover:text-slate-900",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      {tab === "reorder" && <ReorderTab toast={say} />}
      {tab === "downtime" && <DowntimeTab toast={say} />}
      {tab === "combined" && <CombinedTab />}
      {tab === "kits" && <KitsTab toast={say} />}
      {tab === "warranty" && <WarrantyTab toast={say} />}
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
