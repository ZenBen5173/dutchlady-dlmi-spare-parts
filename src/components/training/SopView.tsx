"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowRight, BadgeCheck, Download, Loader2, Pencil, Printer, Save } from "lucide-react";
import { motion } from "motion/react";
import { SopStatus } from "./SopShelf";
import { Modal, Toast } from "@/components/ui";
import { BackLink } from "@/components/ui/back-link";
import { topicOf } from "@/lib/training/course";
import { printPdf, savePdf } from "@/lib/training/savePdf";
import { complete, rolesOf, topicFor, type Procedure } from "@/lib/training/sop";
import { tween } from "@/lib/motion";
import { errMsg, fmtDate } from "@/lib/utils";

type Text = { title: string; purpose: string; scope: string; roles: string; steps: string; records: string };
export type SopChange = Partial<Omit<Procedure, "id" | "doc_no">>;

const FIELDS: { key: keyof Text; label: string; rows: number }[] = [
  { key: "title", label: "Title", rows: 1 },
  { key: "purpose", label: "Purpose", rows: 2 },
  { key: "scope", label: "Scope", rows: 2 },
  { key: "roles", label: "Responsibilities, one per line (Who: what)", rows: 3 },
  { key: "steps", label: "Steps, one per line", rows: 8 },
  { key: "records", label: "Records", rows: 2 },
];

/** One procedure as a formal sheet, the same as its PDF. `onChange` is there only for people who may edit. */
export function SopView({ row, base, approver, onChange }: { row: Procedure; base: string; approver?: string; onChange?: (c: SopChange) => Promise<void> }) {
  const p = complete(row);
  const approved = p.status === "approved";
  const [edit, setEdit] = useState<Text | null>(null);
  const [busy, setBusy] = useState<"save" | "print" | "change" | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const topic = topicOf(topicFor(p.doc_no) ?? "");

  const run = async (what: NonNullable<typeof busy>, f: () => Promise<void>, said?: string) => {
    setBusy(what);
    try {
      await f();
      if (said) setToast({ msg: said, ok: true });
    } catch (e) {
      setToast({ msg: errMsg(e), ok: false });
    }
    setBusy(null);
  };
  const save = (t: Text) =>
    run(
      "change",
      async () => {
        const [maj, min] = p.version.split(".").map(Number);
        await onChange!({ ...t, steps: t.steps.split("\n").map((s) => s.trim()).filter(Boolean), version: `${maj}.${(min || 0) + 1}`, status: "draft", approved_on: null, approved_by: null, updated_at: new Date().toISOString() });
        setEdit(null);
      },
      "Saved as a new draft version",
    );
  // what is approved is exactly what is on the sheet, our draft wording included
  const approve = () => run("change", () => onChange!({ status: "approved", approved_on: new Date().toLocaleDateString("en-CA"), approved_by: approver ?? null, scope: p.scope, roles: p.roles, records: p.records }), "Approved");

  const roles = rolesOf(p);
  const parts = [
    p.purpose && { title: "Purpose", body: <p>{p.purpose}</p> },
    p.scope && { title: "Scope", body: <p>{p.scope}</p> },
    roles.length > 0 && {
      title: "Responsibilities",
      body: (
        <dl className="overflow-hidden rounded-md border border-border">
          {roles.map((r, i) => (
            <div key={i} className="grid border-border not-first:border-t sm:grid-cols-[9rem_1fr]">
              <dt className="bg-muted px-3 py-2 font-medium">{r.who}</dt>
              <dd className="px-3 py-2">{r.does}</dd>
            </div>
          ))}
        </dl>
      ),
    },
    {
      title: "Procedure",
      body: (
        <ol className="overflow-hidden rounded-md border border-border">
          {p.steps.map((s, i) => (
            <li key={i} className="grid grid-cols-[2.5rem_1fr] border-border transition-colors not-first:border-t hover:bg-primary/5">
              <span className="bg-muted py-2.5 text-center font-semibold tabular-nums">{i + 1}</span>
              <span className="px-3 py-2.5">{s}</span>
            </li>
          ))}
        </ol>
      ),
    },
    p.records && { title: "Records", body: <p>{p.records}</p> },
  ].filter((x) => !!x);

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <BackLink fallback={base} label="Training" />
        </div>
        {onChange && (
          <button type="button" className="btn-secondary" onClick={() => setEdit({ title: p.title, purpose: p.purpose ?? "", scope: p.scope ?? "", roles: p.roles ?? "", steps: p.steps.join("\n"), records: p.records ?? "" })}>
            <Pencil className="size-4" /> Edit
          </button>
        )}
        {onChange && !approved && (
          <button type="button" className="btn-secondary" disabled={!!busy} onClick={approve}>
            <BadgeCheck className="size-4" /> Approve
          </button>
        )}
        <button type="button" className="btn-secondary" disabled={!!busy} onClick={() => run("print", () => printPdf([row]))}>
          {busy === "print" ? <Loader2 className="size-4 animate-spin" /> : <Printer className="size-4" />} Print
        </button>
        <button type="button" className="btn-primary" disabled={!!busy} onClick={() => run("save", () => savePdf([row], `${p.doc_no} v${p.version}${approved ? "" : " draft"}.pdf`))}>
          {busy === "save" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Download PDF
        </button>
      </div>

      <motion.article initial={{ opacity: 0, y: 24, rotateX: 8 }} animate={{ opacity: 1, y: 0, rotateX: 0 }} transition={tween("slow")} style={{ transformPerspective: 1200 }} className="card relative p-5 shadow-lg sm:p-10">
        <header className="grid overflow-hidden rounded-md border border-l-4 border-border border-l-primary sm:grid-cols-[1fr_13rem]">
          <div className="p-4">
            <p className="text-xs text-muted-foreground">Standard operating procedure</p>
            <h1 className="page-title mt-1">{p.title}</h1>
          </div>
          <dl className="border-border max-sm:border-t sm:border-l">
            {(
              [
                ["Document", p.doc_no],
                ["Version", p.version],
                ["Status", <SopStatus key="s" p={p} />],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-2 border-border px-3 py-2 not-first:border-t">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="font-medium tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
        </header>
        {parts.map((s, i) => (
          <section key={s.title} className="mt-6">
            <h2 className="item-title mb-2 flex gap-2">
              <span className="w-5 text-[var(--indigo-11)] tabular-nums">{i + 1}.</span>
              {s.title}
            </h2>
            <div className="sm:pl-7">{s.body}</div>
          </section>
        ))}
        {approved && (
          <p className="mt-6 text-muted-foreground sm:pl-7">
            Approved by {p.approved_by} on {fmtDate(p.approved_on)}
          </p>
        )}
      </motion.article>

      {topic && (
        <Link href={`${base}/${topic.id}`} className="card group mt-4 flex items-center gap-3 p-4 transition-colors hover:border-primary">
          <span className="min-w-0 flex-1">
            <span className="block text-xs text-muted-foreground">Practise it</span>
            <span className="item-title">{topic.title}</span>
          </span>
          <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-1" />
        </Link>
      )}

      <Modal open={!!edit} onClose={() => setEdit(null)} title={`Edit ${p.doc_no}`} wide>
        {edit && (
          <div className="space-y-3">
            {FIELDS.map((f) => (
              <label key={f.key} className="block">
                <span className="label">{f.label}</span>
                {f.rows === 1 ? (
                  <input className="input" value={edit[f.key]} onChange={(e) => setEdit({ ...edit, [f.key]: e.target.value })} />
                ) : (
                  <textarea className="input" rows={f.rows} value={edit[f.key]} onChange={(e) => setEdit({ ...edit, [f.key]: e.target.value })} />
                )}
              </label>
            ))}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className="btn-secondary" onClick={() => setEdit(null)}>
                Cancel
              </button>
              <button type="button" className="btn-primary" disabled={!!busy || !edit.title.trim() || !edit.steps.trim()} onClick={() => save(edit)}>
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
