import { parseChat, type Named } from "./chatParser";

const NUMBER = /\b(\d{1,3}|one|two|three|four|five|six|satu|dua|tiga|empat|lima)\b/i;

/** What a spoken sentence says about a take. Only what was really said is filled in; the rest is null. */
export function readHeard(said: string, machines: Named[], stations: Named[]) {
  const d = parseChat(said, machines, stations);
  // parseChat answers 1 when it heard no amount, and "line 2" is not an amount either
  const said1 = /\b(1|one|satu)\b/i.test(said);
  return {
    qty: NUMBER.test(said) && (d.qty !== 1 || said1) ? d.qty : null,
    machineId: d.machineId,
    stationId: d.stationId,
    reason: d.reason,
  };
}
