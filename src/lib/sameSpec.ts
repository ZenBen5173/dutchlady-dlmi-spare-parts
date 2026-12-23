import type { Part } from "./types";

type Spec = Pick<Part, "id" | "description" | "category" | "brand" | "standard" | "size">;

/** The full bearing number, with the seal and clearance letters the `standard` column leaves out. */
function bearingNo(d: string) {
  const m = /\b((?:NU|NJ|NUP|UCP|UCF|UC)?\d{3,5})((?:[-\s]?(?:2RS1?|2Z|ZZ|RS1?|Z|C3))*)\b/i.exec(d);
  return m ? (m[1] + m[2]).replace(/[-\s]/g, "").toUpperCase() : null;
}

/** What it is made of, as written in the description: A2, A4, 8.8, EPDM, FKM... */
const material = (d: string) =>
  [...new Set(d.toUpperCase().match(/\b(A2|A4|8\.8|10\.9|12\.9|EPDM|FKM|FPM|VITON|NBR|SILICONE|PTFE|SS|INOX|STAINLESS|BRASS|NYLON)\b/g) ?? [])].sort().join(" ");

/**
 * True only when both records describe the same item: same type, same standard, same size and same material.
 * A shared standard is not enough on its own, because one standard covers every size of a nut or an O-ring.
 */
export function sameSpec(a: Spec, b: Spec): boolean {
  if (a.id === b.id || !a.standard || a.standard !== b.standard || a.category !== b.category) return false;
  // two item numbers of one maker are two items
  if (a.brand && a.brand === b.brand) return false;
  const da = a.description ?? "";
  const db = b.description ?? "";
  if (material(da) !== material(db)) return false;
  if (/^Bearing /.test(a.standard)) return bearingNo(da) !== null && bearingNo(da) === bearingNo(db);
  return !!a.size && a.size === b.size;
}
