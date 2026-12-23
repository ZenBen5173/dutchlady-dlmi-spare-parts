// Turns a short message like "took 2 bearing 6204 for A3S breakdown" into a stock movement draft.
// Rule-based on purpose: it works offline, is predictable and easy to test.

export const REASONS = [
  "Breakdown repair",
  "Planned maintenance",
  "Wear replacement",
  "Failed early",
  "Changeover",
  "Inspection",
  "Other",
] as const;

export interface Named {
  id: number;
  name: string;
  machine_id?: number | null;
}

export interface ChatDraft {
  type: "take" | "return";
  qty: number;
  query: string;
  machineId: number | null;
  stationId: number | null;
  reason: string | null;
}

const RETURN_WORDS = /\b(return(?:ed|ing)?|put\s+back|bring\s+back|brought\s+back|pulang(?:kan)?|balik(?:kan)?|unused)\b/i;
const VERBS =
  /\b(took|take|taking|taken|used|use|using|need|needed|grab(?:bed)?|got|get|ambil|guna|return(?:ed|ing)?|put\s+back|bring\s+back|brought\s+back|pulang(?:kan)?|balik(?:kan)?|unused|i|we|have|has|just|please|pls|log)\b/gi;
const QTY_UNIT = /\b(\d{1,3})\s*(?:x|pcs?|pieces?|units?|nos?|ea|biji|unit)\b/i;
const X_QTY = /(?:^|\s)x\s*(\d{1,3})\b/i;
const QTY_AFTER_VERB = /\b(?:took|take|used|grab(?:bed)?|got|ambil|guna|return(?:ed)?|need(?:ed)?)\s+(\d{1,3})(?=\s|$)/i;
const WORD_NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5 };

const REASON_RULES: [RegExp, (typeof REASONS)[number]][] = [
  [/\b(fail(?:ed)?\s+early|premature|new\s+one\s+broke|warranty)\b/i, "Failed early"],
  [/\b(break\s*down|breakdown|broke|broken|rosak|stopped|trip(?:ped)?|urgent|emergency)\b/i, "Breakdown repair"],
  [/\b(pm|preventive|planned|service|servicing|maintenance)\b/i, "Planned maintenance"],
  [/\b(worn|wear|leak(?:ing)?|old|aus|bocor)\b/i, "Wear replacement"],
  [/\b(change\s*over|changeover|format\s+change)\b/i, "Changeover"],
  [/\b(inspect(?:ion)?|check(?:ing)?)\b/i, "Inspection"],
];

const compact = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function findNamed(text: string, list: Named[]): Named | null {
  const t = ` ${text.toLowerCase()} `;
  const tc = compact(text);
  // longest names first so "A3S Filler" beats "A3S"
  const sorted = [...list].sort((a, b) => b.name.length - a.name.length);
  for (const n of sorted) {
    const name = n.name.toLowerCase().trim();
    if (name.length < 2) continue;
    const re = new RegExp(`(^|[^a-z0-9])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`, "i");
    if (re.test(t)) return n;
  }
  // first word of a machine name, compacted ("a3s" for "A3S Filler"), at least 3 chars
  for (const n of sorted) {
    const first = compact(n.name.split(/\s+/)[0]);
    if (first.length >= 3 && /\d/.test(first) && new RegExp(`(^|[^a-z0-9])${first}([^a-z0-9]|$)`, "i").test(t)) return n;
    if (first.length >= 4 && tc.includes(compact(n.name))) return n;
  }
  return null;
}

export function removeName(text: string, name: string) {
  const words = name.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  let out = text.replace(new RegExp(`\\b(?:for|on|at|di|untuk|machine|mesin)?\\s*${words.join("\\s+")}\\b`, "i"), " ");
  if (out === text) out = text.replace(new RegExp(`\\b${words[0]}\\b`, "i"), " ");
  return out;
}

export function parseChat(input: string, machines: Named[] = [], stations: Named[] = []): ChatDraft {
  let text = ` ${input.trim()} `;
  const type: ChatDraft["type"] = RETURN_WORDS.test(text) ? "return" : "take";

  // quantity
  let qty = 1;
  const m = text.match(QTY_UNIT) ?? text.match(X_QTY) ?? text.match(QTY_AFTER_VERB);
  if (m) {
    qty = Number(m[1]);
    text = text.replace(m[0], (s) => s.replace(m[1], " ").replace(/\b(x|pcs?|pieces?|units?|nos?|ea|biji|unit)\b/i, " "));
  } else {
    const w = text.match(/\b(one|two|three|four|five|six|satu|dua|tiga|empat|lima)\b/i);
    if (w) {
      qty = WORD_NUM[w[1].toLowerCase()];
      text = text.replace(w[0], " ");
    }
  }
  qty = Math.max(1, Math.min(qty, 999));

  // reason: look at the clause after "because / for / due to" first, then anywhere
  let reason: string | null = null;
  for (const [re, r] of REASON_RULES) {
    if (re.test(text)) {
      reason = r;
      break;
    }
  }
  text = text.replace(/\b(because|due\s+to|kerana|sebab)\b.*$/i, " ");
  for (const [re] of REASON_RULES) text = text.replace(new RegExp(re.source, "gi"), " ");

  // machine and station
  const machine = findNamed(text, machines);
  if (machine) text = removeName(text, machine.name);
  const stationPool = machine ? stations.filter((s) => s.machine_id == null || s.machine_id === machine.id) : stations;
  const station = findNamed(text, stationPool);
  if (station) text = removeName(text, station.name).replace(/\bstation\b/i, " ");

  const query = text
    .replace(VERBS, " ")
    .replace(/\b(for|from|on|the|a|an|of|to|at|in|and|untuk|dari|di|yang|station|machine|mesin)\b/gi, " ")
    .replace(/[,.;:!?]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return {
    type,
    qty,
    query,
    machineId: machine?.id ?? null,
    stationId: station?.id ?? null,
    reason: type === "return" ? null : reason,
  };
}

const NEW_ITEM =
  /^(?:(?:took|take|used|use|grab(?:bed)?|got|ambil|guna|return(?:ed)?|put\s+back|also)\s+)?(?:\d{1,3}(?=\s|x|$)|one|two|three|four|five|six|satu|dua|tiga|empat|lima|a|an)\b/i;
const TAKE_WORDS = /\b(took|take|taking|used|use|grab(?:bed)?|got|ambil|guna)\b/i;

/**
 * Splits one message that names several parts ("took 2 seals and 1 bearing for A3S, returned 1 sensor") into one
 * draft per part. A piece only starts a new part when it begins with a quantity, so names like "nut and bolt" stay
 * together. Machine, station and reason said once apply to every part that does not name its own, and "returned"
 * carries on to the next parts until "took" appears again.
 */
export function parseChatMulti(input: string, machines: Named[] = [], stations: Named[] = []): ChatDraft[] {
  // a bare small number in front of a word is a quantity here ("1 o-ring", "2 seals"), as people say it out loud
  // (up to 20, so a size like "85 o-ring" is left alone)
  const leadQty = (s: string) =>
    s.replace(/^(\s*(?:(?:took|take|used|ambil|returned|also)\s+)?)(\d{1,2})\s+(?!(?:x|pcs?|pieces?|units?|nos?|ea|biji|unit)\b)(?=[a-z])/i, (all, pre, n) =>
      Number(n) <= 20 ? `${pre}${n} pcs ` : all,
    );
  const whole = parseChat(leadQty(input), machines, stations);
  const pieces = input.split(/\s*(?:,|;|&|\band\b|\bplus\b|\bdan\b|\bthen\b)\s*/i).filter((p) => p.trim());
  // join pieces that do not start a new part back onto the one before
  const groups: string[] = [];
  for (const p of pieces) {
    if (!groups.length || !NEW_ITEM.test(p.trim())) {
      if (groups.length) groups[groups.length - 1] += ` ${p}`;
      else groups.push(p);
    } else groups.push(p);
  }
  // a piece that holds no part words ("3 pcs", "for A3S breakdown") belongs to the one before
  const parts: string[] = [];
  for (const g of groups) {
    if (parts.length && !parseChat(leadQty(g), machines, stations).query) parts[parts.length - 1] += ` ${g}`;
    else parts.push(leadQty(g));
  }
  if (parts.length < 2) return [whole];

  let type: ChatDraft["type"] = TAKE_WORDS.test(parts[0]) || !RETURN_WORDS.test(parts[0]) ? "take" : "return";
  return parts
    .map((p) => {
      const d = parseChat(p, machines, stations);
      type = RETURN_WORDS.test(p) ? "return" : TAKE_WORDS.test(p) ? "take" : type;
      const machineId = d.machineId ?? whole.machineId;
      return {
        ...d,
        type,
        machineId,
        stationId: d.stationId ?? (machineId === whole.machineId ? whole.stationId : null),
        reason: type === "return" ? null : (d.reason ?? whole.reason),
      };
    })
    .filter((d) => d.query);
}

export type FollowUp = { kind: "confirm" } | { kind: "cancel" } | { kind: "qty"; qty: number } | { kind: "type"; type: ChatDraft["type"] };

/**
 * Short replies to a part the bot just suggested: "yes", "cancel", "make it 3", "no, it was a return".
 * Returns null for anything else, which is then read as a new log.
 */
export function parseFollowUp(input: string): FollowUp | null {
  const t = input.trim().toLowerCase().replace(/[.!?]+$/, "");
  if (t.split(/\s+/).length > 6) return null;
  if (/^(yes|yeah|yep|ya|ok|okay|confirm|correct|right|betul|sure|save|save it|log it|done|go|go ahead)(\s+(please|pls|thanks|both|all|that|it))*$/.test(t))
    return { kind: "confirm" };
  if (/^(no[, ]+)?(cancel|cancel it|never\s*mind|forget it|scrap that|batal|delete that|wrong)$/.test(t)) return { kind: "cancel" };
  if (/^(no[, ]+)?(it was |it's |its )?(a )?return(ed)?$/.test(t)) return { kind: "type", type: "return" };
  if (/^(no[, ]+)?(it was |it's |its )?(a )?(take|took)$/.test(t)) return { kind: "type", type: "take" };
  const m = t.match(/^(?:no[, ]+)?(?:make it|change (?:it )?to|actually|it was|it's|should be|only|i mean)?\s*(\d{1,3}|one|two|three|four|five|six|satu|dua|tiga|empat|lima)\s*(?:pcs?|pieces?|units?|x|biji)?$/);
  if (m) return { kind: "qty", qty: Math.max(1, Number(m[1]) || WORD_NUM[m[1]]) };
  return null;
}
