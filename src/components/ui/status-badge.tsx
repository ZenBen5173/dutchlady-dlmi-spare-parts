import type { PartRisk, StockStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

export type StatusTone = "red" | "orange" | "amber" | "green" | "slate" | "grey";

const TONE_CLASS: Record<StatusTone, string> = {
  red: "bg-red-100 text-red-800 ring-red-200",
  orange: "bg-orange-100 text-orange-800 ring-orange-200",
  amber: "bg-amber-100 text-amber-800 ring-amber-200",
  green: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  slate: "bg-slate-100 text-slate-600 ring-slate-200",
  grey: "bg-slate-100 text-slate-400 ring-slate-200",
};

/** The colour each tone draws with in a SheenRing donut. */
export const TONE_TINT: Record<StatusTone, string> = {
  red: "#dc2626",
  orange: "#f97316",
  amber: "#f59e0b",
  green: "#10b981",
  slate: "#64748b",
  grey: "#cbd5e1",
};

export interface Status {
  key: string;
  label: string;
  tone: StatusTone;
}

/**
 * One plain-language status for a part, from its stock and usage.
 * Shared by the part page, the Parts table and the catalogue cards so they never disagree.
 */
export function usageStatus(p: { stock_status: StockStatus; risk_level?: PartRisk["risk_level"] | null; events?: number | null }): Status {
  if (p.stock_status === "unknown") return { key: "unknown", label: "Qty unknown", tone: "grey" };
  if (p.stock_status === "out") return { key: "out", label: "Out of stock", tone: "red" };
  const ev = p.events ?? 0;
  const rl = p.risk_level ?? (ev > 0 ? "low" : "unknown");
  if (rl === "high") return { key: "order", label: "Order now", tone: "orange" };
  if (rl === "medium") return { key: "soon", label: "Reorder soon", tone: "amber" };
  if (ev > 0) return { key: "ontrack", label: "On track", tone: "green" };
  return { key: "nomove", label: "No movement", tone: "slate" };
}

/** Every usage status, in the order they should appear in a filter or legend. */
export const USAGE_STATUS_ORDER = ["Out of stock", "Order now", "Reorder soon", "On track", "No movement", "Qty unknown"];

/**
 * Warranty standing of the fitted part, from its warranty period and when it was last used (fitted).
 */
export function warrantyStatus(warrantyMonths: number | null | undefined, lastUsed: string | null | undefined): Status {
  if (warrantyMonths == null) return { key: "none", label: "No warranty set", tone: "grey" };
  if (!lastUsed) return { key: "unfitted", label: "Not fitted yet", tone: "slate" };
  const end = new Date(lastUsed);
  end.setMonth(end.getMonth() + warrantyMonths);
  const days = Math.round((end.getTime() - Date.now()) / 86400000);
  if (days < 0) return { key: "expired", label: "Expired", tone: "slate" };
  if (days <= 30) return { key: "expiring", label: "Expiring soon", tone: "amber" };
  return { key: "under", label: "Under warranty", tone: "green" };
}

export const WARRANTY_STATUS_ORDER = ["Under warranty", "Expiring soon", "Expired", "Not fitted yet", "No warranty set"];

export function StatusBadge({ status, className }: { status: Status; className?: string }) {
  return <span className={cn("chip", TONE_CLASS[status.tone], className)}>{status.label}</span>;
}
