// Answers the app's database queries from rows held in the browser. It reads the same web addresses Supabase does
// (PostgREST), but only the parts of that language this app uses.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;
/** All rows of a table or view, or null when there is no such table. */
export type Source = (table: string) => Row[] | null;

export class QueryError extends Error {
  constructor(message: string, public code = "P0001", public status = 400) {
    super(message);
  }
}

/** Splits on commas that are not inside brackets or quotes. */
export function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quoted = false;
  let cur = "";
  for (const ch of s) {
    if (ch === '"') quoted = !quoted;
    if (!quoted && ch === "(") depth++;
    if (!quoted && ch === ")") depth--;
    if (ch === "," && !depth && !quoted) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out.map((x) => x.trim());
}

interface Embed {
  name: string;
  table: string;
  hint: string | null;
  inner: boolean;
  select: Select;
}
interface Select {
  all: boolean;
  cols: string[];
  embeds: Embed[];
}

export function parseSelect(s: string): Select {
  const out: Select = { all: false, cols: [], embeds: [] };
  for (const part of splitTop(s || "*")) {
    const open = part.indexOf("(");
    if (part === "*") out.all = true;
    else if (open < 0) out.cols.push(part);
    else {
      const [head, ...mods] = part.slice(0, open).split("!");
      const [alias, table] = head.includes(":") ? head.split(":") : [head, head];
      out.embeds.push({
        name: alias,
        table,
        hint: mods.find((m) => m !== "inner" && m !== "left") ?? null,
        inner: mods.includes("inner"),
        select: parseSelect(part.slice(open + 1, -1)),
      });
    }
  }
  return out;
}

const DATE = /^\d{4}-\d\d-\d\d/;
/** The database runs in UTC, so a time without a zone is UTC too. */
const time = (s: string) => Date.parse(/T.*(Z|[+-]\d\d:?\d\d)$/.test(s) || !s.includes("T") ? s : `${s}Z`);

function compare(a: unknown, b: unknown): number {
  if (typeof a === "number") return a - Number(b);
  if (typeof a === "boolean") return Number(a) - Number(b === true || b === "true");
  const [x, y] = [String(a), String(b)];
  if (DATE.test(x) && DATE.test(y)) return time(x) - time(y);
  return x < y ? -1 : x > y ? 1 : 0;
}

const unquote = (s: string) => (s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1).replace(/\\(.)/g, "$1") : s);

/** One condition such as "eq.4" or "not.is.null". As in SQL, comparing with an empty value is never true. */
export function matches(value: unknown, cond: string): boolean {
  if (cond.startsWith("not.")) {
    const rest = cond.slice(4);
    return (value != null || rest.startsWith("is.")) && !matches(value, rest);
  }
  const dot = cond.indexOf(".");
  const op = cond.slice(0, dot);
  const arg = cond.slice(dot + 1);
  if (op === "is") return arg === "null" ? value == null : value === (arg === "true");
  if (value == null) return false;
  switch (op) {
    case "eq":
      return compare(value, arg) === 0;
    case "neq":
      return compare(value, arg) !== 0;
    case "gt":
      return compare(value, arg) > 0;
    case "gte":
      return compare(value, arg) >= 0;
    case "lt":
      return compare(value, arg) < 0;
    case "lte":
      return compare(value, arg) <= 0;
    case "in":
      return splitTop(arg.slice(1, -1)).some((v) => compare(value, unquote(v)) === 0);
    case "like":
    case "ilike": {
      const re = arg.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/[%*]/g, ".*").replace(/_/g, ".");
      return new RegExp(`^${re}$`, op === "ilike" ? "is" : "s").test(String(value));
    }
  }
  throw new QueryError(`Demo mode can't filter with "${op}"`);
}

const RESERVED = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);
type Conds = [key: string, cond: string][];
const condsOf = (params: URLSearchParams): Conds => [...params].filter(([k]) => !RESERVED.has(k));

/** "(a.eq.1,b.lte.2)": true when any of them holds. */
const anyOf = (row: Row, group: string) =>
  splitTop(group.slice(1, -1)).some((c) => {
    const dot = c.indexOf(".");
    return matches(row[c.slice(0, dot)], c.slice(dot + 1));
  });

const passes = (row: Row, conds: Conds) => conds.every(([k, c]) => (k === "or" ? anyOf(row, c) : matches(row[k], c)));

/** Rows of a table that an update or delete applies to. */
export function matching(rows: Row[], params: URLSearchParams) {
  const conds = condsOf(params);
  // the same guard the database has: never change a whole table by mistake
  if (!conds.length) throw new QueryError("A change needs a filter", "21000");
  return rows.filter((r) => passes(r, conds));
}

/** The column that points at a row of this table. */
const KEY_TO: Record<string, string> = {
  parts: "part_id",
  machines: "machine_id",
  stations: "station_id",
  suppliers: "supplier_id",
  purchase_orders: "order_id",
  stock_counts: "count_id",
  kits: "kit_id",
  service_plans: "plan_id",
  stock_movements: "movement_id",
};

function linker(source: Source, base: string, sample: Row, e: Embed): (row: Row) => Row | Row[] | null {
  const target = source(e.table);
  if (!target) throw new QueryError(`Could not find the table '${e.table}'`, "PGRST205", 404);
  // a hint names the key: stock_counts_counted_by_fkey
  const own = e.hint ? e.hint.replace(`${base}_`, "").replace(/_fkey$/, "") : KEY_TO[e.table];
  if (own && own in sample) {
    const byId = new Map(target.map((r) => [r.id, r]));
    return (row) => byId.get(row[own]) ?? null;
  }
  const back = KEY_TO[base];
  if (!back) throw new QueryError(`Demo mode can't join ${base} with ${e.table}`);
  const groups = new Map<unknown, Row[]>();
  for (const r of target) groups.set(r[back], [...(groups.get(r[back]) ?? []), r]);
  return (row) => groups.get(row.id) ?? [];
}

/** Filters rows, joins what the select asks for and keeps only the asked columns. */
function project(source: Source, base: string, rows: Row[], sel: Select, conds: Conds): { full: Row; out: Row }[] {
  const names = new Set(sel.embeds.map((e) => e.name));
  const own = conds.filter(([k]) => !names.has(k) && !(k.includes(".") && names.has(k.split(".")[0])));
  let list = rows.filter((r) => passes(r, own)).map((full) => ({ full, out: pick(full, sel) }));
  if (!list.length) return list;
  for (const e of sel.embeds) {
    const link = linker(source, base, list[0].full, e);
    const inside: Conds = conds.filter(([k]) => k.startsWith(`${e.name}.`)).map(([k, c]) => [k.slice(e.name.length + 1), c]);
    const exists = conds.filter(([k]) => k === e.name).map(([, c]) => c);
    const need = e.inner || exists.includes("not.is.null");
    list = list.filter(({ full, out }) => {
      const found = link(full);
      const many = Array.isArray(found);
      const kept = project(source, e.table, many ? found : found ? [found] : [], e.select, inside).map((x) => x.out);
      out[e.name] = many ? kept : (kept[0] ?? null);
      return !need || kept.length > 0;
    });
    if (!list.length) break;
  }
  return list;
}

const pick = (row: Row, sel: Select): Row => (sel.all ? { ...row } : Object.fromEntries(sel.cols.map((c) => [c, row[c] ?? null])));

function sorter(order: string) {
  const keys = order.split(",").map((k) => {
    const [col, ...mods] = k.split(".");
    const desc = mods.includes("desc");
    // as Postgres does: empty values last going up, first going down, unless asked otherwise
    const nullsFirst = mods.includes("nullsfirst") || (desc && !mods.includes("nullslast"));
    return { col, desc, nullsFirst };
  });
  return (a: Row, b: Row) => {
    for (const { col, desc, nullsFirst } of keys) {
      const [x, y] = [a[col], b[col]];
      if (x == null && y == null) continue;
      if (x == null || y == null) return (x == null) === nullsFirst ? -1 : 1;
      const c = compare(x, y);
      if (c) return desc ? -c : c;
    }
    return 0;
  };
}

export function select(source: Source, table: string, params: URLSearchParams): { rows: Row[]; total: number; from: number } {
  const all = source(table);
  if (!all) throw new QueryError(`Could not find the table '${table}'`, "PGRST205", 404);
  const found = project(source, table, all, parseSelect(params.get("select") ?? "*"), condsOf(params));
  const order = params.get("order");
  if (order) {
    const by = sorter(order);
    found.sort((a, b) => by(a.full, b.full));
  }
  const from = Number(params.get("offset") ?? 0);
  const limit = Math.min(Number(params.get("limit") ?? 1000), 1000);
  return { rows: found.slice(from, from + limit).map((x) => x.out), total: found.length, from };
}
