/**
 * Self-learning stock-out model (online learning, no retraining).
 *
 * Every stock movement updates the model in one small step, the moment it is logged:
 *   1. Forget a little: older usage counts for less (exponential decay, half-life HALF_LIFE_DAYS).
 *   2. Learn: a withdrawal, spoiled item or missing stock at a count adds to the part's usage counts,
 *      a return takes units back off, and every movement updates the last known balance.
 *
 * For each part the model keeps a Gamma–Poisson (Bayesian) estimate of how often it is taken and how many
 * units go each time. Parts with little history lean on what the whole store does (a shared prior), and the
 * more a part is used the more its own history takes over. From that it predicts:
 *   - run-out risk class (high / medium / low): the chance that stock runs out before a new order could arrive,
 *   - stock-out date: when the current stock is used up at the learned rate,
 *   - reorder point: stock needed to cover the lead time 95% of the time.
 *
 * Pure TypeScript with no imports, so the same file runs in the app, in tests and in the evaluation script.
 */

export const MODEL_VERSION = 1;

export const MODEL_CONFIG = {
  /** Usage this many days old counts half as much as usage today. */
  halfLifeDays: 180,
  /** How many days of "store average" behaviour each part starts with before its own history. */
  priorDays: 60,
  /** Reorder point covers lead-time demand this often. */
  serviceLevel: 0.95,
  /** Chance of running out within the lead time at or above which a part is High risk. */
  highP: 0.3,
  /** … and Medium risk. */
  mediumP: 0.1,
  /**
   * Starting cut-off for "will it be used in the next 30 days?". In the evaluation the cut-off is learned
   * from outcomes already known at each check (see evaluate), so this is only the default for live use.
   */
  usedP: 0.2,
  /** Lead time used when a part and its supplier have none. */
  defaultLeadDays: 14,
};

const DAY = 86400000;
/** Decay time constant in days. */
const tau = () => MODEL_CONFIG.halfLifeDays / Math.LN2;

export type MovementKind = "take" | "return" | "receive" | "count_adjust" | "import";

/** The few movement fields the model reads. qty is signed as stored (a take is negative). */
export interface ModelMovement {
  id: number;
  part_id: number;
  type: MovementKind | string;
  qty: number;
  balance_after: number | null;
  reason?: string | null;
  created_at: string;
}

export interface PartState {
  /** Decayed count of usage events (withdrawals, spoiled items, stock missing at a count). */
  A: number;
  /** Decayed units used. */
  U: number;
  /** Time (ms) A and U were last decayed to. */
  t: number;
  /** All-time counts, not decayed. */
  events: number;
  unitsOut: number;
  returns: number;
  receipts: number;
  spoiled: number;
  firstT: number;
  lastOutT: number | null;
  /** Last balance written on a movement, if any. */
  balance: number | null;
}

export interface UpdateLogEntry {
  id: number;
  part_id: number;
  type: string;
  qty: number;
  spoiled: boolean;
  at: string;
  /** Units per week the model expected before and after this movement. */
  weeklyBefore: number;
  weeklyAfter: number;
}

export interface ModelState {
  version: number;
  /** Time (ms) of the first movement ever seen: every part's learning clock starts here. */
  t0: number | null;
  /** Time (ms) of the newest movement learned. */
  tLast: number | null;
  /** Store-wide decayed usage events and units, for the shared prior. */
  gA: number;
  gU: number;
  gT: number;
  parts: Record<number, PartState>;
  /** Highest movement id learned, and how many movements in all: used to fetch only what is new. */
  lastId: number;
  learned: number;
  spoiledTotal: number;
  /** Most recent updates, newest first. */
  log: UpdateLogEntry[];
  trainedAt: string | null;
}

export function emptyModel(): ModelState {
  return { version: MODEL_VERSION, t0: null, tLast: null, gA: 0, gU: 0, gT: 0, parts: {}, lastId: 0, learned: 0, spoiledTotal: 0, log: [], trainedAt: null };
}

const SPOILED = /spoil|damag|expir|scrap|defect|broken|reject|contamin/i;

const decay = (days: number) => Math.exp(-Math.max(0, days) / tau());

/** Decayed exposure (in days) from the start of learning to time t: the same for every part. */
function exposure(m: ModelState, t: number) {
  if (m.t0 == null) return 0;
  const d = Math.max(0, (t - m.t0) / DAY);
  return tau() * (1 - decay(d));
}

/** Learn from one movement. Changes the state in place and returns it. */
export function learn(m: ModelState, mv: ModelMovement, opts: { nParts?: number; keepLog?: number } = {}): ModelState {
  const t = new Date(mv.created_at).getTime();
  if (!Number.isFinite(t)) return m;
  if (m.t0 == null || t < m.t0) m.t0 = t;
  const nParts = opts.nParts ?? 1500;
  const before = opts.keepLog === 0 ? 0 : weeklyRate(m, mv.part_id, t, nParts);

  let p = m.parts[mv.part_id];
  if (!p) {
    p = { A: 0, U: 0, t, events: 0, unitsOut: 0, returns: 0, receipts: 0, spoiled: 0, firstT: t, lastOutT: null, balance: null };
    m.parts[mv.part_id] = p;
  }
  // 1. forget a little, for this part and for the store as a whole
  const dp = decay((t - p.t) / DAY);
  p.A *= dp;
  p.U *= dp;
  p.t = Math.max(p.t, t);
  const dg = decay((t - m.gT) / DAY);
  m.gA *= dg;
  m.gU *= dg;
  m.gT = Math.max(m.gT, t);

  // 2. learn from what happened
  const q = Math.abs(Number(mv.qty) || 0);
  const spoiled = mv.type === "take" && !!mv.reason && SPOILED.test(mv.reason);
  if (mv.type === "take" || (mv.type === "count_adjust" && Number(mv.qty) < 0)) {
    // a withdrawal, a spoiled item, or stock found missing at a count: stock was used up
    p.A += 1;
    p.U += q;
    m.gA += 1;
    m.gU += q;
    p.events += 1;
    p.unitsOut += q;
    p.lastOutT = t;
    if (spoiled) {
      p.spoiled += 1;
      m.spoiledTotal += 1;
    }
  } else if (mv.type === "return") {
    // brought back unused: less was really used than the take said
    const back = Math.min(q, p.U);
    p.U -= back;
    m.gU = Math.max(0, m.gU - back);
    p.returns += 1;
  } else if (mv.type === "receive") {
    p.receipts += 1;
  }
  if (mv.balance_after != null) p.balance = Number(mv.balance_after);

  m.tLast = Math.max(m.tLast ?? t, t);
  m.lastId = Math.max(m.lastId, mv.id);
  m.learned += 1;
  if (opts.keepLog !== 0) {
    m.log.unshift({
      id: mv.id,
      part_id: mv.part_id,
      type: mv.type,
      qty: Number(mv.qty) || 0,
      spoiled,
      at: mv.created_at,
      weeklyBefore: before,
      weeklyAfter: weeklyRate(m, mv.part_id, t, nParts),
    });
    if (m.log.length > (opts.keepLog ?? 40)) m.log.length = opts.keepLog ?? 40;
  }
  return m;
}

/** Learn a batch of movements in time order. */
export function learnAll(m: ModelState, rows: ModelMovement[], opts: { nParts?: number; keepLog?: number } = {}) {
  const sorted = [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id);
  for (const r of sorted) learn(m, r, opts);
  m.trainedAt = new Date().toISOString();
  return m;
}

/** The posterior for one part at time t: events per day (alpha/beta) and units per event. */
export function posterior(m: ModelState, partId: number, t: number, nParts = 1500) {
  const B = exposure(m, t);
  // store-wide prior: how often an average part is used, and how many units go at once
  const gA = m.gA * decay((t - m.gT) / DAY);
  const gU = m.gU * decay((t - m.gT) / DAY);
  const r0 = B > 0 ? gA / (B * Math.max(1, nParts)) : 0;
  const size0 = gA > 0 ? gU / gA : 1;
  const a0 = Math.max(r0 * MODEL_CONFIG.priorDays, 1e-3);
  const b0 = MODEL_CONFIG.priorDays;
  const p = m.parts[partId];
  const d = p ? decay((t - p.t) / DAY) : 1;
  const A = p ? p.A * d : 0;
  const U = p ? p.U * d : 0;
  const alpha = a0 + A;
  const beta = b0 + B;
  const size = Math.max(1, (U + size0) / (A + 1));
  return { alpha, beta, size, eventsPerDay: alpha / beta, unitsPerDay: (alpha / beta) * size };
}

export function weeklyRate(m: ModelState, partId: number, t: number, nParts = 1500) {
  return posterior(m, partId, t, nParts).unitsPerDay * 7;
}

/** Negative binomial: number of usage events in `days`, given the Gamma(alpha, beta) rate. */
function nbPmfIter(alpha: number, beta: number, days: number) {
  const p = beta / (beta + days);
  let pk = Math.pow(p, alpha);
  let k = 0;
  return () => {
    const cur = pk;
    pk = (pk * (alpha + k) * (1 - p)) / (k + 1);
    k += 1;
    return cur;
  };
}

/** P(at least k events in `days`). */
export function probAtLeast(alpha: number, beta: number, days: number, k: number) {
  if (k <= 0) return 1;
  const next = nbPmfIter(alpha, beta, days);
  let cdf = 0;
  for (let i = 0; i < k && i < 100000; i++) cdf += next();
  return Math.min(1, Math.max(0, 1 - cdf));
}

/** Smallest n with P(events in `days` <= n) >= q. */
export function quantile(alpha: number, beta: number, days: number, q: number) {
  const next = nbPmfIter(alpha, beta, days);
  let cdf = 0;
  for (let n = 0; n < 100000; n++) {
    cdf += next();
    if (cdf >= q) return n;
  }
  return 100000;
}

export type RiskClass = "out" | "high" | "medium" | "low" | "unknown";

export interface Prediction {
  risk: RiskClass;
  /** Chance of running out before an order placed today would arrive. */
  pOut: number;
  /** Units used per week, as learned. */
  weekly: number;
  /** Expected weekly usage range (10th to 90th percentile). */
  weeklyLow: number;
  weeklyHigh: number;
  /** ISO date stock is expected to run out, or null if not within 3 years. */
  stockOutDate: string | null;
  daysLeft: number | null;
  reorderPoint: number;
  /** How much of the part's own history the model has: none, a little, some, a lot. */
  confidence: "none" | "low" | "medium" | "high";
  events: number;
}

export function predict(
  m: ModelState,
  part: { id: number; qty_on_hand: number; qty_unknown?: boolean; lead_time_days?: number | null },
  opts: { now?: number; nParts?: number } = {},
): Prediction {
  const now = opts.now ?? Date.now();
  const nParts = opts.nParts ?? 1500;
  const L = part.lead_time_days ?? MODEL_CONFIG.defaultLeadDays;
  const post = posterior(m, part.id, now, nParts);
  const st = m.parts[part.id];
  const events = st?.events ?? 0;
  const qty = part.qty_on_hand;
  const unknown = !!part.qty_unknown;

  // events needed to empty the shelf, at the learned units per event
  const k = Math.ceil(Math.max(0, qty) / post.size);
  const pOut = unknown ? NaN : qty <= 0 ? 1 : probAtLeast(post.alpha, post.beta, L, k);
  const risk: RiskClass = unknown
    ? "unknown"
    : qty <= 0
      ? "out"
      : pOut >= MODEL_CONFIG.highP
        ? "high"
        : pOut >= MODEL_CONFIG.mediumP
          ? "medium"
          : "low";

  const daysLeft = !unknown && post.unitsPerDay > 0 ? Math.max(0, qty) / post.unitsPerDay : null;
  const stockOutDate = daysLeft != null && daysLeft <= 3 * 365 ? new Date(now + daysLeft * DAY).toISOString().slice(0, 10) : null;
  const reorderPoint = Math.ceil(quantile(post.alpha, post.beta, L, MODEL_CONFIG.serviceLevel) * post.size);
  const confidence = events === 0 ? "none" : events < 3 ? "low" : events < 8 ? "medium" : "high";

  return {
    risk,
    pOut,
    weekly: post.unitsPerDay * 7,
    weeklyLow: quantile(post.alpha, post.beta, 7, 0.1) * post.size,
    weeklyHigh: quantile(post.alpha, post.beta, 7, 0.9) * post.size,
    stockOutDate,
    daysLeft: daysLeft != null && daysLeft <= 3 * 365 ? daysLeft : null,
    reorderPoint,
    confidence,
    events,
  };
}

/**
 * Days until an order must be placed: the day the part's chance of running out before a delivery would reach Medium.
 * 0 means now, null means not within 3 years.
 */
export function daysToOrder(
  m: ModelState,
  part: { id: number; qty_on_hand: number },
  leadDays: number,
  opts: { now?: number; nParts?: number } = {},
): number | null {
  const post = posterior(m, part.id, opts.now ?? Date.now(), opts.nParts ?? 1500);
  const k = Math.ceil(Math.max(0, part.qty_on_hand) / post.size);
  const due = (wait: number) => probAtLeast(post.alpha, post.beta, leadDays + wait, k) >= MODEL_CONFIG.mediumP;
  let hi = 3 * 365;
  if (!due(hi)) return null;
  let lo = 0;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (due(mid)) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

export const RISK_LABEL: Record<RiskClass, string> = {
  out: "Out of stock",
  high: "High",
  medium: "Medium",
  low: "Low",
  unknown: "Qty unknown",
};
export const RISK_ORDER: RiskClass[] = ["out", "high", "medium", "low", "unknown"];

// ---------------------------------------------------------------- evaluation

/** The rule the app used before the model (part_forecast view): average gap between withdrawals. */
function ruleDailyRate(outs: { t: number; q: number }[], now: number) {
  if (outs.length === 0) return 0;
  const total = outs.reduce((s, o) => s + o.q, 0);
  if (outs.length === 1) return total / Math.max((now - outs[0].t) / DAY, 30);
  const span = (outs[outs.length - 1].t - outs[0].t) / DAY;
  return ((total / outs.length) / Math.max(span / (outs.length - 1), 1)) * 0.95;
}

/** Classification scores for one yes/no question, from its confusion matrix. */
export interface Scores {
  cases: number;
  positives: number;
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  /** Area under the ROC curve: 0.5 is guessing, 1 is perfect ranking. */
  auc: number;
}

function scores(rows: { score: number; pred: boolean; y: boolean }[]): Scores {
  let tp = 0, fp = 0, tn = 0, fn = 0;
  for (const r of rows) {
    if (r.pred && r.y) tp++;
    else if (r.pred) fp++;
    else if (r.y) fn++;
    else tn++;
  }
  const precision = tp + fp ? tp / (tp + fp) : NaN;
  const recall = tp + fn ? tp / (tp + fn) : NaN;
  return {
    cases: rows.length,
    positives: tp + fn,
    tp, fp, tn, fn,
    accuracy: rows.length ? (tp + tn) / rows.length : NaN,
    precision,
    recall,
    f1: precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : NaN,
    auc: auc(rows.map((r) => ({ p: r.score, y: r.y }))),
  };
}

export interface EvalResult {
  checkpoints: number;
  forecasts: number;
  horizonDays: number;
  /** Error in units used over the next horizonDays, per part (mean absolute and root mean squared). */
  maeModel: number;
  maeRule: number;
  maeNaive: number;
  rmseModel: number;
  rmseRule: number;
  rmseNaive: number;
  /** "Will this part be used in the next horizonDays?" Random is a fair coin, for comparison. */
  usage: { model: Scores; rule: Scores; random: Scores };
  /** The yes/no cut-off the model had learned by the last check (null while no outcome was known yet). */
  usedCutoff: number | null;
  /** "Will this part run out within its lead time?" (model says yes at Medium or High), where the balance is known. */
  stockout: { model: Scores; rule: Scores } | null;
}

/**
 * Prequential ("test, then train") evaluation: walk through history one week at a time. At each checkpoint the
 * model has only learned movements before it, predicts the next horizonDays for every part it has seen, and
 * only then learns that week's movements. So every prediction is scored on movements it has not seen.
 *
 * "Will it be used?" is asked for every part in partIds (most real use is of parts with no history yet), and the
 * yes/no cut-off at each check is the one that gave the best F1 on checks whose 30 days had already ended, so it
 * is learned from the past only. Until any such outcome is known the model says no.
 */
export function evaluate(
  rows: ModelMovement[],
  opts: { horizonDays?: number; stepDays?: number; warmupDays?: number; nParts?: number; leadDays?: (partId: number) => number; partIds?: number[] } = {},
): EvalResult {
  const H = opts.horizonDays ?? 30;
  const step = (opts.stepDays ?? 7) * DAY;
  const nParts = opts.nParts ?? 1500;
  const lead = opts.leadDays ?? (() => MODEL_CONFIG.defaultLeadDays);
  const sorted = [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id);
  const useM: { score: number; pred: boolean; y: boolean; c: number }[] = [];
  const useR: { score: number; pred: boolean; y: boolean }[] = [];
  const soM: typeof useR = [];
  const soR: typeof useR = [];
  let n = 0, checkpoints = 0, aeM = 0, aeR = 0, aeN = 0, seM = 0, seR = 0, seN = 0;

  if (sorted.length) {
    const ts = sorted.map((r) => new Date(r.created_at).getTime());
    const start = ts[0] + (opts.warmupDays ?? 28) * DAY;
    const end = ts[ts.length - 1] - H * DAY;
    const m = emptyModel();
    const last = ts[ts.length - 1];
    // a stock-out is asked for over each part's own lead time, which can be longer than the usage window
    const longest = Math.max(H, ...[...new Set([...(opts.partIds ?? []), ...sorted.map((r) => r.part_id)])].map(lead));
    const outsBy = new Map<number, { t: number; q: number }[]>();
    let i = 0;
    for (let c = start; c <= end; c += step) {
      // train on everything before the checkpoint
      while (i < sorted.length && ts[i] < c) {
        const r = sorted[i];
        learn(m, r, { nParts, keepLog: 0 });
        if (r.type === "take") {
          const list = outsBy.get(r.part_id) ?? [];
          list.push({ t: ts[i], q: Math.abs(r.qty) });
          outsBy.set(r.part_id, list);
        }
        i++;
      }
      checkpoints++;
      // what really happened in (c, c+H]: units used. And the first time the balance hit zero, within the longest lead time
      const actual = new Map<number, number>();
      const hitZero = new Map<number, number>();
      for (let j = i; j < sorted.length && ts[j] <= c + longest * DAY; j++) {
        const r = sorted[j];
        if (r.type === "take" && ts[j] <= c + H * DAY) actual.set(r.part_id, (actual.get(r.part_id) ?? 0) + Math.abs(r.qty));
        if (r.balance_after != null && r.balance_after <= 0 && !hitZero.has(r.part_id)) hitZero.set(r.part_id, ts[j]);
      }
      const ids = new Set<number>([...(opts.partIds ?? []), ...Object.keys(m.parts).map(Number)]);
      for (const pid of ids) {
        const st = m.parts[pid];
        const post = posterior(m, pid, c, nParts);
        const predUnits = post.unitsPerDay * H;
        const rate = ruleDailyRate(outsBy.get(pid) ?? [], c);
        const ruleUnits = rate * H;
        const act = actual.get(pid) ?? 0;
        n++;
        aeM += Math.abs(predUnits - act);
        aeR += Math.abs(ruleUnits - act);
        aeN += act; // naive: predicts no usage
        seM += (predUnits - act) ** 2;
        seR += (ruleUnits - act) ** 2;
        seN += act ** 2;
        const pUsed = probAtLeast(post.alpha, post.beta, H, 1);
        useM.push({ score: pUsed, pred: false, y: act > 0, c });
        useR.push({ score: ruleUnits, pred: ruleUnits >= 0.5, y: act > 0 });

        // stock-out within lead time, only where the shelf balance is known and above zero
        // and the lead time has fully passed, because until then nobody knows the answer
        const L = lead(pid);
        if (st && st.balance != null && st.balance > 0 && c + L * DAY <= last) {
          const z = hitZero.get(pid);
          const truth = z != null && z <= c + L * DAY;
          const p = probAtLeast(post.alpha, post.beta, L, Math.ceil(st.balance / post.size));
          soM.push({ score: p, pred: p >= MODEL_CONFIG.mediumP, y: truth });
          const cover = rate > 0 ? st.balance / rate : Infinity;
          soR.push({ score: L / cover, pred: cover <= L, y: truth });
        }
      }
    }
  }
  // the yes/no cut-off at each check: best F1 on checks whose outcome was already known, so it never sees the future
  // Kept fast for long histories: every score gets a rank once, then each check only adds the newly known
  // outcomes to per-rank counts and makes one pass over the ranks (no re-sorting of earlier weeks).
  let cutoff: number | null = null;
  const values = [...new Set(useM.map((r) => r.score))].sort((a, b) => b - a); // highest first
  const rankOf = new Map(values.map((v, i) => [v, i]));
  const yesAt = new Float64Array(values.length);
  const noAt = new Float64Array(values.length);
  let known = 0, knownYes = 0, from = 0;
  // useM was filled check by check, so each check's cases are one run and the checks are in time order
  while (from < useM.length) {
    const c = useM[from].c;
    let to = from;
    while (to < useM.length && useM[to].c === c) to++;
    while (known < from && useM[known].c + H * DAY <= c) {
      const r = useM[known++];
      if (r.y) {
        yesAt[rankOf.get(r.score)!] += 1;
        knownYes++;
      } else noAt[rankOf.get(r.score)!] += 1;
    }
    cutoff = bestCutoffFromCounts(values, yesAt, noAt, knownYes);
    for (let j = from; j < to; j++) useM[j].pred = cutoff != null && useM[j].score >= cutoff;
    from = to;
  }
  const d = Math.max(1, n);
  return {
    checkpoints,
    forecasts: n,
    horizonDays: H,
    maeModel: aeM / d,
    maeRule: aeR / d,
    maeNaive: aeN / d,
    rmseModel: Math.sqrt(seM / d),
    rmseRule: Math.sqrt(seR / d),
    rmseNaive: Math.sqrt(seN / d),
    usage: { model: scores(useM), rule: scores(useR), random: coin(useM.length, useM.filter((r) => r.y).length) },
    usedCutoff: cutoff,
    stockout: soM.length ? { model: scores(soM), rule: scores(soR) } : null,
  };
}

/**
 * The score cut-off with the best F1 on cases whose outcome is known, or null if none of them was a yes.
 * values: distinct scores, highest first; yesAt/noAt: known yes and no cases at each of those scores.
 */
function bestCutoffFromCounts(values: number[], yesAt: Float64Array, noAt: Float64Array, pos: number) {
  if (!pos) return null;
  let tp = 0, fp = 0, best = -1, cut: number | null = null;
  for (let i = 0; i < values.length; i++) {
    if (!yesAt[i] && !noAt[i]) continue;
    tp += yesAt[i];
    fp += noAt[i];
    const f1 = (2 * tp) / (tp + fp + pos);
    if (f1 > best) {
      best = f1;
      cut = values[i];
    }
  }
  return cut;
}

/** Expected scores of a fair coin: says yes to half of the cases at random. */
function coin(cases: number, positives: number): Scores {
  const tp = positives / 2, fn = positives / 2, fp = (cases - positives) / 2, tn = fp;
  const precision = cases ? positives / cases : NaN;
  return { cases, positives, tp, fp, tn, fn, accuracy: 0.5, precision, recall: 0.5, f1: precision ? (2 * precision * 0.5) / (precision + 0.5) : NaN, auc: 0.5 };
}

/** Area under the ROC curve, by ranking (ties count half). */
function auc(rows: { p: number; y: boolean }[]) {
  const pos = rows.filter((r) => r.y).length;
  const neg = rows.length - pos;
  if (!pos || !neg) return NaN;
  const sorted = [...rows].sort((a, b) => a.p - b.p);
  let rankSum = 0;
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j < sorted.length && sorted[j].p === sorted[i].p) j++;
    const avg = (i + j + 1) / 2; // ranks are 1-based
    for (let k = i; k < j; k++) if (sorted[k].y) rankSum += avg;
    i = j;
  }
  return (rankSum - (pos * (pos + 1)) / 2) / (pos * neg);
}
