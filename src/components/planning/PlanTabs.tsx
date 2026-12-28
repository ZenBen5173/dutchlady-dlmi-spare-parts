"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { PhoneCard } from "@/components/PhoneCard";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errMsg, fmtDate } from "@/lib/utils";
import { HelpPopover } from "@/components/ui/help-popover";
import { SheenRing } from "@/components/ui/sheen-ring";
import { WARRANTY_STATUS_ORDER, warrantyStatus } from "@/components/ui/status-badge";
import { Loading, PartCell, Pill, Table, TabHeader, td } from "./common";

type Toast = (m: string, ok?: boolean) => void;

interface Claim {
  movement_id: number;
  part_id: number;
  code: string;
  description: string | null;
  image_path: string | null;
  machine_id: number | null;
  failed_on: string;
  installed_on: string;
  days_in_service: number;
  warranty_months: number;
  supplier_name: string | null;
  reason: string | null;
  claim_status: string;
}
interface Quality {
  supplier_id: number;
  supplier_name: string;
  early_failures: number;
  parts_affected: number;
  avg_days_in_service: number;
}

const CLAIM_TONE: Record<string, "amber" | "blue" | "green" | "slate" | "red"> = {
  claimable: "amber",
  claimed: "blue",
  approved: "green",
  rejected: "red",
  not_claimed: "slate",
};

/** Donut colour for each warranty status. */
const WARRANTY_TINT: Record<string, string> = {
  "Under warranty": "#10b981",
  "Expiring soon": "#f59e0b",
  Expired: "#64748b",
  "Not fitted yet": "#a8b2c0",
  "No warranty set": "#cbd5e1",
};

export function WarrantyTab({ toast }: { toast: Toast }) {
  const { can, machineName } = useApp();
  const [rows, setRows] = useState<Claim[] | null>(null);
  const [quality, setQuality] = useState<Quality[]>([]);
  // every part's warranty standing, for the donut
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const load = async () => {
    const sb = supabaseBrowser();
    const [c, q] = await Promise.all([
      sb.from("warranty_candidates").select("*").order("failed_on", { ascending: false }),
      sb.from("supplier_quality").select("*"),
    ]);
    setRows((c.data as Claim[]) ?? []);
    setQuality((q.data as Quality[]) ?? []);
  };
  useEffect(() => {
    load();
    // part warranty standing: last-used date (part_risk) against each part's warranty months
    (async () => {
      const sb = supabaseBrowser();
      const lastBy = new Map<number, string | null>();
      for (let from = 0; from < 6000; from += 1000) {
        const { data, error } = await sb.from("part_risk").select("part_id, last_out").range(from, from + 999);
        if (error || !data) break;
        for (const r of data as { part_id: number; last_out: string | null }[]) lastBy.set(r.part_id, r.last_out);
        if (data.length < 1000) break;
      }
      const tally: Record<string, number> = {};
      for (const s of WARRANTY_STATUS_ORDER) tally[s] = 0;
      for (let from = 0; from < 6000; from += 1000) {
        const { data, error } = await sb.from("parts").select("id, warranty_months").eq("active", true).range(from, from + 999);
        if (error || !data) break;
        for (const p of data as { id: number; warranty_months: number | null }[]) {
          const st = warrantyStatus(p.warranty_months, lastBy.get(p.id) ?? null);
          tally[st.label] = (tally[st.label] ?? 0) + 1;
        }
        if (data.length < 1000) break;
      }
      setCounts(tally);
    })();
  }, []);

  async function setStatus(r: Claim, status: string) {
    const { error } = await supabaseBrowser()
      .from("warranty_claims")
      .upsert({ movement_id: r.movement_id, status, updated_at: new Date().toISOString() });
    if (error) toast(errMsg(error), false);
    else load();
  }

  if (!rows) return <Loading />;
  const claimable = rows.filter((r) => r.claim_status === "claimable").length;
  const inProgress = rows.filter((r) => r.claim_status === "claimed" || r.claim_status === "approved").length;
  const repeatSuppliers = quality.filter((q) => q.early_failures > 1).length;
  // these are parts of one whole (every part's warranty standing) → donut
  const segments = WARRANTY_STATUS_ORDER.map((label) => ({ label, value: counts?.[label] ?? 0, tint: WARRANTY_TINT[label] }));
  // these are NOT parts of that whole, so they stay as plain figures beside it
  const sideFigures = [
    { label: "Under-warranty failures", value: rows.length },
    { label: "Claimable now", value: claimable },
    { label: "Claims sent or approved", value: inProgress },
    { label: "Suppliers with repeat early failures", value: repeatSuppliers },
  ];
  const claim = (r: Claim) =>
    can("buyer", "admin") ? (
      <select className="input w-full sm:w-auto sm:py-1 sm:text-xs" aria-label={`Claim for ${r.code}`} value={r.claim_status} onChange={(e) => setStatus(r, e.target.value)}>
        <option value="claimable">Claimable</option>
        <option value="claimed">Claim sent</option>
        <option value="approved">Approved</option>
        <option value="rejected">Rejected</option>
        <option value="not_claimed">Not claiming</option>
      </select>
    ) : (
      <Pill tone={CLAIM_TONE[r.claim_status] ?? "slate"}>{r.claim_status.replace("_", " ")}</Pill>
    );
  return (
    <div className="space-y-6">
      <TabHeader
        title="Warranty"
        line="Parts that failed while still under warranty, so you can claim them back from the supplier."
      >
        <p>When a part fails, we check how long it had been in service against its warranty period.</p>
        <p>Failures inside the warranty are listed here as claimable, and suppliers whose parts keep failing early are flagged.</p>
      </TabHeader>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card min-w-0 p-5">
          <h3 className="mb-3 section-title">Warranty cover across parts</h3>
          {counts ? <SheenRing caption="parts" segments={segments} /> : <Loading />}
        </section>
        <section className="card grid grid-cols-2 gap-2 p-4">
          {sideFigures.map((t) => (
            <div key={t.label} className="flex flex-col justify-center rounded-xl bg-slate-50 p-3 text-center">
              <div className="figure">{t.value}</div>
              <div className="mt-1 text-xs text-slate-500">{t.label}</div>
            </div>
          ))}
        </section>
      </div>
      <div>
        {/* a phone shows each failure as a card, with the claim in sight */}
        <ul className="space-y-3 sm:hidden">
          {rows.map((r) => {
            const cover = r.warranty_months * 30;
            return (
              <li key={r.movement_id}>
                <PhoneCard
                  more={[
                    ["Installed", fmtDate(r.installed_on)],
                    ["Failed", fmtDate(r.failed_on)],
                    ["Supplier", r.supplier_name ?? "—"],
                    ["Reason", r.reason ?? "—"],
                  ]}
                >
                  <div className="flex items-start justify-between gap-3">
                    <PartCell id={r.part_id} code={r.code} description={r.description} image={r.image_path} />
                    <Pill tone="slate">{machineName(r.machine_id)}</Pill>
                  </div>
                  <p className="mt-3 text-sm">
                    Lasted <b className="font-semibold">{r.days_in_service}</b> of {cover} days
                  </p>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <div className="h-full rounded-full bg-red-600" style={{ width: `${Math.min(100, (r.days_in_service / Math.max(1, cover)) * 100)}%` }} />
                  </div>
                  <div className="mt-3">
                    <p className="mb-1 text-xs text-muted-foreground">Claim</p>
                    {claim(r)}
                  </div>
                </PhoneCard>
              </li>
            );
          })}
          {rows.length === 0 && <li className="card p-8 text-center text-sm text-slate-500">Nothing to show yet.</li>}
        </ul>
        <div className="max-sm:hidden">
        <Table
          head={[
            "Part",
            "Machine",
            "Installed",
            "Failed",
            <>Lasted <HelpPopover label="What does Lasted mean?" iconClassName="size-3.5"><p>How long the part was in service before it failed, next to its warranty period. Less than the warranty means you can claim it.</p></HelpPopover></>,
            "Supplier",
            "Claim",
          ]}
          empty={rows.length === 0}
        >
          {rows.map((r) => (
            <tr key={r.movement_id}>
              <td className={td}>
                <PartCell id={r.part_id} code={r.code} description={r.description} image={r.image_path} />
              </td>
              <td className={`${td} text-xs`}>{machineName(r.machine_id)}</td>
              <td className={`${td} whitespace-nowrap`}>{fmtDate(r.installed_on)}</td>
              <td className={`${td} whitespace-nowrap`}>
                {fmtDate(r.failed_on)}
                {r.reason && <div className="text-xs text-slate-500">{r.reason}</div>}
              </td>
              <td className={`${td} whitespace-nowrap`}>
                {r.days_in_service} d <span className="text-xs text-slate-500">of {r.warranty_months * 30}</span>
              </td>
              <td className={`${td} max-w-36 truncate text-xs`}>{r.supplier_name ?? "—"}</td>
              <td className={td}>
                {claim(r)}
              </td>
            </tr>
          ))}
        </Table>
        </div>
      </div>
      <div>
        <h3 className="mb-2 section-title">Supplier quality</h3>
        <Table head={["Supplier", "Early failures", "Parts affected", "Average life"]} empty={quality.length === 0}>
          {quality.map((q) => (
            <tr key={q.supplier_id}>
              <td className={td}>{q.supplier_name}</td>
              <td className={td}>{q.early_failures}</td>
              <td className={td}>{q.parts_affected}</td>
              <td className={td}>{q.avg_days_in_service} days</td>
            </tr>
          ))}
        </Table>
      </div>
    </div>
  );
}
