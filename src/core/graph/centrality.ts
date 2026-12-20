import type { Adjacency } from "./adjacency";
import { byId, fromAdjacency, type Graph } from "./csr";
import { MinHeap } from "./heap";

export interface BetweennessOptions {
  /**
   * Treat tie strength as closeness: an edge of strength `w` has length `1 / w`, so paths
   * prefer strong ties. Default `false` (every edge has length 1).
   */
  weighted?: boolean;
  /**
   * Divide by the number of pairs of *other* connected nodes, `(c - 1)(c - 2) / 2`, so the
   * result is the share of shortest paths through each node (0–1). Default `true`.
   */
  normalized?: boolean;
}

/** Relative tolerance for "these two weighted paths have the same length". */
const EPS = 1e-9;

/**
 * Betweenness centrality by Brandes' algorithm (2001): one single-source shortest-path pass
 * per node, then a reverse sweep that accumulates pair dependencies.
 *
 * O(n·m) time unweighted (BFS), O(n·m + n²·log n) weighted (Dijkstra with a binary heap),
 * O(n + m) extra memory. Isolated nodes score 0 and are left out of the normalisation.
 * Values match networkx's `betweenness_centrality` on connected graphs.
 */
export function betweennessCentrality(g: Graph, options: BetweennessOptions = {}): Float64Array {
  const { weighted = false, normalized = true } = options;
  const { n, offsets, targets } = g;
  const cb = new Float64Array(n);
  const sigma = new Float64Array(n);
  const delta = new Float64Array(n);
  const dist = new Float64Array(n);
  const order = new Int32Array(n); // nodes in non-decreasing distance from the source
  const sssp = weighted ? dijkstra : bfs;

  for (let s = 0; s < n; s++) {
    if (offsets[s] === offsets[s + 1]) continue;
    const reached = sssp(g, s, dist, sigma, order);
    delta.fill(0);
    for (let k = reached - 1; k > 0; k--) {
      const w = order[k];
      const coeff = (1 + delta[w]) / sigma[w];
      for (let e = offsets[w]; e < offsets[w + 1]; e++) {
        const v = targets[e];
        if (isPredecessor(g, v, w, e, dist, weighted)) delta[v] += sigma[v] * coeff;
      }
      cb[w] += delta[w];
    }
  }

  // Each unordered pair was counted from both ends.
  let connected = 0;
  for (let i = 0; i < n; i++) if (offsets[i] !== offsets[i + 1]) connected++;
  const scale = normalized ? (connected > 2 ? 1 / ((connected - 1) * (connected - 2)) : 0) : 0.5;
  for (let i = 0; i < n; i++) cb[i] *= scale;
  return cb;
}

function isPredecessor(g: Graph, v: number, w: number, e: number, dist: Float64Array, weighted: boolean): boolean {
  if (!weighted) return dist[v] === dist[w] - 1;
  const len = 1 / g.weights[e];
  return Math.abs(dist[v] + len - dist[w]) <= EPS * Math.max(1, dist[w]);
}

/** Unweighted single-source shortest paths. Returns how many nodes were reached. */
function bfs(g: Graph, s: number, dist: Float64Array, sigma: Float64Array, order: Int32Array): number {
  const { offsets, targets } = g;
  dist.fill(-1);
  sigma.fill(0);
  dist[s] = 0;
  sigma[s] = 1;
  order[0] = s;
  let head = 0;
  let tail = 1;
  while (head < tail) {
    const v = order[head++];
    for (let e = offsets[v]; e < offsets[v + 1]; e++) {
      const w = targets[e];
      if (dist[w] < 0) {
        dist[w] = dist[v] + 1;
        order[tail++] = w;
      }
      if (dist[w] === dist[v] + 1) sigma[w] += sigma[v];
    }
  }
  return tail;
}

/** Weighted single-source shortest paths with edge length 1 / strength. */
function dijkstra(g: Graph, s: number, dist: Float64Array, sigma: Float64Array, order: Int32Array): number {
  const { offsets, targets, weights } = g;
  dist.fill(Number.POSITIVE_INFINITY);
  sigma.fill(0);
  const settled = new Uint8Array(g.n);
  const heap = new MinHeap();
  dist[s] = 0;
  sigma[s] = 1;
  heap.push(0, s);
  let count = 0;
  while (heap.size > 0) {
    const [d, v] = heap.pop();
    if (settled[v] || d > dist[v]) continue;
    settled[v] = 1;
    order[count++] = v;
    for (let e = offsets[v]; e < offsets[v + 1]; e++) {
      const w = targets[e];
      if (settled[w]) continue;
      const alt = dist[v] + 1 / weights[e];
      const tol = EPS * Math.max(1, alt);
      if (alt < dist[w] - tol) {
        dist[w] = alt;
        sigma[w] = sigma[v];
        heap.push(alt, w);
      } else if (Math.abs(alt - dist[w]) <= tol) {
        sigma[w] += sigma[v];
      }
    }
  }
  return count;
}

/** Normalised, unweighted betweenness keyed by person id (the app's default view). */
export function betweenness(adj: Adjacency, options?: BetweennessOptions): Map<number, number> {
  const g = fromAdjacency(adj);
  return byId(g, betweennessCentrality(g, options));
}
