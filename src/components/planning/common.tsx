"use client";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { PartImage } from "@/components/ui";
import { cn } from "@/lib/utils";

export const money = (v: number | null | undefined, estimated?: boolean) =>
  v == null ? "—" : `${estimated ? "~" : ""}RM ${Number(v).toLocaleString("en-MY", { maximumFractionDigits: 0 })}`;

export const daysFromToday = (d: string | null) =>
  d == null ? null : Math.round((new Date(d).getTime() - new Date(new Date().toDateString()).getTime()) / 86400000);

export function PartCell({
  id,
  code,
  description,
  image,
}: {
  id: number;
  code: string;
  description: string | null;
  image?: string | null;
}) {
  return (
    <Link href={`/parts/${id}`} className="flex min-w-0 items-center gap-2 hover:underline">
      <PartImage path={image ?? null} className="size-9 rounded-lg" />
      <span className="min-w-0">
        <span className="line-clamp-1 text-sm font-medium">{description ?? "(no description)"}</span>
        <span className="block truncate font-mono text-xs text-slate-500">{code}</span>
      </span>
    </Link>
  );
}

export function Table({ head, children, empty }: { head: React.ReactNode[]; children: React.ReactNode; empty?: boolean }) {
  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="bg-slate-50 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase">
          <tr>
            {head.map((h, i) => (
              <th key={i} className="px-3 py-2 whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
      {empty && <div className="p-8 text-center text-sm text-slate-500">Nothing to show yet.</div>}
    </div>
  );
}

export const td = "px-3 py-2 align-middle";

export function Pill({ tone, children }: { tone: "red" | "amber" | "green" | "slate" | "blue"; children: React.ReactNode }) {
  const t = {
    red: "bg-red-100 text-red-800 ring-red-200",
    amber: "bg-amber-100 text-amber-800 ring-amber-200",
    green: "bg-emerald-100 text-emerald-800 ring-emerald-200",
    slate: "bg-slate-100 text-slate-600 ring-slate-200",
    blue: "bg-brand-50 text-brand-700 ring-brand-200",
  }[tone];
  return <span className={cn("chip", t)}>{children}</span>;
}

export function Loading() {
  return (
    <div className="flex justify-center py-16">
      <Loader2 className="size-6 animate-spin text-slate-400" />
    </div>
  );
}

export function Explain({ children }: { children: React.ReactNode }) {
  return <p className="mb-3 max-w-3xl text-sm text-slate-600">{children}</p>;
}
