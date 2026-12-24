import clsx, { type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { demoName } from "./demo/flag";
import type { StockStatus } from "./types";

export const cn = (...v: ClassValue[]) => twMerge(clsx(v));

export const USERNAME_DOMAIN = "dlmi.local";
export const usernameToEmail = (u: string) => `${u.trim().toLowerCase()}@${USERNAME_DOMAIN}`;

export const STATUS_STYLE: Record<StockStatus, { label: string; chip: string; dot: string; bar: string }> = {
  out: { label: "Out of stock", chip: "bg-red-100 text-red-800 ring-red-200", dot: "bg-red-500", bar: "bg-red-500" },
  risk: { label: "High risk", chip: "bg-amber-100 text-amber-800 ring-amber-200", dot: "bg-amber-500", bar: "bg-amber-500" },
  unknown: { label: "Qty unknown", chip: "bg-slate-100 text-slate-600 ring-slate-200", dot: "bg-slate-400", bar: "bg-slate-400" },
  ok: { label: "In stock", chip: "bg-emerald-100 text-emerald-800 ring-emerald-200", dot: "bg-emerald-500", bar: "bg-emerald-500" },
};

export function fmtDate(d: string | null | undefined, withTime = false) {
  if (!d) return "—";
  const date = new Date(d);
  return date.toLocaleString("en-MY", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

export function timeAgo(d: string) {
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function errMsg(e: unknown) {
  if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
  return String(e);
}

export function downloadCsv(filename: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = demoName(filename);
  a.click();
  URL.revokeObjectURL(a.href);
}
