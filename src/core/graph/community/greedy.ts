import type { Adjacency } from "../adjacency";

/**
 * Greedy modularity maximisation (Clauset–Newman–Moore, 2004): start with everyone
 * alone and keep merging the pair of connected groups that most increases modularity.
 * Deterministic (ties go to the lowest ids). Returns cluster index (0 = largest) for
 * connected nodes; people with no edges aren't in any cluster.
 *
 * Kept as a baseline for `louvain`: simpler to reason about, but this implementation is
 * O(n · m) per merge and finds lower-modularity partitions (0.381 vs 0.420 on Zachary's
 * karate club).
 */
export function greedyModularity(adj: Adjacency): Map<number, number> {
  const nodes = [...adj.keys()].filter((n) => adj.get(n)!.size > 0).sort((a, b) => a - b);
  let twoM = 0;
  for (const n of nodes) for (const s of adj.get(n)!.values()) twoM += s;
  if (twoM === 0) return new Map();

  // community → member nodes; community → (community → edge weight between them); community → total degree
  const members = new Map(nodes.map((n) => [n, [n]]));
  const between = new Map(nodes.map((n) => [n, new Map(adj.get(n)!)]));
  const degree = new Map(nodes.map((n) => [n, [...adj.get(n)!.values()].reduce((x, y) => x + y, 0)]));

  for (;;) {
    let best = 0;
    let pair: [number, number] | null = null;
    for (const i of [...members.keys()].sort((a, b) => a - b)) {
      for (const [j, w] of [...between.get(i)!].sort((a, b) => a[0] - b[0])) {
        if (j <= i) continue;
        // ΔQ = 2 (e_ij − a_i a_j) with e_ij = w / 2m and a = degree / 2m
        const dq = 2 * (w / twoM - (degree.get(i)! / twoM) * (degree.get(j)! / twoM));
        if (dq > best + 1e-12) {
          best = dq;
          pair = [i, j];
        }
      }
    }
    if (!pair) break;
    const [keep, gone] = pair;
    members.get(keep)!.push(...members.get(gone)!);
    degree.set(keep, degree.get(keep)! + degree.get(gone)!);
    for (const [k, w] of between.get(gone)!) {
      if (k === keep) continue;
      between.get(keep)!.set(k, (between.get(keep)!.get(k) ?? 0) + w);
      between.get(k)!.delete(gone);
      between.get(k)!.set(keep, between.get(keep)!.get(k)!);
    }
    between.get(keep)!.delete(gone);
    members.delete(gone);
    between.delete(gone);
    degree.delete(gone);
  }

  // Number clusters by size, largest first, so colours stay stable as the graph grows.
  const order = [...members.entries()].sort((a, b) => b[1].length - a[1].length || a[0] - b[0]);
  const out = new Map<number, number>();
  order.forEach(([, ms], i) => {
    for (const m of ms) out.set(m, i);
  });
  return out;
}
