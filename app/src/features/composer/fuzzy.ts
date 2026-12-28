/**
 * Small fuzzy matcher for @mentions and pickers: every query character must appear in order.
 * Score favours consecutive runs, matches at word / path-segment starts and in the file name.
 */
export function fuzzyScore(query: string, target: string): number | null {
  const q = query.toLowerCase();
  if (!q) return 0;
  const t = target.toLowerCase();
  const nameStart = Math.max(t.lastIndexOf('/'), t.lastIndexOf('\\')) + 1;
  let score = 0;
  let ti = 0;
  let run = 0;
  for (let qi = 0; qi < q.length; qi++) {
    const ch = q[qi]!;
    const found = t.indexOf(ch, ti);
    if (found < 0) return null;
    const prev = found > 0 ? t[found - 1]! : '/';
    run = found === ti && qi > 0 ? run + 1 : 0;
    score += 1 + run * 3;
    if ('/\\_-. '.includes(prev)) score += 4;
    if (found >= nameStart) score += 2;
    if (found > ti) score -= Math.min(3, (found - ti) * 0.2);
    ti = found + 1;
  }
  if (t.slice(nameStart).startsWith(q)) score += 10;
  return score - t.length * 0.01;
}

export function fuzzyFilter<T>(items: T[], query: string, key: (item: T) => string, limit = 50): T[] {
  if (!query) return items.slice(0, limit);
  const scored: Array<{ item: T; score: number }> = [];
  for (const item of items) {
    const score = fuzzyScore(query, key(item));
    if (score !== null) scored.push({ item, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((entry) => entry.item);
}
