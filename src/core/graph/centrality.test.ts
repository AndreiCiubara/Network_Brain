import { describe, expect, it } from "vitest";
import { buildAdjacency } from "./adjacency";
import { betweenness, betweennessCentrality } from "./centrality";
import { fromAdjacency, type Graph } from "./csr";
import { karateClub, mulberry32, randomGraph } from "./generators";

/**
 * Reference implementation straight from the definition: all-pairs shortest path lengths
 * and path counts (Floyd–Warshall), then Σ_{s<t} σ_st(v) / σ_st.
 */
function bruteForce(g: Graph, weighted: boolean): number[] {
  const { n } = g;
  const d = Array.from({ length: n }, () => new Array<number>(n).fill(Number.POSITIVE_INFINITY));
  const c = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    d[i][i] = 0;
    c[i][i] = 1;
    for (let e = g.offsets[i]; e < g.offsets[i + 1]; e++) {
      d[i][g.targets[e]] = weighted ? 1 / g.weights[e] : 1;
      c[i][g.targets[e]] = 1;
    }
  }
  const close = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
  // Counting shortest paths needs the final distances first.
  for (let k = 0; k < n; k++)
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) d[i][j] = Math.min(d[i][j], d[i][k] + d[k][j]);
  // σ_ij by dynamic programming over nodes sorted by distance from i.
  for (let i = 0; i < n; i++) {
    const order = [...Array(n).keys()].filter((v) => Number.isFinite(d[i][v])).sort((a, b) => d[i][a] - d[i][b]);
    const sigma = new Array<number>(n).fill(0);
    sigma[i] = 1;
    for (const v of order) {
      if (v === i) continue;
      for (let e = g.offsets[v]; e < g.offsets[v + 1]; e++) {
        const u = g.targets[e];
        const len = weighted ? 1 / g.weights[e] : 1;
        if (close(d[i][u] + len, d[i][v])) sigma[v] += sigma[u];
      }
    }
    for (let j = 0; j < n; j++) c[i][j] = sigma[j];
  }
  const connected = [...Array(n).keys()].filter((i) => g.offsets[i] !== g.offsets[i + 1]).length;
  const norm = connected > 2 ? ((connected - 1) * (connected - 2)) / 2 : 0;
  const out = new Array<number>(n).fill(0);
  for (let s = 0; s < n; s++)
    for (let t = s + 1; t < n; t++) {
      if (!Number.isFinite(d[s][t])) continue;
      for (let v = 0; v < n; v++) {
        if (v === s || v === t || !close(d[s][v] + d[v][t], d[s][t])) continue;
        out[v] += (c[s][v] * c[v][t]) / c[s][t];
      }
    }
  return out.map((x) => (norm ? x / norm : 0));
}

describe("betweennessCentrality", () => {
  it("matches networkx on Zachary's karate club", () => {
    const { ids, edges } = karateClub();
    const bc = betweenness(buildAdjacency(ids, edges));
    // networkx.betweenness_centrality(karate_club_graph())
    expect(bc.get(0)).toBeCloseTo(0.43763528138528146, 12);
    expect(bc.get(33)).toBeCloseTo(0.30407497594997596, 12);
    expect(bc.get(32)).toBeCloseTo(0.145247113997114, 12);
    expect(bc.get(2)).toBeCloseTo(0.14365680615680618, 12);
    expect(bc.get(31)).toBeCloseTo(0.13827561327561325, 12);
    expect(bc.get(13)).toBeCloseTo(0.04586339586339586, 12);
  });

  it("treats strength as closeness when weighted (networkx, distance = 1 / strength)", () => {
    const adj = buildAdjacency(
      [1, 2, 3, 4, 5, 6],
      [
        { a: 1, b: 2, strength: 3 },
        { a: 2, b: 3, strength: 3 },
        { a: 1, b: 4, strength: 1 },
        { a: 4, b: 3, strength: 1 },
        { a: 3, b: 5, strength: 2 },
        { a: 5, b: 6, strength: 1 },
        { a: 4, b: 6, strength: 3 },
      ],
    );
    const bc = betweenness(adj, { weighted: true });
    const expected = { 1: 0.1, 2: 0.2, 3: 0.3, 4: 0.3, 5: 0, 6: 0.1 };
    for (const [id, value] of Object.entries(expected)) expect(bc.get(Number(id))).toBeCloseTo(value, 12);
  });

  it.each([false, true])("agrees with the brute-force definition on 60 random graphs (weighted: %s)", (weighted) => {
    const rand = mulberry32(42);
    for (let trial = 0; trial < 60; trial++) {
      const n = 4 + Math.floor(rand() * 14);
      const { ids, edges } = randomGraph(n, 0.1 + rand() * 0.4, trial + 1);
      for (const e of edges) e.strength = 1 + Math.floor(rand() * 3);
      const g = fromAdjacency(buildAdjacency(ids, edges));
      const fast = betweennessCentrality(g, { weighted });
      const slow = bruteForce(g, weighted);
      for (let v = 0; v < g.n; v++) expect(fast[v]).toBeCloseTo(slow[v], 9);
    }
  });

  it("returns raw pair counts when not normalised", () => {
    const g = fromAdjacency(
      buildAdjacency(
        [1, 2, 3],
        [
          { a: 1, b: 2 },
          { a: 2, b: 3 },
        ],
      ),
    );
    expect(Array.from(betweennessCentrality(g, { normalized: false }))).toEqual([0, 1, 0]);
  });
});
