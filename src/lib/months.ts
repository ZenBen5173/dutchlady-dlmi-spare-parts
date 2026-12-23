/** Adds up `n` for each of the last 12 calendar months, oldest first, in the reader's own time zone. */
export function byMonth(rows: { at: string; n: number }[], now: Date) {
  const out = Array<number>(12).fill(0);
  for (const r of rows) {
    const d = new Date(r.at);
    const ago = (now.getFullYear() - d.getFullYear()) * 12 + now.getMonth() - d.getMonth();
    if (ago >= 0 && ago < 12) out[11 - ago] += r.n;
  }
  return out;
}
