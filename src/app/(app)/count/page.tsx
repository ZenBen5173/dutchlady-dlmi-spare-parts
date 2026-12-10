"use client";
import { createContext, useContext, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ClipboardCheck, Loader2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { DataTable } from "@/components/gustflow-table/DataTable";
import type { ColumnDef } from "@/components/gustflow-table/types";
import { Empty, Modal, PageHeader, PartImage, Toast } from "@/components/ui";
import { SearchBox } from "@/components/ui/search-bar";
import { tween } from "@/lib/motion";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Part } from "@/lib/types";
import { usePartSearch } from "@/lib/usePartSearch";
import { cn, errMsg } from "@/lib/utils";

type Row = Record<string, unknown> & { id: string; part: Part };
type Counted = Record<string, string>;

/** What has been typed so far. Read inside the cells, so a keystroke redraws the cell and not the whole table. */
const CountCtx = createContext<{ counted: Counted; set: (id: string, v: string) => void }>({ counted: {}, set: () => {} });

const TONE: Record<Part["stock_status"], string> = {
  ok: "bg-emerald-500/15 text-emerald-700",
  risk: "bg-amber-500/15 text-amber-700",
  out: "bg-red-500/15 text-red-600",
  unknown: "bg-muted text-muted-foreground",
};
/** A part with no known quantity always differs: its first count sets it. */
const differs = (p: Part, v: string) => p.qty_unknown || Number(v) !== p.qty_on_hand;

function CountInput({ part }: { part: Part }) {
  const { counted, set } = useContext(CountCtx);
  const id = String(part.id);
  return (
    <input
      data-count
      className="block h-7 w-full rounded-md border border-input bg-card px-2 text-sm tabular-nums outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-primary"
      inputMode="numeric"
      maxLength={6}
      aria-label={`Counted, ${part.description ?? part.code}`}
      placeholder="Count"
      value={counted[id] ?? ""}
      onChange={(e) => set(id, e.target.value.replace(/\D/g, ""))}
      onKeyDown={(e) => {
        if (e.key !== "Enter") return;
        // down the shelf: Enter goes to the next part
        const all = [...document.querySelectorAll<HTMLInputElement>("input[data-count]")];
        const next = all[all.indexOf(e.currentTarget) + 1];
        if (next) next.focus();
        else e.currentTarget.blur();
      }}
    />
  );
}

function Difference({ part }: { part: Part }) {
  const v = useContext(CountCtx).counted[String(part.id)];
  if (!v) return <span className="leading-7 text-muted-foreground">—</span>;
  if (part.qty_unknown) return <span className="leading-7 font-medium text-amber-700">New</span>;
  const d = Number(v) - part.qty_on_hand;
  return <span className={cn("leading-7 font-medium tabular-nums", d === 0 ? "text-emerald-600" : "text-red-600")}>{d > 0 ? `+${d}` : d}</span>;
}

const fixed = { filterable: false, sortable: true } as const;
// as tall as the count box, so every cell in a row sits on one line
const text = { ...fixed, type: "text" as const, renderCell: (v: unknown) => <span className="block truncate leading-7">{(v as string) || "—"}</span> };
const COLUMNS: ColumnDef[] = [
  {
    ...fixed,
    key: "description",
    label: "Part",
    type: "text",
    // part, stock and count fit side by side on a phone; on a wide screen this column takes the room left
    width: 146,
    grow: true,
    renderCell: (_v, row) => {
      const p = (row as Row).part;
      return (
        <span className="flex h-7 min-w-0 items-center gap-2.5">
          <PartImage path={p.image_path} className="hidden size-7 rounded-md sm:grid" />
          <span className="truncate font-medium" title={p.description ?? undefined}>
            {p.description ?? "(no description)"}
          </span>
        </span>
      );
    },
  },
  {
    ...fixed,
    key: "qty",
    label: "Stock",
    type: "number",
    width: 98,
    icon: "package",
    renderCell: (_v, row) => {
      const p = (row as Row).part;
      return <span className={cn("inline-flex h-7 items-center rounded-md px-1.5 text-xs font-medium tabular-nums", TONE[p.stock_status])}>{p.qty_unknown ? "Unknown" : `${p.qty_on_hand} ${p.unit}`}</span>;
    },
  },
  { filterable: false, sortable: false, key: "counted", label: "Counted", type: "text", width: 112, icon: "square-check", renderCell: (_v, row) => <CountInput part={(row as Row).part} /> },
  { filterable: false, sortable: false, key: "difference", label: "Difference", type: "text", width: 118, icon: "arrow-down-up", renderCell: (_v, row) => <Difference part={(row as Row).part} /> },
  { ...text, key: "bin", label: "Bin", width: 85, icon: "archive" },
  { ...text, key: "code", label: "Code", width: 130, icon: "barcode" },
  { ...text, key: "machine", label: "Machine", width: 140, icon: "factory" },
  { ...text, key: "station", label: "Station", width: 130, icon: "map-pin" },
];

export default function CountPage() {
  const { can } = useApp();
  if (!can("storekeeper", "admin")) return <Empty title="Storekeepers only" />;
  return <Count />;
}

function Count() {
  const { profile, machineName, stationName } = useApp();
  const { parts, loading, partOf, bin, reload, search } = usePartSearch("count");
  const [counted, setCounted] = useState<Counted>({});
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const ctx = useMemo(() => ({ counted, set: (id: string, v: string) => setCounted((prev) => ({ ...prev, [id]: v })) }), [counted]);

  const rows: Row[] = useMemo(() => {
    // shelf order, so the list follows the walk along the store
    const order = new Intl.Collator("en", { numeric: true });
    return parts
      .map((p) => ({
        id: String(p.id),
        part: p,
        description: p.description ?? "(no description)",
        code: p.code,
        qty: p.qty_unknown ? null : p.qty_on_hand,
        bin: p.bin ?? "",
        machine: machineName(p.machine_id),
        station: p.station_id ? stationName(p.station_id) : "",
      }))
      .sort((a, b) => Number(!a.bin) - Number(!b.bin) || order.compare(a.bin, b.bin) || order.compare(a.code, b.code));
  }, [parts, machineName, stationName]);

  // everything typed, also for parts the filter hides now
  const lines = Object.entries(counted).flatMap(([id, v]) => {
    const part = v === "" ? undefined : partOf(id);
    return part ? [{ part, v }] : [];
  });
  const gaps = lines.filter((l) => differs(l.part, l.v));

  async function post() {
    if (!lines.length) return;
    setBusy(true);
    const sb = supabaseBrowser();
    try {
      const { data: c, error: e1 } = await sb.from("stock_counts").insert({ bin: bin || null, counted_by: profile.id }).select().single();
      if (e1) throw e1;
      const { error: e2 } = await sb.from("stock_count_lines").insert(
        lines.map(({ part, v }) => ({ count_id: c.id, part_id: part.id, system_qty: part.qty_on_hand, counted_qty: Number(v) })),
      );
      if (e2) throw e2;
      const { data: n, error: e3 } = await sb.rpc("post_stock_count", { p_count_id: c.id });
      if (e3) throw e3;
      setToast({ msg: `Count saved · ${n} part${n === 1 ? "" : "s"} adjusted`, ok: true });
      setCounted({});
      reload();
    } catch (e) {
      setToast({ msg: errMsg(e), ok: false });
    }
    setReview(false);
    setBusy(false);
  }

  return (
    <div>
      <PageHeader title="Stock count" />
      <div className="mb-5">
        <SearchBox {...search} onOpen={(hit) => search.onQ(hit.code)} />
      </div>

      <CountCtx.Provider value={ctx}>
        <DataTable
          columns={COLUMNS}
          data={rows}
          viewId="dlmi-count"
          titleKey="description"
          loading={loading && parts.length === 0}
          hideSearch
          noTotals
          canChangeType={false}
          pageSize={25}
          emptyState={
            <div className="px-6 py-12 text-center text-sm text-muted-foreground">
              <p className="font-semibold text-foreground">No parts found</p>
            </div>
          }
        />
      </CountCtx.Provider>

      <AnimatePresence>
        {lines.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={tween("base")}
            className="sticky bottom-20 z-20 mt-3 flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-card-lg md:bottom-4"
          >
            <span className="text-sm tabular-nums">
              <b>{lines.length}</b> counted · <b className={gaps.length ? "text-red-600" : "text-emerald-600"}>{gaps.length}</b> different
            </span>
            <span className="flex gap-2">
              <button className="btn-secondary" onClick={() => setCounted({})}>
                Clear
              </button>
              <button className="btn-primary whitespace-nowrap" onClick={() => setReview(true)}>
                <ClipboardCheck className="size-4" /> Save count
              </button>
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      <Modal open={review} onClose={() => !busy && setReview(false)} title="Save this count?">
        <p className="text-sm">
          {lines.length} part{lines.length === 1 ? "" : "s"} counted. {gaps.length ? `The stock of ${gaps.length} will change:` : "Nothing changes, everything matches."}
        </p>
        {gaps.length > 0 && (
          <ul className="mt-3 max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border text-sm">
            {gaps.map(({ part, v }) => (
              <li key={part.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="min-w-0 truncate">{part.description ?? part.code}</span>
                <span className="shrink-0 tabular-nums">
                  {part.qty_unknown ? "Unknown" : part.qty_on_hand} → <b>{Number(v)}</b>
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-secondary" onClick={() => setReview(false)} disabled={busy}>
            Back
          </button>
          <button className="btn-primary" onClick={post} disabled={busy}>
            {busy && <Loader2 className="size-4 animate-spin" />} Save count
          </button>
        </div>
      </Modal>
      <Toast msg={toast?.msg ?? null} kind={toast?.ok === false ? "err" : "ok"} onDone={() => setToast(null)} />
    </div>
  );
}
