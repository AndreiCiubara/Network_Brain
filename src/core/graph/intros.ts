import { type Adjacency, pairKey } from "./adjacency";

export interface IntroCandidate {
  id: number;
  displayName: string;
  circles: { id: number; name: string }[];
  interests: string[];
}

export interface IntroSuggestion {
  a: number;
  b: number;
  score: number;
  reasons: string[];
}

/**
 * "X and Y should meet": pairs with no edge who share interests or circles. Shared interests
 * weigh most; a shared circle counts less the bigger it is; mutual connections add a bit.
 * At most `perPerson` suggestions involve the same person, so one hub can't fill the list.
 */
export function introSuggestions(
  people: IntroCandidate[],
  adj: Adjacency,
  dismissed: Set<string> = new Set(),
  limit = 20,
  perPerson = 3,
): IntroSuggestion[] {
  const circleSize = new Map<number, number>();
  for (const p of people) for (const c of p.circles) circleSize.set(c.id, (circleSize.get(c.id) ?? 0) + 1);
  const norm = people.map((p) => ({
    ...p,
    interestSet: new Set(p.interests.map((i) => i.trim().toLowerCase()).filter(Boolean)),
    circleIds: new Set(p.circles.map((c) => c.id)),
  }));
  const nameById = new Map(people.map((p) => [p.id, p.displayName]));

  const all: IntroSuggestion[] = [];
  for (let i = 0; i < norm.length; i++) {
    for (let j = i + 1; j < norm.length; j++) {
      const p = norm[i];
      const q = norm[j];
      if (adj.get(p.id)?.has(q.id) || dismissed.has(pairKey(p.id, q.id))) continue;
      const interests = [...p.interestSet].filter((x) => q.interestSet.has(x));
      const shared = p.circles.filter((c) => q.circleIds.has(c.id));
      if (interests.length === 0 && shared.length === 0) continue;
      const mutual = [...(adj.get(p.id)?.keys() ?? [])].filter((m) => adj.get(q.id)?.has(m));

      let score = 3 * interests.length + mutual.length;
      for (const c of shared) score += 2 / Math.log2(circleSize.get(c.id)! + 1);
      const reasons: string[] = [];
      if (interests.length) reasons.push(`both into ${interests.join(", ")}`);
      if (shared.length) reasons.push(`both in ${shared.map((c) => c.name).join(", ")}`);
      if (mutual.length)
        reasons.push(
          `${mutual.length} mutual: ${mutual
            .slice(0, 3)
            .map((m) => nameById.get(m))
            .join(", ")}${mutual.length > 3 ? "…" : ""}`,
        );
      all.push({ a: Math.min(p.id, q.id), b: Math.max(p.id, q.id), score, reasons });
    }
  }
  all.sort((x, y) => y.score - x.score || x.a - y.a || x.b - y.b);

  const used = new Map<number, number>();
  const out: IntroSuggestion[] = [];
  for (const s of all) {
    if ((used.get(s.a) ?? 0) >= perPerson || (used.get(s.b) ?? 0) >= perPerson) continue;
    used.set(s.a, (used.get(s.a) ?? 0) + 1);
    used.set(s.b, (used.get(s.b) ?? 0) + 1);
    out.push(s);
    if (out.length >= limit) break;
  }
  return out;
}
