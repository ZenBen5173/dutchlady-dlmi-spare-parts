"use client";
import { useEffect, useMemo, useState } from "react";
import { Download, PackagePlus, Trash2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { supabaseBrowser } from "@/lib/supabase/client";
import { downloadCsv, errMsg, fmtDate } from "@/lib/utils";
import { HelpPopover } from "@/components/ui/help-popover";
import { Loading, PartCell, Pill, Table, TabHeader, daysFromToday, money, td } from "./common";
import { isDemo } from "@/lib/demo/flag";

interface Cycle {
  part_id: number;
  code: string;
  description: string | null;
  image_path: string | null;
  qty_on_hand: number;
  machine_id: number | null;
  station_id: number | null;
  events: number;
  cycle_days: number;
  variability: number;
  avg_qty: number;
  last_replaced: string;
  next_due: string;
  order_by: string;
  lead_time_days: number;
}

export function WearTab() {
  const { machineName, stationName } = useApp();
  const [rows, setRows] = useState<Cycle[] | null>(null);
  useEffect(() => {
    supabaseBrowser()
      .from("part_wear_cycles")
      .select("*")
      .order("next_due")
      .then(({ data }) => setRows((data as Cycle[]) ?? []));
  }, []);
  if (!rows) return <Loading />;
  return (
    <div>
      <Table head={["Part", "Where", "Every", "Last replaced", "Next due", "Order by", "Stock"]} empty={rows.length === 0}>
        {rows.map((r) => {
          const due = daysFromToday(r.next_due)!;
          const orderIn = daysFromToday(r.order_by)!;
          return (
            <tr key={r.part_id}>
              <td className={td}>
                <PartCell id={r.part_id} code={r.code} description={r.description} image={r.image_path} />
              </td>
              <td className={`${td} text-xs`}>
                {machineName(r.machine_id)}
                {r.station_id ? <div className="text-slate-500">{stationName(r.station_id)}</div> : null}
              </td>
              <td className={`${td} whitespace-nowrap`}>
                ~{r.cycle_days} days
                <div className="text-xs text-slate-500">
                  {r.events}× seen, ±{Math.round(r.variability * 100)}%
                </div>
              </td>
              <td className={`${td} whitespace-nowrap`}>{fmtDate(r.last_replaced)}</td>
              <td className={`${td} whitespace-nowrap`}>
                {due < 0 ? <Pill tone="red">Overdue {-due} d</Pill> : due <= 14 ? <Pill tone="amber">In {due} d</Pill> : fmtDate(r.next_due)}
              </td>
              <td className={`${td} whitespace-nowrap`}>
                {orderIn <= 0 ? <Pill tone="red">Order now</Pill> : orderIn <= 14 ? <Pill tone="amber">In {orderIn} d</Pill> : fmtDate(r.order_by)}
              </td>
              <td className={td}>
                {r.qty_on_hand >= Math.ceil(r.avg_qty) ? (
                  <Pill tone="green">{r.qty_on_hand} ready</Pill>
                ) : (
                  <Pill tone="red">{r.qty_on_hand} (need {Math.ceil(r.avg_qty)})</Pill>
                )}
              </td>
            </tr>
          );
        })}
      </Table>
    </div>
  );
}

interface Kit {
  id: number;
  name: string;
  description: string | null;
  machine_id: number | null;
  is_demo: boolean;
  kit_parts: { qty: number; parts: { id: number; code: string; description: string | null; image_path: string | null; qty_on_hand: number; qty_unknown: boolean } }[];
}
interface Pair {
  part_a: number;
  code_a: string;
  desc_a: string | null;
  part_b: number;
  code_b: string;
  desc_b: string | null;
  together: number;
  confidence: number;
  machine_id: number | null;
}

export function KitsTab({ toast }: { toast: (m: string, ok?: boolean) => void }) {
  const { can, machineName } = useApp();
  const [kits, setKits] = useState<Kit[] | null>(null);
  const [pairs, setPairs] = useState<Pair[]>([]);
  const load = async () => {
    const sb = supabaseBrowser();
    const [k, p] = await Promise.all([
      sb.from("kits").select("*, kit_parts(qty, parts(id, code, description, image_path, qty_on_hand, qty_unknown))").order("name"),
      sb.from("part_pairs").select("*").order("together", { ascending: false }).limit(50),
    ]);
    setKits((k.data as Kit[]) ?? []);
    setPairs((p.data as Pair[]) ?? []);
  };
  useEffect(() => {
    load();
  }, []);

  const inKit = useMemo(() => {
    const s = new Set<string>();
    for (const k of kits ?? []) {
      const ids = k.kit_parts.map((x) => x.parts.id);
      for (const a of ids) for (const b of ids) s.add(`${a}-${b}`);
    }
    return s;
  }, [kits]);

  async function makeKit(p: Pair) {
    const sb = supabaseBrowser();
    const { data, error } = await sb
      .from("kits")
      .insert({ name: `${p.desc_a ?? p.code_a} + ${p.desc_b ?? p.code_b}`.slice(0, 80), machine_id: p.machine_id, description: `Replaced together ${p.together} times` })
      .select()
      .single();
    if (error) return toast(errMsg(error), false);
    const { error: e2 } = await sb.from("kit_parts").insert([
      { kit_id: data.id, part_id: p.part_a, qty: 1 },
      { kit_id: data.id, part_id: p.part_b, qty: 1 },
    ]);
    if (e2) return toast(errMsg(e2), false);
    toast("Kit created");
    load();
  }
  async function removeKit(id: number) {
    if (!confirm("Delete this kit? The parts themselves are not affected.")) return;
    const { error } = await supabaseBrowser().from("kits").delete().eq("id", id);
    if (error) toast(errMsg(error), false);
    else load();
  }

  if (!kits) return <Loading />;
  const editable = can("storekeeper", "buyer", "admin");
  return (
    <div className="space-y-6">
      <TabHeader
        title="Parts used together"
        line="Parts that are usually replaced at the same time, so you can keep them as a kit or order them together."
      >
        <p>We look for parts taken out on the same day for the same machine again and again.</p>
        <p>The more often they appear together, the stronger the match.</p>
      </TabHeader>
      <div>
        <h3 className="mb-3 section-title">Kits</h3>
        <div className="grid gap-3 md:grid-cols-2">
          {kits.map((k) => {
            const short = k.kit_parts.filter((x) => x.parts.qty_unknown || x.parts.qty_on_hand < x.qty);
            return (
              <div key={k.id} className="card p-4">
                <div className="mb-2 flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{k.name}</div>
                    <div className="text-xs text-slate-500">
                      {machineName(k.machine_id)} · {k.kit_parts.length} parts {k.is_demo && !isDemo() && "· demo"}
                    </div>
                  </div>
                  {short.length === 0 ? <Pill tone="green">Ready</Pill> : <Pill tone="red">{short.length} short</Pill>}
                  {editable && (
                    <button className="rounded p-1 text-slate-400 hover:text-red-600" onClick={() => removeKit(k.id)} aria-label="Delete kit">
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>
                <div className="space-y-1">
                  {k.kit_parts.map((x) => (
                    <div key={x.parts.id} className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <PartCell id={x.parts.id} code={x.parts.code} description={x.parts.description} image={x.parts.image_path} />
                      </div>
                      <span className={x.parts.qty_unknown || x.parts.qty_on_hand < x.qty ? "text-xs font-semibold text-red-600" : "text-xs text-slate-500"}>
                        {x.qty} needed · {x.parts.qty_unknown ? "?" : x.parts.qty_on_hand} in stock
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
          {kits.length === 0 && <div className="card p-6 text-sm text-slate-500">No kits yet. Create one from the suggestions below.</div>}
        </div>
      </div>
      <div>
        <h3 className="mb-3 section-title">Parts often replaced together</h3>
        <Table head={["Part A", "Part B", "Together", "How often", ""]} empty={pairs.length === 0}>
          {pairs.map((p) => (
            <tr key={`${p.part_a}-${p.part_b}`}>
              <td className={td}>
                <PartCell id={p.part_a} code={p.code_a} description={p.desc_a} />
              </td>
              <td className={td}>
                <PartCell id={p.part_b} code={p.code_b} description={p.desc_b} />
              </td>
              <td className={td}>{p.together}×</td>
              <td className={td}>{Math.round(p.confidence * 100)}%</td>
              <td className={td}>
                {inKit.has(`${p.part_a}-${p.part_b}`) ? (
                  <Pill tone="blue">In a kit</Pill>
                ) : (
                  editable && (
                    <button className="btn-secondary whitespace-nowrap" onClick={() => makeKit(p)}>
                      <PackagePlus className="size-4" /> Make kit
                    </button>
                  )
                )}
              </td>
            </tr>
          ))}
        </Table>
      </div>
    </div>
  );
}

interface Dead {
  part_id: number;
  code: string;
  description: string | null;
  image_path: string | null;
  qty_on_hand: number;
  bin: string | null;
  machine: string | null;
  machine_in_use: boolean;
  last_used: string | null;
  days_idle: number | null;
  unit_price: number | null;
  price_estimated: boolean;
  value_tied_up: number;
}

export function DeadStockTab() {
  const [days, setDays] = useState(365);
  const [rows, setRows] = useState<Dead[] | null>(null);
  useEffect(() => {
    setRows(null);
    supabaseBrowser()
      .from("dead_stock")
      .select("*")
      .or(`days_idle.gt.${days},days_idle.is.null`)
      .order("value_tied_up", { ascending: false })
      .limit(500)
      .then(({ data }) => setRows((data as Dead[]) ?? []));
  }, [days]);
  const total = (rows ?? []).reduce((s, r) => s + Number(r.value_tied_up), 0);
  return (
    <div>
      <TabHeader
        title="Dead stock"
        line="Parts that have not been used for a long time, and the money tied up in them on the shelf."
      >
        <p>We count how long it has been since each part was last taken out.</p>
        <p>Parts with no stock movement in our records show <strong>No movement</strong> — which may only mean the paper logbook did not record it.</p>
      </TabHeader>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <select className="input w-auto" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={180}>Not used for 6 months</option>
          <option value={365}>Not used for 1 year</option>
          <option value={730}>Not used for 2 years</option>
        </select>
        {rows && (
          <span className="text-sm">
            <b>{rows.length}</b> parts · about <b>{money(total, true)}</b> tied up
          </span>
        )}
        <button className="btn-secondary ml-auto" onClick={() => rows && downloadCsv("dead_stock.csv", rows as unknown as Record<string, unknown>[])}>
          <Download className="size-4" /> CSV
        </button>
      </div>
      {!rows ? (
        <Loading />
      ) : (
        <Table
          head={[
            "Part",
            "Bin",
            "Machine",
            "Qty",
            <>Last used <HelpPopover label="What does Last used mean?" iconClassName="size-3.5"><p>The date this part was last taken out, and how long ago. <strong>No movement</strong> means there is no withdrawal for it in our records.</p></HelpPopover></>,
            "Value",
          ]}
          empty={rows.length === 0}
        >
          {rows.slice(0, 200).map((r) => (
            <tr key={r.part_id}>
              <td className={td}>
                <PartCell id={r.part_id} code={r.code} description={r.description} image={r.image_path} />
              </td>
              <td className={td}>{r.bin ?? "—"}</td>
              <td className={`${td} text-xs`}>
                {r.machine ?? "—"} {!r.machine_in_use && <Pill tone="red">not in use</Pill>}
              </td>
              <td className={td}>{r.qty_on_hand}</td>
              <td className={`${td} whitespace-nowrap`}>{r.last_used ? `${fmtDate(r.last_used)} (${r.days_idle} d)` : <span className="text-slate-400">No movement</span>}</td>
              <td className={`${td} whitespace-nowrap`}>{money(r.value_tied_up, r.price_estimated)}</td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
