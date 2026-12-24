"use client";
import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Loader2, Printer } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { supabaseBrowser } from "@/lib/supabase/client";
import { fmtDate } from "@/lib/utils";
import { isDemo } from "@/lib/demo/flag";

interface Row {
  id: number;
  created_at: string;
  type: string;
  qty: number;
  balance_after: number | null;
  actor_name: string | null;
  reason: string | null;
  status: string;
  source: string;
  is_simulated: boolean;
  parts: { code: string; description: string | null };
  machines: { name: string } | null;
  stations: { name: string } | null;
}

const TYPE_LABEL: Record<string, string> = { take: "Taken", return: "Returned", receive: "Received", count_adjust: "Count adjust", import: "Imported" };

function Report() {
  const sp = useSearchParams();
  const { profile } = useApp();
  const [includeSim, setIncludeSim] = useState(isDemo());
  const [rows, setRows] = useState<Row[] | null>(null);
  const type = sp.get("type") ?? "";
  const from = sp.get("from") ?? "";
  const to = sp.get("to") ?? "";
  const code = sp.get("code") ?? "";

  useEffect(() => {
    setRows(null);
    let q = supabaseBrowser()
      .from("stock_movements")
      .select("id, created_at, type, qty, balance_after, actor_name, reason, status, source, is_simulated, parts!inner(code, description), machines(name), stations(name)")
      .order("created_at", { ascending: true })
      .limit(2000);
    if (!includeSim) q = q.eq("is_simulated", false);
    if (type) q = q.eq("type", type);
    if (from) q = q.gte("created_at", from);
    if (to) q = q.lte("created_at", `${to}T23:59:59`);
    if (code) q = q.ilike("parts.code", `%${code}%`);
    q.then(({ data }) => setRows((data as unknown as Row[]) ?? []));
  }, [includeSim, type, from, to, code]);

  const summary = useMemo(() => {
    const byType = new Map<string, { n: number; units: number }>();
    for (const r of rows ?? []) {
      const s = byType.get(r.type) ?? { n: 0, units: 0 };
      s.n++;
      s.units += Math.abs(r.qty);
      byType.set(r.type, s);
    }
    return byType;
  }, [rows]);

  const period =
    from || to ? `${from ? fmtDate(from) : "start of records"} to ${to ? fmtDate(to) : "today"}` : rows?.length ? `${fmtDate(rows[0].created_at)} to ${fmtDate(rows[rows.length - 1].created_at)}` : "all records";

  return (
    <div className="light mx-auto max-w-4xl bg-white text-slate-900">
      <div className="no-print mb-4 flex flex-wrap items-center gap-2">
        <Link href="/history" className="btn-secondary">
          <ArrowLeft className="size-4" /> Back
        </Link>
        {!isDemo() && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={includeSim} onChange={(e) => setIncludeSim(e.target.checked)} /> Include simulated demo records
          </label>
        )}
        <button className="btn-primary ml-auto" onClick={() => window.print()} disabled={!rows}>
          <Printer className="size-4" /> Print / Save as PDF
        </button>
      </div>

      <header className="mb-4 border-b-2 border-slate-900 pb-3">
        <div className="text-xs font-semibold tracking-widest text-slate-500 uppercase">Dutch Lady Milk Industries · Engineering Store</div>
        <h1 className="text-2xl font-bold">Spare parts movement audit report</h1>
        <div className="mt-1 grid grid-cols-2 gap-x-6 text-sm sm:grid-cols-4">
          <div>
            <span className="text-slate-500">Period:</span> {period}
          </div>
          <div>
            <span className="text-slate-500">Type:</span> {type ? TYPE_LABEL[type] : "All"}
          </div>
          <div>
            <span className="text-slate-500">Part filter:</span> {code || "None"}
          </div>
          <div>
            <span className="text-slate-500">Generated:</span> {fmtDate(new Date().toISOString(), true)} by {profile.full_name}
          </div>
        </div>
        {includeSim && <div className="mt-2 text-xs font-semibold text-amber-700">{isDemo() ? "Includes sample records." : "Includes simulated demo records, marked “SIM”."} Not for a real audit.</div>}
      </header>

      {!rows ? (
        <Loader2 className="mx-auto size-6 animate-spin text-slate-400" />
      ) : (
        <>
          <section className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
            <div className="rounded-lg border border-slate-300 p-2">
              <div className="text-xs text-slate-500">Movements</div>
              <div className="text-xl font-bold">{rows.length}</div>
            </div>
            {[...summary.entries()].map(([t, s]) => (
              <div key={t} className="rounded-lg border border-slate-300 p-2">
                <div className="text-xs text-slate-500">{TYPE_LABEL[t] ?? t}</div>
                <div className="text-xl font-bold">
                  {s.units} <span className="text-xs font-normal text-slate-500">units / {s.n}</span>
                </div>
              </div>
            ))}
          </section>

          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="border-y border-slate-900 text-left">
                <th className="py-1 pr-2">Date / time</th>
                <th className="py-1 pr-2">Part</th>
                <th className="py-1 pr-2">Type</th>
                <th className="py-1 pr-2 text-right">Qty</th>
                <th className="py-1 pr-2 text-right">Bal.</th>
                <th className="py-1 pr-2">By</th>
                <th className="py-1 pr-2">Machine / station</th>
                <th className="py-1">Reason</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-slate-200 align-top" style={{ breakInside: "avoid" }}>
                  <td className="py-1 pr-2 whitespace-nowrap">{fmtDate(r.created_at, true)}</td>
                  <td className="py-1 pr-2">
                    <div className="font-mono">{r.parts.code}</div>
                    <div className="text-slate-500">{r.parts.description}</div>
                  </td>
                  <td className="py-1 pr-2 whitespace-nowrap">
                    {TYPE_LABEL[r.type] ?? r.type}
                    {r.status === "pending" && " (pending)"}
                    {r.is_simulated && !isDemo() && <b className="ml-1 text-amber-700">SIM</b>}
                  </td>
                  <td className="py-1 pr-2 text-right tabular-nums">{r.qty}</td>
                  <td className="py-1 pr-2 text-right tabular-nums">{r.balance_after ?? "—"}</td>
                  <td className="py-1 pr-2">{r.actor_name ?? "—"}</td>
                  <td className="py-1 pr-2">
                    {r.machines?.name ?? "—"}
                    {r.stations ? ` / ${r.stations.name}` : ""}
                  </td>
                  <td className="py-1">{r.reason ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 2000 && <p className="mt-2 text-xs text-slate-500">Showing the first 2,000 movements. Narrow the date range for the rest.</p>}

          <section className="mt-10 grid grid-cols-2 gap-10 text-sm" style={{ breakInside: "avoid" }}>
            {["Prepared by (Storekeeper)", "Verified by (Engineering Manager)"].map((l) => (
              <div key={l}>
                <div className="h-12 border-b border-slate-900" />
                <div className="mt-1">{l}</div>
                <div className="text-xs text-slate-500">Name / signature / date</div>
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  );
}

export default function PrintPage() {
  return (
    <Suspense>
      <Report />
    </Suspense>
  );
}
