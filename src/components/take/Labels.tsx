"use client";
import { Printer } from "lucide-react";
import { QrCode } from "./QrCode";

export interface Label {
  key: string;
  url: string;
  /** BX-0012 or A1-3 */
  code: string;
  lines: string[];
}

/** QR labels to print and stick on: two across on A4, cut along the dashes. */
export function Labels({ title, labels }: { title: string; labels: Label[] }) {
  return (
    <>
      <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">{title}</h1>
        <button type="button" className="btn-primary" onClick={() => window.print()} disabled={!labels.length}>
          <Printer className="size-4" /> Print {labels.length}
        </button>
      </div>
      <ul className="grid gap-0 sm:grid-cols-2 print:grid-cols-2">
        {labels.map((l) => (
          <li key={l.key} className="flex break-inside-avoid items-center gap-3 border border-dashed border-slate-400 bg-white p-3 text-black">
            <QrCode text={l.url} className="size-28 shrink-0" />
            <div className="min-w-0">
              <p className="text-2xl font-bold tabular-nums">{l.code}</p>
              {l.lines.map((t, i) => (
                <p key={i} className="line-clamp-2 text-sm">
                  {t}
                </p>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
