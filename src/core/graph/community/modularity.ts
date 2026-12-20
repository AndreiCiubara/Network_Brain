import type { Graph } from "../csr";

/**
 * Newman–Girvan modularity of a partition:
 *   Q = Σ_c [ in_c / 2m − (tot_c / 2m)² ]
 * where `in_c` is the weight of edges inside community c (counted from both ends) and
 * `tot_c` is the summed weighted degree of its members. Ranges from −½ to 1; above ~0.3 is
 * usually read as clear community structure. Isolated nodes contribute nothing.
 */
export function modularity(g: Graph, community: ArrayLike<number>): number {
  const m2 = g.totalStrength;
  if (m2 === 0) return 0;
  const inside = new Map<number, number>();
  const total = new Map<number, number>();
  for (let i = 0; i < g.n; i++) {
    const c = community[i];
    total.set(c, (total.get(c) ?? 0) + g.strength[i]);
    for (let e = g.offsets[i]; e < g.offsets[i + 1]; e++) {
      if (community[g.targets[e]] === c) inside.set(c, (inside.get(c) ?? 0) + g.weights[e]);
    }
  }
  let q = 0;
  for (const [c, tot] of total) q += (inside.get(c) ?? 0) / m2 - (tot / m2) ** 2;
  return q;
}
