"use client";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Labels, type Label } from "@/components/take/Labels";
import { BackLink } from "@/components/ui/back-link";
import { Empty } from "@/components/ui";
import { boxRef, boxUrl, shelfUrl, shelvesOf, type Box } from "@/lib/boxes";
import { orderRef } from "@/lib/orders";
import { supabaseBrowser } from "@/lib/supabase/client";
import { cn, errMsg, fmtDate } from "@/lib/utils";

type P = { id: number; code: string; description: string | null; bin: string | null };
type Row = Pick<Box, "id" | "received_on" | "qty_in" | "source"> & { parts: P };

const zoneOf = (shelf: string) => shelf.split("-")[0].toUpperCase();
const natural = new Intl.Collator("en", { numeric: true }).compare;

/** Every row: one answer holds at most 1,000. */
async function all<T>(page: (a: number, b: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (;;) {
    const { data, error } = await page(out.length, out.length + 999);
    if (error) throw error;
    out.push(...(data as T[]));
    if ((data as T[]).length < 1000) return out;
  }
}

/** Shelf labels, and one label for every box. An order's page opens it with only that delivery's boxes. */
function LabelsPageInner() {
  const { can } = useApp();
  const order = Number(useSearchParams().get("order")) || null;
  const [kind, setKind] = useState<"boxes" | "shelves">(order ? "boxes" : "shelves");
  const [zone, setZone] = useState("");
  const [parts, setParts] = useState<P[] | null>(null);
  /** null: not set up in the database */
  const [boxes, setBoxes] = useState<Row[] | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const allowed = can("storekeeper", "admin");

  useEffect(() => {
    if (!allowed) return;
    const sb = supabaseBrowser();
    if (!order)
      all<P>((a, b) => sb.from("parts").select("id, code, description, bin").eq("active", true).not("bin", "is", null).order("id").range(a, b))
        .then(setParts)
        .catch((e) => setError(errMsg(e)));
    all<Row>((a, b) => {
      const q = sb.from("part_boxes").select("id, received_on, qty_in, source, parts!inner(id, code, description, bin)").gt("qty_left", 0).order("id");
      return (order ? q.eq("source", orderRef(order)) : q).range(a, b);
    })
      .then(setBoxes)
      .catch((e) => (e?.code === "PGRST205" || e?.code === "42P01" ? setBoxes(null) : setError(errMsg(e))));
  }, [allowed, order]);

  const zones = useMemo(() => [...new Set((parts ?? []).flatMap((p) => shelvesOf(p.bin)).map(zoneOf))].sort(natural), [parts]);
  // one rack at a time: the whole store is about 1,700 labels
  const rack = zone || zones[0] || "";

  const labels = useMemo<Label[]>(() => {
    if (typeof window === "undefined") return [];
    const origin = window.location.origin;
    if (kind === "shelves") {
      const shelves = [...new Set((parts ?? []).flatMap((p) => shelvesOf(p.bin)))].filter((s) => zoneOf(s) === rack).sort(natural);
      return shelves.map((s) => ({ key: s, url: shelfUrl(origin, s), code: s, lines: ["Shelf"] }));
    }
    return (boxes ?? [])
      .filter((b) => order || shelvesOf(b.parts.bin).some((s) => zoneOf(s) === rack))
      .sort((a, b) => natural(a.parts.bin ?? "", b.parts.bin ?? "") || a.id - b.id)
      .map((b) => ({
        key: String(b.id),
        url: boxUrl(origin, b.id),
        code: boxRef(b.id),
        lines: [b.parts.description ?? b.parts.code, `${b.parts.code} · shelf ${b.parts.bin ?? "?"}`, b.received_on ? `Arrived ${fmtDate(b.received_on)}` : "Opening stock"],
      }));
  }, [kind, parts, boxes, rack, order]);

  if (!allowed) return <Empty title="Only storekeepers print labels" />;
  const loading = kind === "shelves" ? !parts : boxes === undefined || (!order && !parts);

  return (
    <div>
      <div className="no-print mb-3">
        <BackLink fallback={order ? `/purchasing/orders/${order}` : "/parts"} />
      </div>
      {!order && (
        <div className="no-print mb-4 flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg border border-border bg-card p-0.5">
            {(["shelves", "boxes"] as const).map((k) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={cn("min-h-9 rounded-md px-4 text-sm font-medium transition-colors", kind === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
                {k === "shelves" ? "Shelves" : "Boxes"}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-sm">
            Rack
            <select className="input w-24" value={rack} onChange={(e) => setZone(e.target.value)}>
              {zones.map((z) => (
                <option key={z}>{z}</option>
              ))}
            </select>
          </label>
        </div>
      )}
      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : loading ? (
        <Loader2 className="mx-auto mt-10 size-6 animate-spin text-muted-foreground" />
      ) : kind === "boxes" && boxes === null ? (
        <Empty title="Boxes are not set up yet" text="An admin needs to run database update 0020 first." />
      ) : labels.length ? (
        <Labels title={order ? `Box labels for ${orderRef(order)}` : kind === "shelves" ? "Shelf labels" : "Box labels"} labels={labels} />
      ) : (
        <Empty title="No labels to print" text={order ? "The boxes of this delivery are used up, or it arrived before boxes were set up." : undefined} />
      )}
    </div>
  );
}

export default function LabelsPage() {
  return (
    <Suspense>
      <LabelsPageInner />
    </Suspense>
  );
}
