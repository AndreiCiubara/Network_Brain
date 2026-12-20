/**
 * The app-facing graph representation: a symmetric `Map` of neighbour → tie strength.
 * Easy to build from rows and to query (`adj.get(a)?.has(b)`); the algorithms convert it
 * to the compact CSR form in `csr.ts` before doing any heavy lifting.
 */

export interface Edge {
  a: number;
  b: number;
  /** Tie strength, 1 (weak) to 3 (strong). Defaults to 1. */
  strength?: number;
}

/** node id → neighbour id → strength. Always symmetric, never contains self-loops. */
export type Adjacency = Map<number, Map<number, number>>;

export function buildAdjacency(ids: Iterable<number>, edges: Iterable<Edge>): Adjacency {
  const adj: Adjacency = new Map();
  for (const id of ids) adj.set(id, new Map());
  for (const { a, b, strength = 1 } of edges) {
    const na = adj.get(a);
    const nb = adj.get(b);
    if (a === b || !na || !nb) continue;
    na.set(b, strength);
    nb.set(a, strength);
  }
  return adj;
}

/** Canonical key for an unordered pair, e.g. for "dismissed suggestion" sets. */
export function pairKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}
