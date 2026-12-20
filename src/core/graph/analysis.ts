import type { Adjacency } from "./adjacency";
import { betweennessCentrality } from "./centrality";
import { greedyModularity } from "./community/greedy";
import { louvain } from "./community/louvain";
import { biconnectivity } from "./connectivity";
import { byId, fromAdjacency } from "./csr";

export type ClusterMethod = "louvain" | "greedy";

/**
 * Friend groups: cluster index per connected person, 0 = largest group, so colours stay
 * stable as the network grows. People with no edges are in no cluster.
 */
export function clusters(adj: Adjacency, method: ClusterMethod = "louvain"): Map<number, number> {
  if (method === "greedy") return greedyModularity(adj);
  const g = fromAdjacency(adj);
  const { community } = louvain(g);
  const members = new Map<number, number[]>();
  for (let i = 0; i < g.n; i++) {
    if (g.offsets[i] === g.offsets[i + 1]) continue;
    const list = members.get(community[i]) ?? [];
    list.push(g.ids[i]);
    members.set(community[i], list);
  }
  // Largest first; ties by smallest member id (members are already ascending).
  const ordered = [...members.values()].sort((a, b) => b.length - a.length || a[0] - b[0]);
  const out = new Map<number, number>();
  ordered.forEach((ids, index) => {
    for (const id of ids) out.set(id, index);
  });
  return out;
}

export interface Bridge {
  id: number;
  betweenness: number;
  /** Distinct clusters among this person and their neighbours. */
  clustersLinked: number;
  cutVertex: boolean;
}

/** People who connect separate clusters, most central first. */
export function findBridges(adj: Adjacency): Bridge[] {
  const g = fromAdjacency(adj);
  const bc = byId(g, betweennessCentrality(g));
  const { cutVertices } = biconnectivity(g);
  const cut = byId(g, cutVertices);
  const cl = clusters(adj);
  const out: Bridge[] = [];
  for (const [id, neighbours] of adj) {
    const score = bc.get(id) ?? 0;
    if (score <= 0) continue;
    const linked = new Set([cl.get(id), ...[...neighbours.keys()].map((m) => cl.get(m))]);
    const isCut = cut.get(id) === 1;
    if (linked.size < 2 && !isCut) continue;
    out.push({ id, betweenness: score, clustersLinked: linked.size, cutVertex: isCut });
  }
  return out.sort((a, b) => b.betweenness - a.betweenness || a.id - b.id);
}
