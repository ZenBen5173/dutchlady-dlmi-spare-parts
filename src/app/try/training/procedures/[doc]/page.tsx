"use client";
import { notFound, useParams } from "next/navigation";
import { SopView } from "@/components/training/SopView";
import { SAMPLES, slugOf } from "@/lib/training/sop";

export default function TryProcedurePage() {
  const doc = String(useParams().doc).toLowerCase();
  const row = SAMPLES.find((r) => slugOf(r.doc_no) === doc);
  if (!row) notFound();
  return <SopView row={row} base="/try/training" />;
}
