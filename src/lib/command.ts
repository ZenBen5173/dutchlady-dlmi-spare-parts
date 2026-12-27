// Works out what a line typed on the home page asks for. Rule-based, like the Quick log parser: it only picks what to
// do next, and anything that changes stock or starts an order still needs the person to confirm it.
import { findNamed, parseChatMulti, removeName, type ChatDraft, type Named } from "./chatParser";

export type Command =
  /** record a take or return: handed to Quick log, which asks for anything missing and confirms */
  | { kind: "log"; text: string }
  /** start a restock order with these parts */
  | { kind: "order"; lines: { query: string; qty: number | null }[] }
  | { kind: "go"; href: string; label: string }
  /** the Parts page with filters on */
  | { kind: "list"; href: string; label: string }
  /** look parts up and answer under the bar */
  | { kind: "find"; query: string };

const PAGES: { href: string; label: string; names: RegExp }[] = [
  { href: "/reports#run-out", label: "Likely to run out next", names: /^(?:(?:what|which)(?: parts?)? )?(?:will |is |are )?(?:likely to |going to )?run(?:s|ning)? out (?:next|soon|first)$/ },
  { href: "/take", label: "Take stock", names: /^(?:take|get) (?:out )?(?:stock|(?:a |some )?parts?)$/ },
  { href: "/store", label: "Store room", names: /^(?:3d )?store ?room$/ },
  { href: "/labels", label: "Print labels", names: /^(?:print )?(?:qr |shelf |box )?labels?$/ },
  { href: "/planning?tab=downtime", label: "Cost of downtime", names: /^(?:(?:cost of )?downtime(?: costs?)?|(?:what|which parts?) (?:could|can|will) stop (?:a|the) machines?)$/ },
  { href: "/reports?tab=machines", label: "Machine check", names: /^(?:machine (?:checks?|warnings?)|machines? to check|(?:what|which) (?:machine )?is not normal)$/ },
  { href: "/planning", label: "Planning", names: /^(?:planning|reorder(?: list)?|what (?:should|do) (?:i|we) (?:order|reorder|buy)|what to (?:order|reorder|buy))$/ },
  { href: "/purchasing/orders?show=late", label: "Late deliveries", names: /^(?:late|overdue) (?:orders?|deliver(?:y|ies))$/ },
  { href: "/purchasing/orders", label: "Restock orders", names: /^(?:restock(?: orders?)?|(?:purchase |open )?orders?|purchasing|deliver(?:y|ies)|quotations?)$/ },
  { href: "/history?tab=mine", label: "My unfinished logs", names: /^my (?:unfinished |pending |open )?logs?$/ },
  { href: "/history", label: "History", names: /^(?:history|stock history|log ?book|movements?|who (?:took|used|returned)\b.*|what (?:did (?:we|i|they) (?:use|take)|was (?:used|taken))(?: (?:today|yesterday|this week|last week|this month|last month))?)$/ },
  { href: "/reports?tab=abc", label: "ABC analysis", names: /^(?:abc(?: analysis)?|most expensive parts?)$/ },
  { href: "/reports?tab=savings", label: "Savings", names: /^(?:savings?(?: view| report)?|cheaper (?:parts?|options?|equivalents?))$/ },
  { href: "/reports", label: "Reports", names: /^(?:reports?|dashboard|most used(?: parts?)?|stock health(?: by machine)?|service readiness)$/ },
  { href: "/count", label: "Stock count", names: /^(?:(?:start |new |do |take )?(?:a )?(?:new )?(?:stock ?count|stock ?take|count(?: stock)?))$/ },
  { href: "/parts", label: "Parts", names: /^(?:all )?(?:parts?(?: list)?|catalogue|catalog|stock)$/ },
  { href: "/admin/suppliers?tab=scorecard", label: "Supplier scorecard", names: /^(?:supplier (?:scorecards?|scores?|ratings?|performance)|scorecards?|best suppliers?|(?:who|which) is (?:the|our) best supplier)$/ },
  { href: "/admin/suppliers", label: "Suppliers", names: /^suppliers?(?: list)?$/ },
  { href: "/training", label: "Training", names: /^(?:training|lessons?|quiz(?:zes)?|simulation|practice|practise)$/ },
  { href: "/training#procedures", label: "Procedures", names: /^(?:procedures?|help|guides?|manuals?)$/ },
  { href: "/model", label: "Prediction model", names: /^(?:(?:prediction |ai )?model|predictions?)$/ },
  { href: "/admin/users", label: "Users", names: /^(?:users?|accounts?)$/ },
  { href: "/admin/settings", label: "Settings", names: /^settings?$/ },
];

const OPENERS = /^(?:(?:please|pls|can you|could you|i want to|i need to|let me)\s+)*(?:(?:open|go to|take me to|bring me to|show(?: me)?|list|view|see|find|search(?: for)?|look(?: up| for)?|give me|check)\s+)?(?:(?:the|all|my(?! (?:unfinished|pending|open)? ?logs?))\s+)*/;
const LOG_START = /^(?:(?:i|we|just|have|already|please|pls)\s+)*(?:took|take|taking|taken|used|use|grab(?:bed)?|got|return(?:ed|ing)?|put\s+back|bring\s+back|brought\s+back|log|ambil|guna|pulang(?:kan)?|balik(?:kan)?)\s+\S/;
const LOG_ANYWHERE = /\b(?:took|returned|ambil|pulangkan)\b/;
const QUESTION = /^(?:what|who|which|when|where|why|how|is|are|do|does|did|show|list|find|search|open)\b/;
const ORDER_START = /^(?:(?:please|pls|can you|could you|i|we|want to|need to)\s+)*(?:re-?order|order|buy|purchase|restock|request\s+(?:a\s+)?(?:quotation|quote)\s+for|get\s+(?:a\s+)?(?:quotation|quote)\s+for)\s+(?:more\s+)?(?=\S)/;
const OUT = /\b(?:(?:are |is |went |gone )?(?:out of stock|no stock|zero stock|finished|habis)|(?:have |has )?(?:none left|ran out|run out))\b/;
const LAST_ONE = /\b(?:(?:are |is )?(?:low (?:on |in )?stock|stock low|running low(?: on)?|low on|almost out(?: of)?|nearly out(?: of)?|(?:down to )?(?:the |their |its )?last one|(?:1|one) left))\b/;
const FILLER = /\b(?:what|which|how many|how much|berapa|where|where's|is|are|there|do|does|we|i|have|has|got|any|left|in stock|stock|of|the|a|an|for|on|at|in|parts?|items?|spares?|machine|station|show|list|me|all|please|pls|still|now|many|kept|bin)\b/g;

const tidy = (s: string) => s.replace(/[?!.,;:]+(?=\s|$)/g, " ").replace(/\s+/g, " ").trim();

/** The Parts page address for a set of filters. usePartSearch reads these. */
export function partsHref(f: { status?: "out" | "risk"; machineId?: number | null; q?: string }) {
  const p = new URLSearchParams();
  if (f.status) p.set("status", f.status);
  if (f.machineId) p.set("machine", String(f.machineId));
  if (f.q) p.set("q", f.q);
  const s = p.toString();
  return s ? `/parts?${s}` : "/parts";
}

export function parseCommand(input: string, machines: Named[] = [], stations: Named[] = []): Command | null {
  const text = tidy(input.toLowerCase());
  if (!text) return null;

  const target = text.replace(OPENERS, "").replace(/\s+page$/, "").trim();
  for (const t of [text, target]) {
    const page = PAGES.find((p) => p.names.test(t));
    if (page) return { kind: "go", href: page.href, label: page.label };
  }

  if (LOG_START.test(text) || (LOG_ANYWHERE.test(text) && !QUESTION.test(text))) return { kind: "log", text: input.trim() };

  if (ORDER_START.test(text)) {
    // the Quick log parser already splits "2 seals and 1 bearing" and reads the quantities
    const said = text.replace(ORDER_START, "take ");
    const lines = parseChatMulti(said, machines, stations)
      .filter((d: ChatDraft) => d.query)
      .map((d) => ({ query: d.query, qty: d.qty > 1 || /\b(?:1|one|satu|an?)\b/.test(said) ? d.qty : null }));
    if (lines.length) return { kind: "order", lines };
  }

  const status = OUT.test(text) ? "out" : LAST_ONE.test(text) ? "risk" : undefined;
  const machine = findNamed(text, machines);
  const rest = (machine ? removeName(text, machine.name.toLowerCase()) : text)
    .replace(OPENERS, "")
    .replace(OUT, " ")
    .replace(LAST_ONE, " ")
    .replace(FILLER, " ")
    .replace(/\s+/g, " ")
    .trim();
  const asksOnePart = /^(?:is|are|do|does|did)\b/.test(text) && !!rest;
  if ((status || (machine && !rest)) && !asksOnePart) {
    const label = [status === "out" ? "Out of stock" : status === "risk" ? "Low stock" : "Parts", machine && `for ${machine.name}`, rest && `matching “${rest}”`]
      .filter(Boolean)
      .join(" ");
    return { kind: "list", href: partsHref({ status, machineId: machine?.id, q: rest }), label };
  }
  return { kind: "find", query: rest || target || text };
}
