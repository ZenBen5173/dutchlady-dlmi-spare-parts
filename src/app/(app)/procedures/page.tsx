"use client";
import { useEffect, useState } from "react";
import { BadgeCheck, ChevronDown, Pencil, Printer, Save } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { PageHeader, Toast } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import { cn, errMsg, fmtDate } from "@/lib/utils";

interface Procedure {
  id: number;
  doc_no: string;
  title: string;
  version: string;
  status: string;
  approved_on: string | null;
  approved_by: string | null;
  purpose: string | null;
  steps: string[];
  updated_at: string;
}

export default function ProceduresPage() {
  const { can, profile } = useApp();
  const [rows, setRows] = useState<Procedure[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const [edit, setEdit] = useState<{ id: number; title: string; purpose: string; steps: string } | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const admin = can("admin");

  const load = async () => {
    const { data } = await supabaseBrowser().from("procedures").select("*").order("doc_no");
    setRows((data as Procedure[]) ?? []);
  };
  useEffect(() => {
    load();
  }, []);

  async function save() {
    if (!edit) return;
    const p = rows.find((r) => r.id === edit.id)!;
    const [maj, min] = p.version.split(".").map(Number);
    const { error } = await supabaseBrowser()
      .from("procedures")
      .update({
        title: edit.title,
        purpose: edit.purpose,
        steps: edit.steps.split("\n").map((s) => s.trim()).filter(Boolean),
        version: `${maj}.${(min || 0) + 1}`,
        status: "draft",
        approved_on: null,
        approved_by: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", edit.id);
    if (error) return setToast({ msg: errMsg(error), ok: false });
    setEdit(null);
    setToast({ msg: "Saved as a new draft version", ok: true });
    load();
  }

  async function approve(p: Procedure) {
    const { error } = await supabaseBrowser()
      .from("procedures")
      .update({ status: "approved", approved_on: new Date().toISOString().slice(0, 10), approved_by: profile.full_name })
      .eq("id", p.id);
    if (error) return setToast({ msg: errMsg(error), ok: false });
    load();
  }

  return (
    <div>
      <PageHeader
        title="Procedures"
        subtitle="How the store works, step by step"
        actions={
          <button className="btn-secondary no-print" onClick={() => window.print()}>
            <Printer className="size-4" /> Print all
          </button>
        }
      />
      <div className="space-y-3">
        {rows.map((p) => {
          const isOpen = open === p.id;
          return (
            <div key={p.id} className="card print-break p-4">
              <button className="flex w-full items-start gap-3 text-left" onClick={() => setOpen(isOpen ? null : p.id)}>
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-xs text-slate-500">
                    {p.doc_no} · v{p.version}
                  </div>
                  <div className="font-semibold">{p.title}</div>
                </div>
                <span
                  className={cn(
                    "chip",
                    p.status === "approved" ? "bg-emerald-100 text-emerald-800 ring-emerald-200" : "bg-amber-100 text-amber-800 ring-amber-200",
                  )}
                >
                  {p.status === "approved" ? `Approved ${fmtDate(p.approved_on)}` : "Draft"}
                </span>
                <ChevronDown className={cn("no-print size-5 text-slate-400 transition", isOpen && "rotate-180")} />
              </button>
              <div className={cn("mt-3", !isOpen && "hidden print:block")}>
                {edit?.id === p.id ? (
                  <div className="space-y-2">
                    <input className="input" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
                    <textarea className="input min-h-16" value={edit.purpose} onChange={(e) => setEdit({ ...edit, purpose: e.target.value })} placeholder="Purpose" />
                    <label className="label">Steps, one per line</label>
                    <textarea className="input min-h-48 font-mono text-xs" value={edit.steps} onChange={(e) => setEdit({ ...edit, steps: e.target.value })} />
                    <div className="flex justify-end gap-2">
                      <button className="btn-secondary" onClick={() => setEdit(null)}>
                        Cancel
                      </button>
                      <button className="btn-primary" onClick={save}>
                        <Save className="size-4" /> Save new version
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {p.purpose && <p className="mb-2 text-sm text-slate-600">{p.purpose}</p>}
                    <ol className="list-decimal space-y-1 pl-5 text-sm">
                      {p.steps.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ol>
                    <div className="mt-3 text-xs text-slate-500">
                      {p.status === "approved" ? `Approved by ${p.approved_by} on ${fmtDate(p.approved_on)}` : "Not yet approved"} · last changed{" "}
                      {fmtDate(p.updated_at)}
                    </div>
                    {admin && (
                      <div className="no-print mt-3 flex gap-2">
                        <button
                          className="btn-secondary"
                          onClick={() => setEdit({ id: p.id, title: p.title, purpose: p.purpose ?? "", steps: p.steps.join("\n") })}
                        >
                          <Pencil className="size-4" /> Edit
                        </button>
                        {p.status !== "approved" && (
                          <button className="btn-primary" onClick={() => approve(p)}>
                            <BadgeCheck className="size-4" /> Approve
                          </button>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <Toast msg={toast?.msg ?? null} kind={toast?.ok === false ? "err" : "ok"} onDone={() => setToast(null)} />
    </div>
  );
}
