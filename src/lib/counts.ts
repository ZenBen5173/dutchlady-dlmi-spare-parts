import type { Part } from "./types";

/** A stock count session: a batch of parts locked from movements until it is signed off or cancelled. */
export interface StockCount {
  id: number;
  name: string | null;
  bin: string | null;
  counted_by: string | null;
  signed_off_by: string | null;
  status: "open" | "posted" | "cancelled";
  created_at: string;
  posted_at: string | null;
  cancelled_at: string | null;
  starter?: { full_name: string } | null;
  signer?: { full_name: string } | null;
}

export interface StockCountLine {
  id: number;
  count_id: number;
  part_id: number;
  /** The stock when the count started. The part is locked, so it stays the stock until sign-off. */
  system_qty: number;
  /** Null until counted. */
  counted_qty: number | null;
  variance: number | null;
  counted_at: string | null;
  part: Part;
}

/** Shelf order: rack, then level, then slot (A1-3 before A1-10), parts with no bin last. */
const collator = new Intl.Collator("en", { numeric: true });
export const byShelf = (a: { bin: string | null; code: string }, b: { bin: string | null; code: string }) =>
  Number(!a.bin) - Number(!b.bin) || collator.compare(a.bin ?? "", b.bin ?? "") || collator.compare(a.code, b.code);

/** "A1-3" → rack "A", shelf "A1". Bins that don't follow the pattern are their own shelf. */
export function shelfOf(bin: string | null) {
  if (!bin) return { rack: "No bin", shelf: "No bin" };
  const m = /^([A-Za-z]+)(\d+)/.exec(bin.trim());
  if (!m) return { rack: "Other", shelf: bin.trim() };
  return { rack: m[1].toUpperCase(), shelf: `${m[1].toUpperCase()}${m[2]}` };
}

export const countTitle = (c: Pick<StockCount, "id" | "name">) => c.name || `Count #${c.id}`;

export const COUNT_SELECT =
  "*, starter:profiles!stock_counts_counted_by_fkey(full_name), signer:profiles!stock_counts_signed_off_by_fkey(full_name)";
