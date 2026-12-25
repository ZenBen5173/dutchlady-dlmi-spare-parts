// The written procedures (SOPs): what each holds, which training topic belongs to it, and the first drafts.

export interface Procedure {
  id: number;
  doc_no: string;
  title: string;
  version: string;
  status: string;
  approved_on: string | null;
  approved_by: string | null;
  purpose: string | null;
  steps: string[];
  updated_at: string | null;
  /** added by migration 0021; empty until someone writes or approves them */
  scope?: string | null;
  /** one per line, "Who: what they do" */
  roles?: string | null;
  records?: string | null;
}

/** The procedures each training topic teaches. */
const OF_TOPIC: Record<string, string[]> = {
  "right-part": ["DLMI-SP-01", "DLMI-SP-05"],
  delivery: ["DLMI-SP-02"],
  count: ["DLMI-SP-04"],
  late: ["DLMI-SP-03"],
};
export const sopsOf = (topic: string) => OF_TOPIC[topic] ?? [];
export const topicFor = (docNo: string) => Object.keys(OF_TOPIC).find((t) => OF_TOPIC[t].includes(docNo));
export const slugOf = (docNo: string) => docNo.toLowerCase();

type Extra = { scope: string; roles: string; records: string };
/** Our own first wording of the sections the database does not hold yet. It is a draft for DLMI to check, not their text. */
const DRAFTS: Record<string, Extra> = {
  "DLMI-SP-01": {
    scope: "Every spare part that leaves the store, on every shift.",
    roles: "Technician: Takes the part and records it\nStorekeeper: Keeps the bins labelled and counts parts with an unknown quantity",
    records: "The stock movement in the app: part, quantity, machine, station, reason, person and time.",
  },
  "DLMI-SP-02": {
    scope: "Every delivery of spare parts, from the moment it arrives until it is in its bin.",
    roles: "Storekeeper: Checks, counts, records and puts away\nBuyer: Settles missing, wrong or damaged goods with the supplier",
    records: "The restock task marked Received with the quantity, and the signed delivery order.",
  },
  "DLMI-SP-03": {
    scope: "All spare parts bought for the store.",
    roles: "Storekeeper: Reviews the reorder list every week\nBuyer: Orders from the supplier and records the PO number",
    records: "The restock task with its status and PO number, and the purchase order.",
  },
  "DLMI-SP-04": {
    scope: "All bins in the store, a group of them each month.",
    roles: "Storekeeper: Counts the bins and explains the differences\nAdmin: Reviews large differences",
    records: "The posted stock count: who counted, when, and each difference.",
  },
  "DLMI-SP-05": {
    scope: "Any breakdown where a part is needed before it can be recorded in full.",
    roles: "Technician: Takes the part and finishes the log before the end of the shift\nStorekeeper: Raises a restock task when the part is out of stock",
    records: "The Quick grab log, completed with machine, station and reason.",
  },
};
/**
 * Fills the empty sections of a draft with our first wording. Never of an approved one: whoever approved it did not
 * see those words.
 */
export function complete(p: Procedure): Procedure {
  const d = p.status === "approved" ? undefined : DRAFTS[p.doc_no];
  return { ...p, scope: p.scope ?? d?.scope ?? null, roles: p.roles ?? d?.roles ?? null, records: p.records ?? d?.records ?? null };
}
/** "Who: what" lines as pairs. */
export const rolesOf = (p: Procedure) =>
  (p.roles ?? "").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const at = l.indexOf(":");
    return at < 0 ? { who: l, does: "" } : { who: l.slice(0, at).trim(), does: l.slice(at + 1).trim() };
  });

const draft = (id: number, doc_no: string, title: string, purpose: string, steps: string[]): Procedure => ({ id, doc_no, title, purpose, steps, version: "1.0", status: "draft", approved_on: null, approved_by: null, updated_at: null });
/** The first drafts, the same words as in the database. Shown where nobody is signed in. */
export const SAMPLES: Procedure[] = [
  draft(1, "DLMI-SP-01", "Taking a spare part from the store", "Make sure every part that leaves the store is recorded at the moment it is taken.", ["Search the part by code, maker number or words, or scan the bin label.", "Check the photo and bin match the part in your hand.", "Tap Take, enter the quantity, machine, station and reason.", "If you are in a hurry during a breakdown, use Quick grab and finish the log before the end of your shift.", "If the app says the quantity is unknown, ask the storekeeper to count it first."]),
  draft(2, "DLMI-SP-02", "Receiving parts into the store", "Keep stock levels correct when an order arrives.", ["Check the delivery against the purchase order number on the restock task.", "Count the parts and check for damage.", "Open the restock task and tap Received, entering the quantity.", "Put the parts in the bin shown in the app. Update the bin if it has moved."]),
  draft(3, "DLMI-SP-03", "Reordering parts", "Order parts before they run out, using the reorder suggestions.", ["Every Monday open Planning > Reorder.", "Review parts marked Order now and the suggested quantity.", "Group parts by supplier in Combined orders to save shipping.", "Raise the PO with the supplier, then mark the task Ordered and enter the PO number.", "When the delivery arrives, mark the task Received."]),
  draft(4, "DLMI-SP-04", "Monthly stock count", "Find and fix differences between the app and the shelf.", ["Open Stock count and choose the bins to count.", "Count each part and enter the number you see.", "Review the differences, then post the count.", "Parts with an unknown quantity become known after their first count."]),
  draft(5, "DLMI-SP-05", "Urgent breakdown", "Get the line running while keeping the record complete.", ["Take the part and use Quick grab in the app.", "If the part is out of stock, check Equivalent parts on the part page.", "Tell the storekeeper so a restock task is raised.", "Complete the pending log before the end of the shift. The app reminds you at 6 pm."]),
];
