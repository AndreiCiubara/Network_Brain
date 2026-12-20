import type { Adjacency } from "./adjacency";

/**
 * Immutable undirected graph in compressed sparse row (CSR) form.
 *
 * Nodes are dense indices `0..n-1`; `ids[i]` maps back to the caller's id. The neighbours of
 * `i` are `targets[offsets[i] .. offsets[i + 1])`, sorted ascending, with matching `weights`.
 * Every undirected edge appears twice (once from each end), so `targets.length === 2 * m`.
 *
 * Typed arrays keep the hot loops of the algorithms allocation-free and cache-friendly:
 * Brandes runs 6.4x faster than the previous nested-`Map` version (docs/benchmarks.md).
 */
export interface Graph {
  readonly n: number;
  readonly m: number;
  readonly ids: readonly number[];
  readonly indexOf: ReadonlyMap<number, number>;
  readonly offsets: Int32Array;
  readonly targets: Int32Array;
  readonly weights: Float64Array;
  /** Weighted degree of each node. */
  readonly strength: Float64Array;
  /** Sum of `strength`, i.e. twice the total edge weight (2m in the modularity literature). */
  readonly totalStrength: number;
}

/** Nodes are ordered by ascending id so every algorithm built on top is deterministic. */
export function fromAdjacency(adj: Adjacency): Graph {
  const ids = [...adj.keys()].sort((a, b) => a - b);
  const indexOf = new Map(ids.map((id, i) => [id, i]));
  const n = ids.length;
  const offsets = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) offsets[i + 1] = offsets[i] + (adj.get(ids[i])?.size ?? 0);
  const targets = new Int32Array(offsets[n]);
  const weights = new Float64Array(offsets[n]);
  const strength = new Float64Array(n);
  let total = 0;
  for (let i = 0; i < n; i++) {
    const row = [...(adj.get(ids[i]) ?? [])]
      .map(([id, w]) => [indexOf.get(id) as number, w] as const)
      .sort((x, y) => x[0] - y[0]);
    let k = offsets[i];
    for (const [j, w] of row) {
      targets[k] = j;
      weights[k++] = w;
      strength[i] += w;
    }
    total += strength[i];
  }
  return { n, m: offsets[n] / 2, ids, indexOf, offsets, targets, weights, strength, totalStrength: total };
}

export function degree(g: Graph, i: number): number {
  return g.offsets[i + 1] - g.offsets[i];
}

/** Turn a per-index array into a per-id map. */
export function byId<T>(g: Graph, values: ArrayLike<T>): Map<number, T> {
  const out = new Map<number, T>();
  for (let i = 0; i < g.n; i++) out.set(g.ids[i], values[i]);
  return out;
}
