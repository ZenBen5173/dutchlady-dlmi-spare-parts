"use client";
import { useEffect, useState } from "react";
import { Printer, Save } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Modal, PageHeader, Toast } from "@/components/ui";
import { ProcedureTower, type Procedure } from "@/components/ProcedureTower";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errMsg, fmtDate } from "@/lib/utils";


export default function ProceduresPage() {
  const { can, profile } = useApp();
  const [rows, setRows] = useState<Procedure[]>([]);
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

      <div className="no-print">
        <ProcedureTower
          rows={rows}
          admin={admin}
          onEdit={(p) => setEdit({ id: p.id, title: p.title, purpose: p.purpose ?? "", steps: p.steps.join("\n") })}
          onApprove={approve}
        />
      </div>

      {/* plain version for paper */}
      <div className="hidden space-y-4 print:block">
        {rows.map((p) => (
          <div key={p.id} className="card p-4">
            <div className="font-mono text-xs text-slate-500">
              {p.doc_no} · v{p.version} · {p.status === "approved" ? `Approved by ${p.approved_by} on ${fmtDate(p.approved_on)}` : "Draft"}
            </div>
            <div className="font-semibold">{p.title}</div>
            {p.purpose && <p className="mt-1 text-sm text-slate-600">{p.purpose}</p>}
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
              {p.steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </div>
        ))}
      </div>

      <Modal open={!!edit} onClose={() => setEdit(null)} title="Edit procedure" wide>
        {edit && (
          <div className="space-y-2">
            <label className="label">Title</label>
            <input className="input" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
            <label className="label">Purpose</label>
            <textarea className="input min-h-16" value={edit.purpose} onChange={(e) => setEdit({ ...edit, purpose: e.target.value })} />
            <label className="label">Steps, one per line</label>
            <textarea className="input min-h-48 font-mono text-xs" value={edit.steps} onChange={(e) => setEdit({ ...edit, steps: e.target.value })} />
            <div className="flex justify-end gap-2 pt-2">
              <button className="btn-secondary" onClick={() => setEdit(null)}>
                Cancel
              </button>
              <button className="btn-primary" onClick={save}>
                <Save className="size-4" /> Save new version
              </button>
            </div>
          </div>
        )}
      </Modal>
      <Toast msg={toast?.msg ?? null} kind={toast?.ok === false ? "err" : "ok"} onDone={() => setToast(null)} />
    </div>
  );
}
