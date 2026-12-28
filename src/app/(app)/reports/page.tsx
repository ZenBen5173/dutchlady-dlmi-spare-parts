"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { ChartPie, Layers, PiggyBank, Wrench } from "lucide-react";
import { CatalogueGrid, ViewTabs, type CatalogueView } from "@/components/gustflow-table/components/CatalogueGrid";
import type { CatalogueDef, ColumnDef } from "@/components/gustflow-table/types";
import { MachineHealthChart } from "@/components/MachineHealthChart";
import { PartRow } from "@/components/PartRow";
import { AbcReport } from "@/components/reports/AbcReport";
import { Loading } from "@/components/reports/common";
import { MachineChecks } from "@/components/reports/MachineChecks";
import { SavedSoFar } from "@/components/reports/SavedSoFar";
import { SavingsReport } from "@/components/reports/SavingsReport";
import { ServiceReadiness } from "@/components/ServiceReadiness";
import { RunoutList } from "@/components/stock/RunoutList";
import { StockDonuts, useStockKpis } from "@/components/stock/StockDonuts";
import { PageHeader } from "@/components/ui";
import { UnderlineTabs } from "@/components/ui/underline-tabs";
import { signImageUrls } from "@/lib/images";
import { useLastSeen } from "@/lib/lastSeen";
import { supabaseBrowser } from "@/lib/supabase/client";
import { switchTab } from "@/lib/switchTab";
import type { Part } from "@/lib/types";
import { useStoreRisk } from "@/lib/useStoreRisk";

interface ByMachine {
  machine: string;
  parts: number;
  out_of_stock: number;
  at_risk: number;
  in_stock: number;
}
interface TopPart {
  part_id: number;
  code: string;
  description: string | null;
  qty_out: number;
  image_path: string | null;
  photo?: string;
  stock: string;
}

const TOP_VIEW_KEY = "dlmi-top-parts-view";
const TOP_COLUMNS: ColumnDef[] = [{ key: "name", label: "Part", type: "title" }];
const TOP_CARD: CatalogueDef = {
  image: (row) => row.photo as string | undefined,
  chips: (row) => [{ label: `${(row.qty_out as number).toLocaleString()} taken` }],
};

/** The eight parts with the most units taken, with their photos and stock (the usage view has neither). */
async function loadTopParts(): Promise<TopPart[]> {
  const sb = supabaseBrowser();
  const { data } = await sb
    .from("usage_by_part")
    .select("part_id, code, description, qty_out")
    .order("qty_out", { ascending: false })
    .limit(8);
  const top = (data ?? []) as TopPart[];
  if (!top.length) return [];
  const { data: parts } = await sb
    .from("parts")
    .select("id, image_path, qty_on_hand, qty_unknown, unit")
    .in("id", top.map((p) => p.part_id));
  const byId = new Map((parts ?? []).map((p) => [p.id as number, p as Pick<Part, "image_path" | "qty_on_hand" | "qty_unknown" | "unit">]));
  const urls = await signImageUrls([...byId.values()].map((p) => p.image_path).filter((x): x is string => !!x));
  return top.map((t) => {
    const p = byId.get(t.part_id);
    return {
      ...t,
      image_path: p?.image_path ?? null,
      photo: urls.get(p?.image_path ?? ""),
      stock: !p ? "—" : p.qty_unknown ? "Unknown" : `${p.qty_on_hand} ${p.unit}`,
    };
  });
}

/** The full stock view: everything the dashboard showed before the home page replaced it. */
function Overview() {
  const kpi = useStockKpis();
  const store = useStoreRisk();
  const router = useRouter();
  const [byMachine, setByMachine] = useLastSeen<ByMachine[]>("reports-by-machine", []);
  const [topParts, setTopParts] = useLastSeen<TopPart[]>("reports-top-parts", []);
  const [ready, setReady] = useLastSeen("reports-ready", false);
  const [topView, setTopView] = useState<CatalogueView>("catalogue");
  // remembered while the app is open, like the other Catalogue / Table pages; read after mount because the server has no storage
  useEffect(() => {
    try {
      if (sessionStorage.getItem(TOP_VIEW_KEY) === "table") setTopView("table");
    } catch {
      // storage unavailable: keep the catalogue
    }
  }, []);
  const pickTopView = (v: CatalogueView) => {
    setTopView(v);
    try {
      sessionStorage.setItem(TOP_VIEW_KEY, v);
    } catch {
      // storage unavailable: it lasts until the page closes
    }
  };

  useEffect(() => {
    Promise.all([supabaseBrowser().from("stock_by_machine").select("*"), loadTopParts()]).then(([m, tp]) => {
      setByMachine(m.data ?? []);
      setTopParts(tp);
      setReady(true);
    });
  }, [setByMachine, setTopParts, setReady]);

  // "what will run out next" on Home links to that list, which is only on the page once the data is in
  useEffect(() => {
    if (ready && location.hash === "#run-out") document.getElementById("run-out")?.scrollIntoView({ block: "start" });
  }, [ready]);

  if (!ready) return <Loading what="overview" />;

  return (
    <div className="space-y-4">
      <StockDonuts kpi={kpi} store={store} />

      <div className="card min-w-0 overflow-hidden p-4">
        <h2 className="mb-4 section-title">Stock health by machine</h2>
        <MachineHealthChart data={byMachine} />
      </div>

      <ServiceReadiness />

      <RunoutList store={store} />

      <section className="card p-4">
        <h2 className="mb-2 section-title">Most used parts</h2>
        {topParts.length > 0 && (
          <div className="mb-4 border-b border-border">
            <ViewTabs id="top-parts" view={topView} onView={pickTopView} />
          </div>
        )}
        {topParts.length && topView === "table" ? (
          <div className="-mx-4 -mt-2 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="table-head">
                  <th className="py-2 pr-2 pl-4">Part</th>
                  <th className="px-4 py-2 whitespace-nowrap">Taken</th>
                  <th className="px-4 py-2 whitespace-nowrap">In stock</th>
                </tr>
              </thead>
              <tbody>
                {topParts.map((p, i) => (
                  <PartRow key={p.part_id} id={p.part_id} name={p.description ?? p.code} image={p.image_path} index={i}>
                    <td className="px-4 py-2 whitespace-nowrap tabular-nums">{p.qty_out.toLocaleString()}</td>
                    <td className="px-4 py-2 whitespace-nowrap tabular-nums">{p.stock}</td>
                  </PartRow>
                ))}
              </tbody>
            </table>
          </div>
        ) : topParts.length ? (
          <CatalogueGrid
            className="grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(220px,1fr))]"
            rows={topParts.map((p) => ({ ...p, name: p.description ?? p.code }))}
            columns={TOP_COLUMNS}
            def={TOP_CARD}
            rowId={(row) => String(row.part_id)}
            onRowClick={(row) => router.push(`/parts/${row.part_id}`)}
          />
        ) : (
          <p className="text-sm text-slate-500">No withdrawals yet.</p>
        )}
      </section>
    </div>
  );
}

const TABS = [
  { id: "overview", label: "Overview", icon: ChartPie },
  { id: "abc", label: "ABC analysis", icon: Layers },
  { id: "savings", label: "Savings", icon: PiggyBank },
  { id: "machines", label: "Machine check", icon: Wrench },
] as const;
type Tab = (typeof TABS)[number]["id"];

function Reports() {
  const param = useSearchParams().get("tab");
  const tab: Tab = TABS.find((t) => t.id === param)?.id ?? "overview";
  return (
    <div>
      <PageHeader title="Reports" />
      <UnderlineTabs label="Reports" tabs={[...TABS]} value={tab} onChange={(t) => switchTab(`/reports?tab=${t}`)} />
      {tab === "overview" && <Overview />}
      {tab === "abc" && <AbcReport />}
      {tab === "machines" && <MachineChecks />}
      {tab === "savings" && (
        <div className="space-y-10">
          <SavedSoFar />
          <SavingsReport />
        </div>
      )}
    </div>
  );
}

export default function ReportsPage() {
  return (
    <Suspense>
      <Reports />
    </Suspense>
  );
}
