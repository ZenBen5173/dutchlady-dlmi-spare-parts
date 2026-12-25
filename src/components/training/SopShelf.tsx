"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { motion } from "motion/react";
import { Toast } from "@/components/ui";
import { savePdf } from "@/lib/training/savePdf";
import { slugOf, type Procedure } from "@/lib/training/sop";
import { SPRING } from "@/lib/motion";
import { cn, errMsg } from "@/lib/utils";

export const SopStatus = ({ p }: { p: Procedure }) => (
  <span className={cn("chip", p.status === "approved" ? "bg-emerald-100 text-emerald-800 ring-emerald-200" : "bg-amber-100 text-amber-800 ring-amber-200")}>{p.status === "approved" ? "Approved" : "Draft"}</span>
);

/** The written procedures as sheets of paper. Those of the chosen topic stand out. */
export function SopShelf({ rows, base, lit }: { rows: Procedure[] | null; base: string; lit: string[] }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // a link to #procedures is followed before the sheets are here
  useEffect(() => {
    if (window.location.hash === "#procedures") document.getElementById("procedures")?.scrollIntoView();
  }, [rows]);
  const all = async () => {
    setBusy(true);
    try {
      await savePdf(rows!, "DLMI procedures.pdf");
    } catch (e) {
      setProblem(errMsg(e));
    }
    setBusy(false);
  };
  return (
    <section id="procedures" className="mt-8 scroll-mt-20">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="section-title">Procedures</h2>
        {!!rows?.length && (
          <button type="button" className="btn-secondary" disabled={busy} onClick={all}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} All as PDF
          </button>
        )}
      </div>
      {rows?.length === 0 && <p className="text-muted-foreground">No procedures yet.</p>}
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {rows === null && Array.from({ length: 5 }, (_, i) => <li key={i} className="aspect-[5/6] animate-pulse rounded-lg bg-muted" />)}
        {rows?.map((p, i) => {
          const on = lit.includes(p.doc_no);
          return (
            <motion.li key={p.id} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: on ? -6 : 0 }} transition={{ ...SPRING.soft, delay: i * 0.04 }}>
              <Link href={`${base}/procedures/${slugOf(p.doc_no)}`} className="group relative block focus-visible:outline-none">
                {/* the pages under it slide out when the pointer is on the sheet */}
                <span aria-hidden className="absolute inset-0 rounded-lg border border-border bg-card transition-transform duration-300 ease-out group-hover:translate-x-1.5 group-hover:rotate-2" />
                <span
                  className={cn(
                    "relative flex aspect-[5/6] flex-col overflow-hidden rounded-lg border bg-card p-3.5 shadow-sm transition-[transform,box-shadow,border-color] duration-300 ease-out group-hover:-translate-y-1.5 group-hover:-rotate-1 group-hover:shadow-lg group-focus-visible:ring-2 group-focus-visible:ring-ring",
                    on ? "border-primary" : "border-border",
                  )}
                >
                  <span className={cn("absolute inset-x-0 top-0 h-1 transition-colors", on ? "bg-primary" : "bg-[var(--slate-6)]")} />
                  <span className="mt-1 text-xs text-muted-foreground tabular-nums">{p.doc_no}</span>
                  <span className="item-title mt-1">{p.title}</span>
                  {/* its steps, as lines too small to read */}
                  <span aria-hidden className="mt-4 grid gap-2.5 overflow-hidden">
                    {p.steps.map((s, k) => (
                      <span key={k} className="flex items-center gap-1.5">
                        <span className="size-1.5 shrink-0 rounded-full bg-[var(--slate-7)]" />
                        <span className="h-1 rounded-full bg-[var(--slate-5)]" style={{ width: `${Math.min(92, 25 + s.length * 0.8)}%` }} />
                      </span>
                    ))}
                  </span>
                  <span className="mt-auto flex items-center justify-between pt-2">
                    <SopStatus p={p} />
                    <span className="text-xs text-muted-foreground tabular-nums">v{p.version}</span>
                  </span>
                </span>
              </Link>
            </motion.li>
          );
        })}
      </ul>
      <Toast msg={problem} kind="err" onDone={() => setProblem(null)} />
    </section>
  );
}
