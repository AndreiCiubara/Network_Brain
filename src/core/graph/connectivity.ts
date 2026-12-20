import type { Adjacency } from "./adjacency";
import { fromAdjacency, type Graph } from "./csr";

/** Connected component index per node (0 = component of the lowest-index node). O(n + m). */
export function connectedComponents(g: Graph): { count: number; component: Int32Array } {
  const component = new Int32Array(g.n).fill(-1);
  const stack = new Int32Array(g.n);
  let count = 0;
  for (let root = 0; root < g.n; root++) {
    if (component[root] !== -1) continue;
    let top = 0;
    stack[top++] = root;
    component[root] = count;
    while (top > 0) {
      const v = stack[--top];
      for (let e = g.offsets[v]; e < g.offsets[v + 1]; e++) {
        const w = g.targets[e];
        if (component[w] === -1) {
          component[w] = count;
          stack[top++] = w;
        }
      }
    }
    count++;
  }
  return { count, component };
}

export interface Biconnectivity {
  /** `1` where removing the node disconnects its component (articulation point). */
  cutVertices: Uint8Array;
  /** Edges whose removal disconnects their component, as `[u, v]` index pairs with u < v. */
  bridges: [number, number][];
}

/**
 * Articulation points and bridges in one depth-first search (Hopcroft–Tarjan, 1973).
 *
 * Iterative, with an explicit stack and a per-node edge cursor, so it handles graphs of any
 * depth: the previous recursive version overflowed the call stack on a 20 000-node path.
 * O(n + m) time and memory.
 */
export function biconnectivity(g: Graph): Biconnectivity {
  const { n, offsets, targets } = g;
  const disc = new Int32Array(n).fill(-1);
  const low = new Int32Array(n);
  const parent = new Int32Array(n).fill(-1);
  const cursor = new Int32Array(n);
  const children = new Int32Array(n);
  const stack = new Int32Array(n);
  const cutVertices = new Uint8Array(n);
  const bridges: [number, number][] = [];
  let time = 0;

  for (let root = 0; root < n; root++) {
    if (disc[root] !== -1) continue;
    let top = 0;
    stack[top++] = root;
    disc[root] = low[root] = time++;
    cursor[root] = offsets[root];
    while (top > 0) {
      const u = stack[top - 1];
      if (cursor[u] < offsets[u + 1]) {
        const v = targets[cursor[u]++];
        if (disc[v] === -1) {
          parent[v] = u;
          children[u]++;
          disc[v] = low[v] = time++;
          cursor[v] = offsets[v];
          stack[top++] = v;
        } else if (v !== parent[u]) {
          low[u] = Math.min(low[u], disc[v]);
        }
        continue;
      }
      top--;
      const p = parent[u];
      if (p === -1) continue;
      low[p] = Math.min(low[p], low[u]);
      if (low[u] > disc[p]) bridges.push(p < u ? [p, u] : [u, p]);
      if (parent[p] !== -1 && low[u] >= disc[p]) cutVertices[p] = 1;
    }
    if (children[root] > 1) cutVertices[root] = 1;
  }
  bridges.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  return { cutVertices, bridges };
}

/** Cut vertices: people whose removal splits a connected group into pieces. */
export function articulationPoints(adj: Adjacency): Set<number> {
  const g = fromAdjacency(adj);
  const { cutVertices } = biconnectivity(g);
  const out = new Set<number>();
  for (let i = 0; i < g.n; i++) if (cutVertices[i]) out.add(g.ids[i]);
  return out;
}

/** Cut edges: relationships that are the only link between two parts of the network. */
export function cutEdges(adj: Adjacency): [number, number][] {
  const g = fromAdjacency(adj);
  return biconnectivity(g).bridges.map(([u, v]) => [g.ids[u], g.ids[v]]);
}
