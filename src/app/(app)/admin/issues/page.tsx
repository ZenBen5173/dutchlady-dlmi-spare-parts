"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Check, Download, EyeOff, Loader2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Empty, PageHeader, Stat } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import { cn, downloadCsv } from "@/lib/utils";

interface Issue {
  id: number;
  part_id: number | null;
  source_sheet: string | null;
  source_row: number | null;
  field: string | null;
  issue: string;
  raw_value: string | null;
  status: string;
  parts: { code: string; description: string | null } | null;
}

const PAGE = 50;

export default function IssuesPage() {
  const { can, profile } = useApp();
  const [rows, setRows] = useState<Issue[] | null>(null);
  const [field, setField] = useState("");
  const [status, setStatus] = useState("open");
  const [summary, setSummary] = useState<{ field: string; n: number }[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);

  const load = useCallback(async () => {
    const sb = supabaseBrowser();
    let q = sb
      .from("data_issues")
      .select("*, parts(code, description)", { count: "exact" })
      .order("source_sheet")
      .order("source_row")
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (field) q = q.eq("field", field);
    if (status) q = q.eq("status", status);
    const { data, count } = await q;
    setRows((data as Issue[]) ?? []);
    setTotal(count ?? 0);
  }, [field, status, page]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    (async () => {
      const { data } = await supabaseBrowser().from("data_issue_summary").select("field, n").eq("status", "open").order("n", { ascending: false });
      setSummary((data as { field: string; n: number }[]) ?? []);
    })();
  }, [rows]);

  if (!can("admin")) return <Empty title="Admins only" />;

  async function setIssue(i: Issue, s: string) {
    await supabaseBrowser()
      .from("data_issues")
      .update({ status: s, resolved_by: profile.id, resolved_at: new Date().toISOString() })
      .eq("id", i.id);
    load();
  }

  async function exportAll() {
    const { data } = await supabaseBrowser().from("data_issues").select("source_sheet, source_row, field, issue, raw_value, status, parts(code)").limit(5000);
    downloadCsv(
      "dlmi-data-issues.csv",
      (data ?? []).map((r: Record<string, unknown>) => ({ ...r, parts: (r.parts as { code: string } | null)?.code ?? "" })),
    );
  }

  return (
    <div>
      <PageHeader
        title="Data issues"
        subtitle="Rows from the Excel import that could not be fixed automatically. Nothing was deleted."
        actions={
          <button className="btn-secondary" onClick={exportAll}>
            <Download className="size-4" /> Export CSV
          </button>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-5">
        {summary.slice(0, 5).map((s) => (
          <button key={s.field} onClick={() => { setField(s.field === field ? "" : s.field); setPage(0); }} className="text-left">
            <Stat label={s.field} value={s.n} tone={field === s.field ? "blue" : "slate"} hint="open" />
          </button>
        ))}
      </div>
      <div className="mb-3 flex gap-2">
        <select className="input w-auto" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }}>
          <option value="open">Open</option>
          <option value="resolved">Resolved</option>
          <option value="ignored">Ignored</option>
          <option value="">All</option>
        </select>
        {field && (
          <button className="btn-secondary" onClick={() => setField("")}>
            Field: {field} ✕
          </button>
        )}
        <span className="ml-auto self-center text-sm text-slate-500">{total} issues</span>
      </div>
      {rows === null ? (
        <Loader2 className="mx-auto mt-10 size-6 animate-spin text-slate-400" />
      ) : rows.length === 0 ? (
        <Empty icon={Check} title="No issues here" />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500 uppercase">
                <th className="px-4 py-2">Source</th>
                <th className="px-2 py-2">Part</th>
                <th className="px-2 py-2">Field</th>
                <th className="px-2 py-2">Issue</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((i) => (
                <tr key={i.id} className={cn("border-b border-slate-100 last:border-0", i.status !== "open" && "opacity-50")}>
                  <td className="px-4 py-2 whitespace-nowrap text-xs text-slate-500">
                    {i.source_sheet} row {i.source_row}
                  </td>
                  <td className="px-2 py-2">
                    {i.part_id ? (
                      <Link href={`/parts/${i.part_id}`} className="font-mono text-xs text-brand-600 hover:underline">
                        {i.parts?.code}
                      </Link>
                    ) : (
                      "—"
                    )}
                    <div className="line-clamp-1 text-xs text-slate-500">{i.parts?.description}</div>
                  </td>
                  <td className="px-2 py-2 text-xs">{i.field}</td>
                  <td className="px-2 py-2">
                    {i.issue}
                    {i.raw_value && <div className="font-mono text-xs text-slate-400">{i.raw_value}</div>}
                  </td>
                  <td className="px-4 py-2 whitespace-nowrap text-right">
                    {i.status === "open" ? (
                      <>
                        <button className="btn-secondary mr-1 px-2.5 py-1.5" onClick={() => setIssue(i, "resolved")} title="Mark fixed">
                          <Check className="size-4" />
                        </button>
                        <button className="btn-secondary px-2.5 py-1.5" onClick={() => setIssue(i, "ignored")} title="Ignore">
                          <EyeOff className="size-4" />
                        </button>
                      </>
                    ) : (
                      <button className="text-xs text-brand-600" onClick={() => setIssue(i, "open")}>
                        Reopen
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {total > PAGE && (
        <div className="mt-3 flex items-center justify-center gap-3 text-sm">
          <button className="btn-secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <span>
            Page {page + 1} of {Math.ceil(total / PAGE)}
          </span>
          <button className="btn-secondary" disabled={(page + 1) * PAGE >= total} onClick={() => setPage(page + 1)}>
            Next
          </button>
        </div>
      )}
    </div>
  );
}
