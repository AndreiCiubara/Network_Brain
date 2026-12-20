import { describe, expect, it } from "vitest";
import { buildAdjacency, type Edge } from "./adjacency";
import { articulationPoints, biconnectivity, connectedComponents, cutEdges } from "./connectivity";
import { fromAdjacency } from "./csr";
import { karateClub, mulberry32, randomGraph } from "./generators";

const componentCount = (ids: number[], edges: Edge[]) =>
  connectedComponents(fromAdjacency(buildAdjacency(ids, edges))).count;

describe("biconnectivity", () => {
  it("finds the karate club's only cut vertex and bridge (member 11 hangs off 0)", () => {
    const { ids, edges } = karateClub();
    const adj = buildAdjacency(ids, edges);
    expect([...articulationPoints(adj)]).toEqual([0]);
    expect(cutEdges(adj)).toEqual([[0, 11]]);
  });

  it("agrees with brute-force removal on 150 random graphs", () => {
    const rand = mulberry32(7);
    for (let trial = 0; trial < 150; trial++) {
      const n = 3 + Math.floor(rand() * 18);
      const { ids, edges } = randomGraph(n, 0.05 + rand() * 0.3, 1000 + trial);
      const base = componentCount(ids, edges);

      // v is a cut vertex iff it has edges and removing it increases the component count.
      const expectedCut = ids.filter((v) => {
        const incident = edges.some((e) => e.a === v || e.b === v);
        const rest = edges.filter((e) => e.a !== v && e.b !== v);
        return (
          incident &&
          componentCount(
            ids.filter((x) => x !== v),
            rest,
          ) > base
        );
      });
      const expectedBridges = edges
        .filter(
          (e) =>
            componentCount(
              ids,
              edges.filter((f) => f !== e),
            ) > base,
        )
        .map((e) => [Math.min(e.a, e.b), Math.max(e.a, e.b)])
        .sort((x, y) => x[0] - y[0] || x[1] - y[1]);

      const adj = buildAdjacency(ids, edges);
      expect([...articulationPoints(adj)].sort((a, b) => a - b)).toEqual(expectedCut);
      expect(cutEdges(adj)).toEqual(expectedBridges);
    }
  });

  it("handles a 200 000-node path without overflowing the call stack", () => {
    const n = 200_000;
    const ids = Array.from({ length: n }, (_, i) => i);
    const edges = ids.slice(1).map((i) => ({ a: i - 1, b: i }));
    const { cutVertices, bridges } = biconnectivity(fromAdjacency(buildAdjacency(ids, edges)));
    expect(cutVertices.reduce((s, x) => s + x, 0)).toBe(n - 2);
    expect(bridges).toHaveLength(n - 1);
  });
});

describe("connectedComponents", () => {
  it("counts isolated nodes as their own components", () => {
    expect(
      componentCount(
        [1, 2, 3, 4, 5],
        [
          { a: 1, b: 2 },
          { a: 3, b: 4 },
        ],
      ),
    ).toBe(3);
  });
});
