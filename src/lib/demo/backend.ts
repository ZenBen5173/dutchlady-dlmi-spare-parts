import { ACTIONS } from "./actions";
import { derive, fillGaps, nextId } from "./fill";
import { keep, kept, onKeptElsewhere } from "./keep";
import { matches, matching, QueryError, select, type Row } from "./query";
import { VIEWS, type Tables } from "./views";

/**
 * The demo's stand-in for the database. It reads the real tables once, fills the gaps with sample data (fill.ts) and
 * from then on answers every query and every change from that copy, which stays in this browser (keep.ts). Nothing is
 * ever sent back: a request it doesn't know fails instead of reaching the real database.
 */

const TABLES = [
  "parts", "part_codes", "machines", "stations", "suppliers", "profiles", "stock_movements", "restock_tasks", "notifications", "stock_counts",
  "stock_count_lines", "purchase_orders", "purchase_order_lines", "part_prices", "part_documents", "calendar_events", "kits", "kit_parts",
  "service_plans", "service_plan_parts", "warranty_claims", "procedures", "app_settings", "part_boxes", "machine_checks", "downtime_settings",
];
/** Tables without an id, and the order to page through them. */
const ORDER: Record<string, string> = { kit_parts: "kit_id,part_id", service_plan_parts: "plan_id,part_id", warranty_claims: "movement_id", app_settings: "key" };
/** Real accounts and settings can't be tried out: a change that looks saved but isn't would be worse than a clear no. */
const REAL_ONLY = new Set(["profiles", "app_settings"]);
export const REAL_ONLY_MSG = "This is a demo, so accounts, settings and photos can't be changed.";

const DEFAULTS: Record<string, Row> = {
  suppliers: { contact_name: null, phone: null, email: null, lead_time_days: 14, notes: null, shipping_cost: 0, is_oem: false, is_demo: true, logo_path: null },
  part_codes: { code_type: "other" },
  part_prices: { qty: 1, shipping_total: null, order_id: null, note: null },
  part_documents: { file_path: null, url: null, page: null },
  calendar_events: { kind: "holiday", supplier_id: null, machine_id: null, is_demo: true },
  kits: { description: null, machine_id: null, station_id: null, is_demo: true },
  kit_parts: { qty: 1 },
  service_plans: { machine_id: null, notes: null, status: "planned", is_demo: true },
  service_plan_parts: { qty: 1 },
  warranty_claims: { status: "claimed", note: null },
};
const CHILDREN: Record<string, [table: string, key: string]> = { kits: ["kit_parts", "kit_id"], service_plans: ["service_plan_parts", "plan_id"] };

type Listener = { table: string; event: string; filter?: string; run: (payload: { eventType: string; new: Row; old: Row }) => void };
const listeners = new Set<Listener>();

/** Tells the open page about a change, as the database's live updates do. */
function changed(table: string, event: "INSERT" | "UPDATE" | "DELETE", row: Row) {
  const copy = { ...row };
  setTimeout(() => {
    for (const l of listeners) {
      if (l.table !== table || (l.event !== "*" && l.event !== event)) continue;
      const at = l.filter?.indexOf("=") ?? -1;
      if (l.filter && !matches(copy[l.filter.slice(0, at)], l.filter.slice(at + 1))) continue;
      l.run({ eventType: event, new: event === "DELETE" ? {} : copy, old: event === "DELETE" ? copy : {} });
    }
  });
}

/** Stands in for a Supabase channel: it hears the demo's own changes and never the real ones. */
export function demoChannel() {
  const mine: Listener[] = [];
  const channel = {
    demo: true,
    on(_kind: string, opts: { event: string; table: string; filter?: string }, run: Listener["run"]) {
      mine.push({ ...opts, run });
      return channel;
    },
    subscribe() {
      mine.forEach((l) => listeners.add(l));
      return channel;
    },
    unsubscribe() {
      mine.forEach((l) => listeners.delete(l));
    },
  };
  return channel;
}

export interface Backend {
  t: Tables;
  me: Row;
}
type Fetch = typeof fetch;

/** Who is signed in, from the token that goes with every request. */
function userOf(headers: Headers) {
  const token = headers.get("authorization")?.split(".")[1];
  if (!token) throw new QueryError("Not signed in", "DEMO", 401);
  return JSON.parse(atob(token.replace(/-/g, "+").replace(/_/g, "/"))).sub as string;
}

async function load(real: Fetch, base: string, auth: Headers, id: string): Promise<Backend> {
  const before = await kept(id);
  if (before) return { t: before, me: before.profiles.find((p) => p.id === id)! };
  const headers = { apikey: auth.get("apikey") ?? "", authorization: auth.get("authorization") ?? "" };
  const read = async (table: string) => {
    const rows: Row[] = [];
    for (;;) {
      const res = await real(`${base}${table}?select=*&order=${ORDER[table] ?? "id"}&limit=1000&offset=${rows.length}`, { headers });
      // a table the database doesn't have yet is simply empty, and gets sample rows
      if (res.status === 404) return [];
      if (!res.ok) throw new QueryError(`Could not load ${table}`, "DEMO", 503);
      const page = (await res.json()) as Row[];
      rows.push(...page);
      if (page.length < 1000) return rows;
    }
  };
  const t: Tables = Object.fromEntries(await Promise.all(TABLES.map(async (name) => [name, await read(name)] as const)));
  const me = t.profiles.find((p) => p.id === id);
  if (!me) throw new QueryError("Not signed in", "DEMO", 401);
  fillGaps(t, me);
  return { t, me };
}

const views = new Map<string, Row[]>();

function sourceOf({ t }: Backend) {
  return (table: string): Row[] | null => {
    if (!(table in VIEWS)) return t[table] ?? null;
    if (!views.has(table)) views.set(table, VIEWS[table](t));
    return views.get(table)!;
  };
}

function insert(b: Backend, table: string, body: Row | Row[], params: URLSearchParams, prefer: string): Row[] {
  const rows = b.t[table];
  const keys = (params.get("on_conflict") ?? (table === "warranty_claims" ? "movement_id" : "id")).split(",");
  return [body].flat().flatMap((given) => {
    const same = prefer.includes("resolution=") && rows.find((r) => keys.every((k) => given[k] != null && r[k] === given[k]));
    if (same) {
      if (prefer.includes("ignore-duplicates")) return [];
      Object.assign(same, given);
      changed(table, "UPDATE", same);
      return [same];
    }
    const id = table in ORDER ? {} : { id: nextId(rows) };
    const row: Row = { ...id, created_at: new Date().toISOString(), created_by: b.me.id, ...DEFAULTS[table], ...given };
    rows.push(row);
    changed(table, "INSERT", row);
    return [row];
  });
}

/** Alternative codes are also kept on the part itself, for searching. */
function syncCodes({ t }: Backend) {
  const codes = new Map<number, string[]>();
  for (const c of t.part_codes) codes.set(c.part_id, [...(codes.get(c.part_id) ?? []), c.code]);
  for (const p of t.parts) {
    p.alt_codes = codes.get(p.id)?.join(" ") ?? "";
    derive(p);
  }
}

function write(b: Backend, method: string, table: string, body: Row | Row[], params: URLSearchParams, prefer: string): Row[] {
  if (REAL_ONLY.has(table)) throw new QueryError(REAL_ONLY_MSG);
  if (!b.t[table]) throw new QueryError(`The demo can't change ${table}`);
  let rows: Row[];
  if (method === "POST") rows = insert(b, table, body, params, prefer);
  else {
    rows = matching(b.t[table], params);
    if (method === "PATCH")
      for (const r of rows) {
        Object.assign(r, body);
        if (table === "parts") derive(r);
        changed(table, "UPDATE", r);
      }
    else {
      const gone = new Set(rows);
      b.t[table] = b.t[table].filter((r) => !gone.has(r));
      const child = CHILDREN[table];
      if (child) b.t[child[0]] = b.t[child[0]].filter((r) => !rows.some((x) => x.id === r[child[1]]));
      for (const r of rows) changed(table, "DELETE", r);
    }
  }
  if (table === "part_codes") syncCodes(b);
  views.clear();
  keep(b.me.id, b.t);
  return rows;
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(body === undefined || status === 204 ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

/** Answers one database request. `path` is what comes after /rest/v1/. */
export async function answer(b: Backend, method: string, path: string, params: URLSearchParams, headers: Headers, body: unknown, real?: () => Promise<Response>): Promise<Response> {
  try {
    const prefer = headers.get("prefer") ?? "";
    if (path.startsWith("rpc/")) {
      const name = path.slice(4);
      if (name === "search_parts_fuzzy" && real) {
        // only looks parts up, so the real search can do it. The stock shown is the demo's.
        const res = await real();
        if (!res.ok) return res;
        const parts = new Map(b.t.parts.map((p) => [p.id, p]));
        return json(((await res.json()) as Row[]).map((r) => {
          const p = parts.get(r.id);
          return p ? { ...r, qty_on_hand: p.qty_on_hand, qty_unknown: p.qty_unknown, machine_id: p.machine_id, station_id: p.station_id } : r;
        }));
      }
      if (name.startsWith("admin_")) throw new QueryError(REAL_ONLY_MSG);
      const act = ACTIONS[name];
      if (!act) throw new QueryError(`The demo can't do this yet (${name})`);
      const result = act({ ...b, changed }, (body ?? {}) as Row);
      views.clear();
      keep(b.me.id, b.t);
      return result === null && name !== "part_count_lock" ? json(undefined, 204) : json(result);
    }

    let rows: Row[];
    const extra: Record<string, string> = {};
    if (method === "GET" || method === "HEAD") {
      const found = select(sourceOf(b), path, params);
      rows = found.rows;
      // the invented people sign the sample records, but they are not accounts
      if (path === "profiles" && !params.has("id")) rows = rows.filter((r) => !String(r.id).startsWith("demo-"));
      const range = rows.length ? `${found.from}-${found.from + rows.length - 1}` : "*";
      extra["content-range"] = `${range}/${prefer.includes("count=") ? found.total : "*"}`;
      if (method === "HEAD") return json(undefined, 200, extra);
    } else {
      rows = write(b, method, path, (body ?? {}) as Row | Row[], params, prefer);
      if (!prefer.includes("return=representation")) return json(undefined, method === "POST" ? 201 : 204);
    }
    if (headers.get("accept")?.includes("vnd.pgrst.object")) {
      if (rows.length !== 1) throw new QueryError("JSON object requested, multiple (or no) rows returned", "PGRST116", 406);
      return json(rows[0], 200, extra);
    }
    return json(rows, 200, extra);
  } catch (e) {
    const err = e instanceof QueryError ? e : new QueryError(e instanceof Error ? e.message : String(e), "DEMO", 500);
    return json({ code: err.code, message: err.message, details: null, hint: null }, err.status);
  }
}

let backend: Promise<Backend> | null = null;
let owner: string | null = null;
const reload = () => {
  backend = null;
  views.clear();
};
// the next request picks up what the other tab saved
onKeptElsewhere(reload);

export async function demoFetch(real: Fetch, url: URL, init: RequestInit): Promise<Response> {
  const base = `${url.origin}/rest/v1/`;
  const headers = new Headers(init.headers);
  try {
    const user = userOf(headers);
    if (user !== owner) reload();
    owner = user;
    backend ??= load(real, base, headers, user);
    const b = await backend;
    const body = typeof init.body === "string" && init.body ? JSON.parse(init.body) : undefined;
    return await answer(b, init.method ?? "GET", url.pathname.slice("/rest/v1/".length), url.searchParams, headers, body, () => real(url, init));
  } catch (e) {
    // loading failed: let the next request try again
    backend = null;
    return json({ code: "DEMO", message: e instanceof Error ? e.message : String(e), details: null, hint: null }, 400);
  }
}
