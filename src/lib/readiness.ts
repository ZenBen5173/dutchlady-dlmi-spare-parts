// Whether the shelf holds what the planned services need. Services share the same stock, so the first one takes its
// parts before the next one is looked at.

export interface NeededPart {
  qty: number;
  parts: { id: number; qty_on_hand: number; qty_unknown: boolean };
}
export interface PlannedService<P extends NeededPart = NeededPart> {
  id: number;
  planned_on: string;
  service_plan_parts: P[];
}
export type Checked<P extends NeededPart = NeededPart> = P & {
  /** What is left for this service after the earlier ones. */
  have: number;
  short: boolean;
};

export function checkServices<P extends NeededPart>(plans: PlannedService<P>[]): Map<number, Checked<P>[]> {
  const left = new Map<number, number>();
  const out = new Map<number, Checked<P>[]>();
  for (const plan of [...plans].sort((a, b) => a.planned_on.localeCompare(b.planned_on) || a.id - b.id))
    out.set(
      plan.id,
      plan.service_plan_parts.map((x) => {
        const have = left.get(x.parts.id) ?? x.parts.qty_on_hand;
        left.set(x.parts.id, Math.max(0, have - x.qty));
        return { ...x, have, short: x.parts.qty_unknown || have < x.qty };
      }),
    );
  return out;
}
