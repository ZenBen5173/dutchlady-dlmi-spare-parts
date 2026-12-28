import { parseChat, type Named } from "./chatParser";

const NUMBER = /\b(\d{1,3}|one|two|three|four|five|six|satu|dua|tiga|empat|lima)\b/i;

/** An amount said first, as in "2 for the filler" or "took 2, seal is leaking". A size, a time or a code is not an amount. */
const FIRST = /^\s*(?:(?:i|we|just|took|take|taken|used|use|need(?:ed)?|got|ambil|guna)\s+)*([1-9]\d{0,2})(?=\s*$|\s*[,.;](?!\d)|\s+[a-z])(?!\s*(?:mm|cm|m|bar|psi|v|volts?|kg|g|c|days?|weeks?|months?|years?|hours?|hrs?|h|mins?|minutes?|am|pm|times)\b)/i;

/** What a spoken or typed sentence says about a take. Only what was really said is filled in; the rest is null. */
export function readHeard(said: string, machines: Named[], stations: Named[]) {
  const d = parseChat(said, machines, stations);
  // parseChat answers 1 when it heard no amount, and "line 2" is not an amount either
  const said1 = /\b(1|one|satu)\b/i.test(said);
  const first = said.match(FIRST);
  return {
    qty: first ? Number(first[1]) : NUMBER.test(said) && (d.qty !== 1 || said1) ? d.qty : null,
    machineId: d.machineId,
    stationId: d.stationId,
    reason: d.reason,
  };
}
