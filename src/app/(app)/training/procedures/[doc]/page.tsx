"use client";
import { useParams } from "next/navigation";
import { useApp } from "@/components/AppProvider";
import { SopView } from "@/components/training/SopView";
import { BackLink } from "@/components/ui/back-link";
import { slugOf } from "@/lib/training/sop";
import { useSops } from "@/lib/training/useSops";

export default function ProcedurePage() {
  const { can, profile } = useApp();
  const { rows, change } = useSops();
  const doc = String(useParams().doc).toLowerCase();
  const row = rows?.find((r) => slugOf(r.doc_no) === doc);
  if (!rows) return <div className="mx-auto mt-14 h-[70vh] max-w-3xl animate-pulse rounded-xl bg-muted" />;
  if (!row)
    return (
      <div className="mx-auto max-w-3xl">
        <BackLink fallback="/training" label="Training" />
        <p className="mt-6">This procedure does not exist.</p>
      </div>
    );
  return <SopView row={row} base="/training" approver={profile.full_name} onChange={can("admin") ? (c) => change(row.id, c) : undefined} />;
}
