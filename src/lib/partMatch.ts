/** Whether to ask "which one is it?": skipped when the code was typed exactly or one part clearly wins. */
export function partIsClear(query: string, c: { code: string; score: number }[]) {
  if (c.length < 2) return true;
  const q = query.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (q.length >= 5 && c[0].code.toLowerCase().replace(/[^a-z0-9]/g, "") === q) return true;
  return c[0].score >= 0.8 && c[1].score < 0.5;
}
