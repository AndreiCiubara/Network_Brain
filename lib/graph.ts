// Relationship-graph analysis: betweenness, clusters, bridges, intro suggestions.
// Pure and client-safe: no DB imports. "Me" is never part of this graph.

export interface Edge {
  a: number;
  b: number;
  strength?: number; // 1–3, defaults to 1
}

export type Adjacency = Map<number, Map<number, number>>; // node → neighbour → strength

export function buildAdjacency(ids: number[], edges: Edge[]): Adjacency {
  const adj: Adjacency = new Map(ids.map((id) => [id, new Map()]));
  for (const { a, b, strength = 1 } of edges) {
    if (a === b || !adj.has(a) || !adj.has(b)) continue;
    adj.get(a)!.set(b, strength);
    adj.get(b)!.set(a, strength);
  }
  return adj;
}

/** Canonical key for an unordered pair. */
export function pairKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

/**
 * Betweenness centrality (Brandes, unweighted), normalised to 0–1 over the connected
 * part of the graph: the share of shortest paths between other people that pass through you.
 */
export function betweenness(adj: Adjacency): Map<number, number> {
  const nodes = [...adj.keys()];
  const cb = new Map(nodes.map((n) => [n, 0]));
  for (const s of nodes) {
    if (adj.get(s)!.size === 0) continue;
    const stack: number[] = [];
    const preds = new Map<number, number[]>();
    const sigma = new Map<number, number>([[s, 1]]);
    const dist = new Map<number, number>([[s, 0]]);
    const queue = [s];
    for (let qi = 0; qi < queue.length; qi++) {
      const v = queue[qi];
      stack.push(v);
      for (const w of adj.get(v)!.keys()) {
        if (!dist.has(w)) {
          dist.set(w, dist.get(v)! + 1);
          queue.push(w);
        }
        if (dist.get(w) === dist.get(v)! + 1) {
          sigma.set(w, (sigma.get(w) ?? 0) + sigma.get(v)!);
          if (!preds.has(w)) preds.set(w, []);
          preds.get(w)!.push(v);
        }
      }
    }
    const delta = new Map<number, number>();
    while (stack.length) {
      const w = stack.pop()!;
      for (const v of preds.get(w) ?? []) {
        delta.set(v, (delta.get(v) ?? 0) + (sigma.get(v)! / sigma.get(w)!) * (1 + (delta.get(w) ?? 0)));
      }
      if (w !== s) cb.set(w, cb.get(w)! + (delta.get(w) ?? 0));
    }
  }
  const connected = nodes.filter((n) => adj.get(n)!.size > 0).length;
  const norm = connected > 2 ? ((connected - 1) * (connected - 2)) / 2 : 0;
  // Each undirected path was counted from both ends, hence the extra / 2.
  return new Map(nodes.map((n) => [n, norm ? cb.get(n)! / 2 / norm : 0]));
}

/**
 * Clusters via greedy modularity maximisation (Clauset–Newman–Moore): start with everyone
 * alone and keep merging the pair of connected groups that most increases modularity.
 * Deterministic (ties go to the lowest ids). Returns cluster index (0 = largest) for
 * connected nodes; people with no edges aren't in any cluster.
 */
export function clusters(adj: Adjacency): Map<number, number> {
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
  order.forEach(([, ms], i) => ms.forEach((m) => out.set(m, i)));
  return out;
}

/** Cut vertices: people whose removal splits a connected group into pieces (Tarjan). */
export function articulationPoints(adj: Adjacency): Set<number> {
  const disc = new Map<number, number>();
  const low = new Map<number, number>();
  const result = new Set<number>();
  let time = 0;
  const visit = (u: number, parent: number | null) => {
    disc.set(u, time);
    low.set(u, time++);
    let children = 0;
    for (const v of adj.get(u)!.keys()) {
      if (!disc.has(v)) {
        children++;
        visit(v, u);
        low.set(u, Math.min(low.get(u)!, low.get(v)!));
        if (parent !== null && low.get(v)! >= disc.get(u)!) result.add(u);
      } else if (v !== parent) {
        low.set(u, Math.min(low.get(u)!, disc.get(v)!));
      }
    }
    if (parent === null && children > 1) result.add(u);
  };
  for (const n of adj.keys()) if (!disc.has(n)) visit(n, null);
  return result;
}

export interface Bridge {
  id: number;
  betweenness: number;
  clustersLinked: number; // distinct clusters among this person and their neighbours
  cutVertex: boolean;
}

/** People who connect separate clusters, most central first. */
export function findBridges(adj: Adjacency): Bridge[] {
  const bc = betweenness(adj);
  const cl = clusters(adj);
  const cut = articulationPoints(adj);
  const out: Bridge[] = [];
  for (const [id, neighbours] of adj) {
    if (bc.get(id)! <= 0) continue;
    const linked = new Set([cl.get(id), ...[...neighbours.keys()].map((m) => cl.get(m))]);
    if (linked.size < 2 && !cut.has(id)) continue;
    out.push({ id, betweenness: bc.get(id)!, clustersLinked: linked.size, cutVertex: cut.has(id) });
  }
  return out.sort((a, b) => b.betweenness - a.betweenness || a.id - b.id);
}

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
        reasons.push(`${mutual.length} mutual: ${mutual.slice(0, 3).map((m) => nameById.get(m)).join(", ")}${mutual.length > 3 ? "…" : ""}`);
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
