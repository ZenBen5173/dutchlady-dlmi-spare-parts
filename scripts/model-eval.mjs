// Evaluates the self-learning stock-out model (src/lib/stockModel.ts) with prequential, test-then-train scoring.
//
//   node scripts/model-eval.mjs                      simulated one-year store (same patterns as the demo data)
//   node scripts/model-eval.mjs movements.json [parts.json]   your own export: [{id, part_id, type, qty, balance_after, reason, created_at}],
//                                                    and optionally every part id ([1, 2, ...]) so parts never used are asked too
//
// Needs Node 22.18 or newer (it loads the TypeScript model file directly).
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { evaluate, emptyModel, learnAll, predict } from "../src/lib/stockModel.ts";

/** Small seeded random number generator, so every run gives the same simulated store. */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A year of store activity shaped like the app's demo data (wear parts on a cycle, kits replaced together,
 * random breakdowns), plus a stock balance per part and a simple reorder rule, so real stock-outs happen.
 */
export function simulate(seed = 7, nParts = 1446) {
  const r = rng(seed);
  const DAY = 86400000;
  const start = Date.UTC(2025, 11, 1);
  const days = 365;
  const demand = []; // { pid, day, qty, reason }
  const wear = Array.from({ length: 45 }, (_, i) => i + 1);
  for (const pid of wear) {
    const cycle = 30 + Math.floor(r() * 90);
    let d = Math.floor(r() * cycle);
    while (d < days) {
      demand.push({ pid, day: d, qty: 1 + (r() < 0.3 ? 1 : 0), reason: "Wear replacement" });
      d += Math.max(7, Math.round(cycle * (0.88 + r() * 0.24)));
    }
  }
  for (let k = 0; k < 6; k++) {
    const kit = [100 + k * 3, 101 + k * 3, 102 + k * 3];
    const cycle = 45 + Math.floor(r() * 45);
    let d = Math.floor(r() * cycle);
    while (d < days) {
      for (const pid of kit) demand.push({ pid, day: d, qty: 1, reason: "Planned maintenance" });
      d += Math.max(14, Math.round(cycle * (0.9 + r() * 0.2)));
    }
  }
  const reasons = ["Breakdown repair", "Wear replacement", "Damaged", "Planned maintenance"];
  for (let i = 0; i < 250; i++) {
    // breakdowns favour a smaller set of parts, like real stores
    const pid = r() < 0.6 ? 1 + Math.floor(r() * 120) : 1 + Math.floor(r() * nParts);
    demand.push({ pid, day: Math.floor(r() * days), qty: 1, reason: reasons[Math.floor(r() * 4)] });
  }
  demand.sort((a, b) => a.day - b.day);

  // stock: each part starts with 1-6, reorders 2-6 when it reaches 1 or less, arriving after a 7-42 day lead time
  const stock = new Map();
  const lead = new Map();
  const restock = new Map();
  const onOrder = new Map();
  const S = (pid) => {
    if (!stock.has(pid)) {
      stock.set(pid, 1 + Math.floor(r() * 6));
      lead.set(pid, [7, 10, 14, 42][Math.floor(r() * 4)]);
      restock.set(pid, 2 + Math.floor(r() * 5));
    }
    return stock.get(pid);
  };
  const rows = [];
  let id = 1;
  const at = (day) => new Date(start + day * DAY + 9 * 3600000).toISOString();
  const deliveries = []; // { pid, day, qty }
  let di = 0;
  for (const dmd of demand) {
    deliveries.sort((a, b) => a.day - b.day);
    while (di < deliveries.length && deliveries[di].day <= dmd.day) {
      const del = deliveries[di++];
      stock.set(del.pid, S(del.pid) + del.qty);
      onOrder.delete(del.pid);
      rows.push({ id: id++, part_id: del.pid, type: "receive", qty: del.qty, balance_after: stock.get(del.pid), reason: null, created_at: at(del.day) });
    }
    const have = S(dmd.pid);
    if (have <= 0) continue; // nothing on the shelf: the need goes unmet
    const q = Math.min(have, dmd.qty);
    stock.set(dmd.pid, have - q);
    rows.push({ id: id++, part_id: dmd.pid, type: "take", qty: -q, balance_after: have - q, reason: dmd.reason, created_at: at(dmd.day) });
    if (r() < 0.04) {
      // brought one back unused
      stock.set(dmd.pid, stock.get(dmd.pid) + 1);
      rows.push({ id: id++, part_id: dmd.pid, type: "return", qty: 1, balance_after: stock.get(dmd.pid), reason: null, created_at: at(dmd.day) });
    }
    if (stock.get(dmd.pid) <= 1 && !onOrder.has(dmd.pid)) {
      onOrder.set(dmd.pid, true);
      deliveries.push({ pid: dmd.pid, day: dmd.day + lead.get(dmd.pid), qty: restock.get(dmd.pid) });
    }
  }
  return { rows, lead };
}

/**
 * Baseline: a small decision tree (depth 2, Gini splits), retrained at each weekly check on the weeks whose 30 days
 * had already ended, on four facts per part: takes so far, days since the last take, days since first seen, and
 * shelf balance. Its yes/no cut-off is chosen the same way as the model's. Scored on the same cases as the model.
 */
function decisionTree(rows, { horizonDays = 30, stepDays = 7, warmupDays = 28, partIds = [] } = {}) {
  const DAY = 86400000, H = horizonDays;
  const s = [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id);
  const ts = s.map((r) => Date.parse(r.created_at));
  const hist = new Map();
  const cases = [];
  let i = 0;
  for (let c = ts[0] + warmupDays * DAY; s.length && c <= ts.at(-1) - H * DAY; c += stepDays * DAY) {
    while (i < s.length && ts[i] < c) {
      const r = s[i];
      const h = hist.get(r.part_id) ?? { first: ts[i], takes: 0, last: null, bal: 0 };
      if (r.type === "take") (h.takes++, (h.last = ts[i]));
      if (r.balance_after != null) h.bal = Number(r.balance_after);
      hist.set(r.part_id, h);
      i++;
    }
    const used = new Set();
    for (let j = i; j < s.length && ts[j] <= c + H * DAY; j++) if (s[j].type === "take") used.add(s[j].part_id);
    for (const pid of new Set([...partIds, ...hist.keys()])) {
      const h = hist.get(pid);
      const f = h ? [h.takes, h.last ? (c - h.last) / DAY : 9999, (c - h.first) / DAY, h.bal] : [0, 9999, 0, 0];
      cases.push({ c, f, y: used.has(pid) });
    }
  }
  const gini = (a, pos) => (a ? 2 * pos * (1 - pos / a) : 0);
  const grow = (rs, depth) => {
    const pos = rs.filter((r) => r.y).length;
    const leaf = { p: (pos + 0.5) / (rs.length + 1) };
    if (!depth || !pos || pos === rs.length) return leaf;
    let best = null;
    for (let j = 0; j < 4; j++) {
      const sorted = [...rs].sort((a, b) => a.f[j] - b.f[j]);
      let lp = 0;
      for (let k = 0; k < sorted.length - 1; k++) {
        if (sorted[k].y) lp++;
        if (sorted[k].f[j] === sorted[k + 1].f[j] || k + 1 < 5 || sorted.length - k - 1 < 5) continue;
        const g = gini(k + 1, lp) + gini(sorted.length - k - 1, pos - lp);
        if (!best || g < best.g) best = { g, j, t: (sorted[k].f[j] + sorted[k + 1].f[j]) / 2 };
      }
    }
    if (!best) return leaf;
    return { ...best, l: grow(rs.filter((r) => r.f[best.j] <= best.t), depth - 1), r: grow(rs.filter((r) => r.f[best.j] > best.t), depth - 1) };
  };
  const prob = (n, f) => (n.l ? prob(f[n.j] <= n.t ? n.l : n.r, f) : n.p);
  const out = [];
  for (const c of [...new Set(cases.map((x) => x.c))]) {
    const past = cases.filter((x) => x.c + H * DAY <= c);
    const tree = past.some((x) => x.y) ? grow(past, 2) : null;
    let cut = null;
    if (tree) {
      // best-F1 cut-off on the past, as for the model
      const sc = past.map((x) => ({ s: prob(tree, x.f), y: x.y })).sort((a, b) => b.s - a.s);
      const pos = sc.filter((x) => x.y).length;
      let tp = 0, fp = 0, bf = -1;
      sc.forEach((x, k) => {
        x.y ? tp++ : fp++;
        if (k + 1 < sc.length && sc[k + 1].s === x.s) return;
        const f1 = (2 * tp) / (tp + fp + pos);
        if (f1 > bf) (bf = f1), (cut = x.s);
      });
    }
    for (const x of cases.filter((x) => x.c === c)) {
      const sc = tree ? prob(tree, x.f) : 0;
      out.push({ s: sc, pred: cut != null && sc >= cut, y: x.y });
    }
  }
  let tp = 0, fp = 0, tn = 0, fn = 0;
  for (const r of out) r.pred ? (r.y ? tp++ : fp++) : r.y ? fn++ : tn++;
  const precision = tp / (tp + fp), recall = tp / (tp + fn);
  return { accuracy: (tp + tn) / out.length, precision, recall, f1: (2 * precision * recall) / (precision + recall), auc: aucOf(out) };
}

function aucOf(rows) {
  const s = [...rows].sort((a, b) => a.s - b.s);
  let pos = 0, neg = 0, sum = 0;
  for (let i = 0; i < s.length; ) {
    let j = i;
    while (j < s.length && s[j].s === s[i].s) j++;
    for (let k = i; k < j; k++) s[k].y ? ((sum += (i + j + 1) / 2), pos++) : neg++;
    i = j;
  }
  return (sum - (pos * (pos + 1)) / 2) / (pos * neg);
}

const pct = (x) => (Number.isFinite(x) ? `${(x * 100).toFixed(1)}%` : "n/a");
const fix = (x) => x.toFixed(3);

function row(name, sc) {
  return `  ${name.padEnd(10)} accuracy ${pct(sc.accuracy).padStart(6)}  precision ${pct(sc.precision).padStart(6)}  recall ${pct(sc.recall).padStart(6)}  F1 ${pct(sc.f1).padStart(6)}  AUC ${Number.isFinite(sc.auc) ? sc.auc.toFixed(3) : "n/a"}`;
}

function report(name, rows, opts) {
  const e = evaluate(rows, opts);
  console.log(`\n== ${name}: ${rows.length} movements ==`);
  console.log(`checkpoints ${e.checkpoints}, part forecasts scored ${e.forecasts}, horizon ${e.horizonDays} days`);
  console.log(`units used next ${e.horizonDays} days, MAE per part:  model ${fix(e.maeModel)}   old rule ${fix(e.maeRule)}   "no usage" guess ${fix(e.maeNaive)}`);
  console.log(`units used next ${e.horizonDays} days, RMSE per part: model ${fix(e.rmseModel)}   old rule ${fix(e.rmseRule)}   "no usage" guess ${fix(e.rmseNaive)}`);
  console.log(`"will it be used in ${e.horizonDays} days?" (${e.usage.model.positives} yes of ${e.usage.model.cases})`);
  console.log(row("model", e.usage.model));
  console.log(row("old rule", e.usage.rule));
  console.log(row("tree", decisionTree(rows, opts)));
  console.log(row("random", e.usage.random));
  if (e.stockout) {
    console.log(`"will it run out within its lead time?" (${e.stockout.model.positives} yes of ${e.stockout.model.cases}; model says yes at Medium or High)`);
    console.log(row("model", e.stockout.model));
    console.log(row("old rule", e.stockout.rule));
  }
  return e;
}

const isMain = !!process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
const file = process.argv[2];
if (!isMain) {
  // imported for its simulate() only
} else if (file) {
  const rows = JSON.parse(readFileSync(file, "utf8"));
  const partIds = process.argv[3] ? JSON.parse(readFileSync(process.argv[3], "utf8")) : undefined;
  report(file, rows, { warmupDays: 14, stepDays: 7, nParts: partIds?.length, partIds });
} else {
  // seed 7 was used to choose the settings in MODEL_CONFIG; seed 11 is a fresh year the settings never saw
  const tune = simulate(7);
  report("Simulated store, 1 year (seed 7, used for tuning)", tune.rows, { nParts: 1446, leadDays: (pid) => tune.lead.get(pid) ?? 14 });
  const { rows, lead } = simulate(11);
  report("Simulated store, 1 year (seed 11, test)", rows, { nParts: 1446, leadDays: (pid) => lead.get(pid) ?? 14 });
  const m = learnAll(emptyModel(), rows, { nParts: 1446 });
  const counts = {};
  for (const pid of Object.keys(m.parts)) {
    const p = predict(m, { id: Number(pid), qty_on_hand: m.parts[pid].balance ?? 0, lead_time_days: lead.get(Number(pid)) }, { now: m.tLast, nParts: 1446 });
    counts[p.risk] = (counts[p.risk] ?? 0) + 1;
  }
  console.log("risk classes at the end of the year (parts with history):", counts);
}
