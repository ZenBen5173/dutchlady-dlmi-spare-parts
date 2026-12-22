import { byShelf, type CountStore, type CountSummary, type PickPart, type StockCount, type StockCountLine } from "./counts";
import { supabaseBrowser } from "./supabase/client";

const COUNT_SELECT =
  "*, starter:profiles!stock_counts_counted_by_fkey(full_name), submitter:profiles!stock_counts_submitted_by_fkey(full_name), signer:profiles!stock_counts_signed_off_by_fkey(full_name)";

const PAGE = 1000;
type Page = PromiseLike<{ data: unknown[] | null; error: unknown }>;

/** Every row of a query. One answer holds at most 1,000, and a whole store count is longer. */
async function all<T>(page: (from: number, to: number) => Page): Promise<T[]> {
  const out: T[] = [];
  for (;;) {
    const { data, error } = await page(out.length, out.length + PAGE - 1);
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
    if ((data?.length ?? 0) < PAGE) return out;
  }
}

async function rpc<T = void>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabaseBrowser().rpc(fn, args);
  if (error) throw error;
  return data as T;
}

/** Counts in the database. Every change goes through a function that checks who may do it (migrations 0012 and 0018). */
export const liveCountStore: CountStore = {
  async list() {
    const { data, error } = await supabaseBrowser()
      .from("stock_counts")
      .select(`${COUNT_SELECT}, lines:stock_count_lines(counted_qty, variance, system_unknown)`)
      .order("created_at", { ascending: false })
      .limit(40);
    if (error) throw error;
    return (data ?? []) as unknown as CountSummary[];
  },

  async pickable() {
    const sb = supabaseBrowser();
    const [parts, locked] = await Promise.all([
      all<PickPart>((a, b) =>
        sb.from("parts").select("id, code, description, bin, machine_id, qty_unknown, image_path, unit").eq("active", true).order("id").range(a, b),
      ),
      all<{ part_id: number }>((a, b) =>
        sb.from("stock_count_lines").select("part_id, count:stock_counts!inner(status)").eq("count.status", "open").order("id").range(a, b),
      ),
    ]);
    return { parts: parts.sort(byShelf), locked: new Set(locked.map((r) => r.part_id)) };
  },

  async get(id) {
    const sb = supabaseBrowser();
    const [c, lines, iCounted] = await Promise.all([
      sb.from("stock_counts").select(COUNT_SELECT).eq("id", id).maybeSingle(),
      all<StockCountLine>((a, b) => sb.from("stock_count_lines").select("*, part:parts(*)").eq("count_id", id).order("id").range(a, b)),
      rpc<boolean>("i_counted_in", { p_count_id: id }),
    ]);
    if (c.error) throw c.error;
    if (!c.data) return null;
    return { count: c.data as unknown as StockCount, lines: lines.sort((a, b) => byShelf(a.part, b.part)), iCounted };
  },

  start: (name, partIds) => rpc<number>("start_stock_count", { p_name: name, p_part_ids: partIds }),
  setQty: (lineId, qty) => rpc("set_count_line", { p_line_id: lineId, p_qty: qty }),
  recount: (lineId, qty) => rpc("recount_count_line", { p_line_id: lineId, p_qty: qty }),
  setReason: (lineId, reason) => rpc("set_count_reason", { p_line_id: lineId, p_reason: reason }),
  submit: (id) => rpc("submit_stock_count", { p_count_id: id }),
  sendBack: (id, note) => rpc("return_stock_count", { p_count_id: id, p_note: note }),
  post: (id) => rpc<number>("post_stock_count", { p_count_id: id }),
  cancel: (id) => rpc("cancel_stock_count", { p_count_id: id }),

  watch(id, onLine, onCount) {
    const sb = supabaseBrowser();
    const ch = sb
      .channel(`count-${id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "stock_count_lines", filter: `count_id=eq.${id}` }, (e) =>
        onLine(e.new as StockCountLine),
      )
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "stock_counts", filter: `id=eq.${id}` }, onCount)
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  },
};
