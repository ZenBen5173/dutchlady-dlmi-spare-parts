"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Box, ChevronDown, Flag, MapPin, Minus, Plus, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useApp } from "@/components/AppProvider";
import { PartImage, StatusChip } from "@/components/ui";
import { tween } from "@/lib/motion";
import { fmtRM } from "@/lib/orders";
import { spotsOf } from "@/lib/storeRoom";
import { supabaseBrowser } from "@/lib/supabase/client";
import { requestRestock, RESTOCK_SENT, TASK_LABEL } from "@/lib/tasks";
import type { Part, PartRisk, RestockTask } from "@/lib/types";
import { cn, errMsg } from "@/lib/utils";
import type { Code } from "./usePartData";

type Say = (msg: string, ok: boolean) => void;

/** The top of a part's page: what it is, how many there are and where it goes. The rest opens with "Show more". */
export function PartHeader({
  part,
  codes,
  risk,
  task,
  more,
  onMore,
  onMove,
  reload,
  say,
}: {
  part: Part;
  codes: Code[];
  risk: PartRisk | null;
  task: RestockTask | null;
  more: boolean;
  onMore: (open: boolean) => void;
  onMove: (type: "take" | "return") => void;
  reload: () => void;
  say: Say;
}) {
  const { machineName, stationName, suppliers } = useApp();
  const supplier = suppliers.find((s) => s.id === part.supplier_id);
  const usedIn = [part.machine_id != null && machineName(part.machine_id), part.station_id != null && stationName(part.station_id)].filter((x) => x && x !== "—").join(", ");
  const lead = part.lead_time_days ?? risk?.lead_time_days ?? supplier?.lead_time_days;

  const [sending, setSending] = useState(false);
  async function flag() {
    if (sending) return;
    setSending(true);
    const { error } = await requestRestock(part.id);
    setSending(false);
    say(error ? errMsg(error) : RESTOCK_SENT, !error);
    reload();
  }

  return (
    <section className="card p-4">
      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="flex min-w-0 flex-1 gap-4">
          <div className="w-24 shrink-0 sm:w-40">
            <PartImage path={part.image_path} className="size-24 sm:size-40" />
            {part.image_path && part.image_is_typical && (
              <p className="mt-1.5 text-center text-xs text-amber-700">Typical photo. Check the part number and size.</p>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="page-title [overflow-wrap:anywhere]">{part.description ?? "(no description)"}</h1>
            <div className="text-sm text-muted-foreground">{part.code}</div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <StatusChip status={part.stock_status} />
              {part.is_critical && <span className="chip bg-purple-100 text-purple-800 ring-purple-200">Critical</span>}
              {part.is_food_contact && <span className="chip bg-sky-100 text-sky-800 ring-sky-200">Food contact</span>}
            </div>
            <p className="mt-3 flex items-start gap-1.5 text-sm">
              <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              {usedIn ? (
                <span>
                  <span className="text-muted-foreground">Used in </span>
                  <span className="font-medium">{usedIn}</span>
                </span>
              ) : (
                <span className="text-muted-foreground">Machine not known</span>
              )}
            </p>
            <Facts
              className="mt-4 max-sm:hidden"
              facts={[
                ["Bin", <BinLink key="bin" part={part} />],
                ["Supplier", supplier?.name],
                ["Price each", priceText(part)],
              ]}
            />
          </div>
        </div>
        <Facts
          className="sm:hidden"
          facts={[
            ["Bin", <BinLink key="bin" part={part} />],
            ["Price each", priceText(part)],
            ["Supplier", supplier?.name],
          ]}
        />
        <div className="flex flex-col items-stretch gap-2 sm:w-48">
          <div className="flex items-baseline justify-between gap-2 rounded-xl bg-muted px-4 py-3 sm:flex-col sm:items-center sm:justify-center sm:gap-0">
            <span className="text-sm text-muted-foreground">On hand</span>
            <span className="figure">
              {part.qty_unknown ? "?" : part.qty_on_hand} <span className="text-sm font-normal text-muted-foreground">{part.unit}</span>
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-primary max-sm:h-11" disabled={part.qty_on_hand <= 0 || part.qty_unknown} onClick={() => onMove("take")}>
              <Minus className="size-4" /> Take
            </button>
            <button className="btn-secondary max-sm:h-11" onClick={() => onMove("return")}>
              <Plus className="size-4" /> Return
            </button>
          </div>
          {task ? (
            <Link href={`/purchasing/orders?part=${part.id}`} title="Open it in Restock" className="flex min-h-11 items-center justify-center gap-1 rounded-lg bg-amber-50 p-2.5 text-center text-sm font-semibold text-amber-800 hover:underline">
              {TASK_LABEL[task.status]} <ArrowRight className="size-4 shrink-0" />
            </Link>
          ) : (
            <button className="btn-secondary max-sm:h-11" onClick={flag} disabled={sending}>
              <Flag className="size-4" /> Needs restock
            </button>
          )}
        </div>
      </div>

      <AnimatePresence initial={false}>
        {more && (
          <motion.div
            id="part-more"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={tween("base")}
            className="overflow-hidden"
          >
            <div className="mt-4 grid gap-6 border-t border-border pt-4 lg:grid-cols-[2fr_1fr]">
              <Facts
                facts={[
                  ["Type", part.category],
                  ["Maker", part.brand],
                  ["Size", part.size],
                  ["Standard", part.standard],
                  ["Lead time", lead == null ? null : `${lead} days`],
                  ["Warranty", part.warranty_months == null ? null : `${part.warranty_months} months`],
                  ["Shelf life", part.shelf_life_months == null ? null : `${part.shelf_life_months} months`],
                ]}
              />
              <Codes part={part} codes={codes} reload={reload} say={say} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <button
        type="button"
        aria-expanded={more}
        aria-controls="part-more"
        onClick={() => onMore(!more)}
        className="mt-3 inline-flex items-center gap-1 rounded-md text-sm font-medium text-brand-600 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
      >
        {more ? "Show less" : "Show more"}
        <ChevronDown className={cn("size-4 transition-transform duration-200", more && "rotate-180")} />
      </button>
    </section>
  );
}

/** The bin code, opening the 3D store room at that bin. */
function BinLink({ part }: { part: Part }) {
  if (!spotsOf(part.bin).length) return <>{part.bin || "—"}</>;
  return (
    <Link href={`/store?part=${part.id}`} title="Show in the 3D store room" className="inline-flex items-center gap-1 text-brand-600 hover:underline">
      {part.bin} <Box className="size-3.5" aria-hidden />
    </Link>
  );
}

const priceText = (p: Part) =>
  p.unit_price == null ? null : (
    <>
      {fmtRM(p.unit_price)}
      {p.price_estimated && <EstimateChip className="ml-1.5" />}
    </>
  );

/** Marks a price nobody has confirmed with a seller. */
export function EstimateChip({ className }: { className?: string }) {
  return <span className={cn("chip bg-slate-100 text-slate-600 ring-slate-200", className)}>Estimate</span>;
}

function Facts({ facts, className }: { facts: [string, React.ReactNode][]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3", className)}>
      {facts.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{k}</dt>
          <dd className="font-medium [overflow-wrap:anywhere]">{v || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Every number this part goes by: Tetra Pak's, the maker's, the supplier's. */
function Codes({ part, codes, reload, say }: { part: Part; codes: Code[]; reload: () => void; say: Say }) {
  const { can } = useApp();
  const editable = can("admin", "buyer");
  const [draft, setDraft] = useState({ code: "", code_type: "maker" });

  async function add() {
    if (!draft.code.trim()) return;
    const { error } = await supabaseBrowser().from("part_codes").insert({ part_id: part.id, code: draft.code.trim(), code_type: draft.code_type });
    say(error ? errMsg(error) : "Code linked", !error);
    if (!error) setDraft({ code: "", code_type: "maker" });
    reload();
  }
  async function remove(id: number) {
    const { error } = await supabaseBrowser().from("part_codes").delete().eq("id", id);
    if (error) say(errMsg(error), false);
    reload();
  }

  return (
    <div>
      <h2 className="mb-2 text-xs text-muted-foreground">Codes</h2>
      <ul className="space-y-1.5">
        {codes.map((c) => (
          <li key={c.id} className="flex items-center gap-2 text-sm">
            <span className="tabular-nums">{c.code}</span>
            <span className="chip bg-slate-100 text-slate-600 ring-slate-200">{c.code_type === "sap" ? "other" : c.code_type}</span>
            {editable && c.code !== part.code && (
              <button className="ml-auto text-slate-400 hover:text-red-600" onClick={() => remove(c.id)} aria-label={`Remove code ${c.code}`}>
                <Trash2 className="size-4" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {editable && (
        <div className="mt-3 flex gap-2">
          <input className="input min-w-0" aria-label="New code" placeholder="Add a code" value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value })} />
          <select className="input w-28 shrink-0" aria-label="Kind of code" value={draft.code_type} onChange={(e) => setDraft({ ...draft, code_type: e.target.value })}>
            <option value="maker">maker</option>
            <option value="supplier">supplier</option>
            <option value="other">other</option>
          </select>
          <button className="btn-secondary" onClick={add}>
            Add
          </button>
        </div>
      )}
    </div>
  );
}
