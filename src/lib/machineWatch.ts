import { emptyModel, learn, posterior, probAtLeast } from "./stockModel";

/**
 * Notices a machine that uses a part far more often than it normally does. It is the stock-out model again, learned per
 * machine and part instead of per part: everything older than the window teaches it what is normal, and the window is
 * then compared with that. Two things are "not normal":
 *   often: so many were used in the last 30 days that the learned rate would almost never give that number,
 *   early: a part that is replaced at a steady pace had to be replaced again long before its time.
 */

export const WATCH = {
  windowDays: 30,
  /** Normal can't be learned from less than this much history … */
  minHistoryDays: 90,
  /** … or from fewer earlier uses than this. */
  minUses: 2,
  /** One or two parts are never a pattern. */
  minUsed: 3,
  /** At least this many times the normal number … */
  times: 2,
  /** … and this unlikely at the normal rate. */
  chance: 0.03,
  /** A part that lasted under this share of its usual life failed early. */
  earlyShare: 0.4,
  minGaps: 4,
  minUsualDays: 21,
};

export interface WatchMove {
  id: number;
  part_id: number;
  machine_id: number | null;
  type: string;
  qty: number;
  reason?: string | null;
  created_at: string;
}
export interface MachineCheck {
  machine_id: number;
  part_id: number;
  checked_at: string;
}
export interface MachineWarning {
  machine_id: number;
  part_id: number;
  kind: "often" | "early";
  /** Units used in the window. */
  used: number;
  /** Units it normally uses in the same time. */
  normal: number;
  /** early: days the last one lasted, and how long they usually last. */
  lasted: number | null;
  usual: number | null;
  /** Every use of the last year, oldest first, for the small chart. */
  uses: { at: string; qty: number }[];
  last: string;
}

const DAY = 86_400_000;
/** Changed on schedule, so changing it soon says nothing about the machine. */
const ON_PLAN = /planned|inspection|service/i;
const median = (list: number[]) => {
  const s = [...list].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/** Machines that need a look, worst first. A warning someone has checked stays away until that part is used there again. */
export function machineWarnings(moves: WatchMove[], checks: MachineCheck[] = [], now = Date.now()): MachineWarning[] {
  const since = now - WATCH.windowDays * DAY;
  const rows = moves
    .filter((m) => m.machine_id != null && (m.type === "take" || m.type === "return"))
    .map((m) => ({ m, t: Date.parse(m.created_at) }))
    .sort((a, b) => a.t - b.t || a.m.id - b.m.id);
  if (!rows.length || since - rows[0].t < WATCH.minHistoryDays * DAY) return [];

  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    const key = `${r.m.machine_id}|${r.m.part_id}`;
    const g = groups.get(key);
    if (g) g.push(r);
    else groups.set(key, [r]);
  }
  // each machine and part together is one "part" to the model
  const index = new Map([...groups.keys()].map((k, i) => [k, i]));
  const model = emptyModel();
  for (const { m, t } of rows)
    if (t < since) learn(model, { ...m, part_id: index.get(`${m.machine_id}|${m.part_id}`)!, balance_after: null }, { nParts: index.size, keepLog: 0 });
  const checked = new Map(checks.map((c) => [`${c.machine_id}|${c.part_id}`, Date.parse(c.checked_at)]));

  const out: { w: MachineWarning; rank: number }[] = [];
  for (const [key, list] of groups) {
    const takes = list.filter((r) => r.m.type === "take");
    const lastTake = takes.at(-1);
    if (!lastTake || lastTake.t < since || lastTake.t <= (checked.get(key) ?? 0)) continue;
    const i = index.get(key)!;
    const p = posterior(model, i, since, index.size);
    // what came back unused was not used
    const used = Math.max(0, -list.filter((r) => r.t >= since).reduce((s, r) => s + r.m.qty, 0));
    const normal = p.unitsPerDay * WATCH.windowDays;
    const chance = probAtLeast(p.alpha, p.beta, WATCH.windowDays, Math.ceil(used / p.size));
    const often = (model.parts[i]?.events ?? 0) >= WATCH.minUses && used >= WATCH.minUsed && used >= WATCH.times * normal && chance < WATCH.chance;

    // several taken on one day is one replacement
    const days = [...new Set(takes.map((r) => Math.floor(r.t / DAY)))];
    const gaps = days.slice(1).map((d, n) => d - days[n]);
    const lasted = gaps.pop() ?? null;
    const usual = gaps.length >= WATCH.minGaps ? Math.round(median(gaps)) : null;
    const early =
      used > 0 && lasted !== null && usual !== null && usual >= WATCH.minUsualDays && lasted < WATCH.earlyShare * usual && lasted < Math.min(...gaps) && !ON_PLAN.test(lastTake.m.reason ?? "");
    if (!often && !early) continue;
    out.push({
      w: {
        machine_id: lastTake.m.machine_id!, part_id: lastTake.m.part_id, kind: often ? "often" : "early", used, normal,
        lasted: early ? lasted : null, usual: early ? usual : null, last: lastTake.m.created_at,
        uses: takes.filter((r) => r.t > now - 365 * DAY).map((r) => ({ at: r.m.created_at, qty: -r.m.qty })),
      },
      rank: often ? used / Math.max(normal, 0.1) : usual! / Math.max(lasted!, 1),
    });
  }
  return out.sort((a, b) => b.rank - a.rank).map((x) => x.w);
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "normally 2", or for something rare "normally 1 every 4 months". */
export function normalText(normal: number) {
  if (normal >= 0.75) return `normally ${Math.round(normal)}`;
  return `normally 1 every ${Math.min(12, Math.max(2, Math.round(1 / normal)))} months`;
}

export function warningText(w: Pick<MachineWarning, "kind" | "used" | "normal" | "lasted" | "usual">) {
  if (w.kind === "often") return `${w.used} used in ${WATCH.windowDays} days, ${normalText(w.normal)}`;
  return `Replaced after ${w.lasted ? count(w.lasted, "day") : "less than a day"}, normally ${count(w.usual!, "day")}`;
}
