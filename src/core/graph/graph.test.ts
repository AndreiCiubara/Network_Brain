import { describe, expect, it } from "vitest";
import {
  articulationPoints,
  betweenness,
  buildAdjacency,
  clusters,
  type Edge,
  findBridges,
  introSuggestions,
  pairKey,
} from "@/core/graph";

const e = (a: number, b: number, strength?: number): Edge => ({ a, b, strength });

// Two triangles {1,2,3} and {5,6,7} joined through 4: 3–4–5. Person 8 has no edges.
const ids = [1, 2, 3, 4, 5, 6, 7, 8];
const barbell = buildAdjacency(ids, [e(1, 2), e(2, 3), e(1, 3), e(3, 4), e(4, 5), e(5, 6), e(6, 7), e(5, 7)]);

describe("buildAdjacency", () => {
  it("is symmetric and ignores self-loops and unknown ids", () => {
    const adj = buildAdjacency([1, 2], [e(1, 2, 3), e(1, 1), e(1, 99)]);
    expect(adj.get(1)!.get(2)).toBe(3);
    expect(adj.get(2)!.get(1)).toBe(3);
    expect(adj.get(1)!.size).toBe(1);
  });
});

describe("betweenness", () => {
  it("matches the textbook values on a path", () => {
    const path = buildAdjacency([1, 2, 3], [e(1, 2), e(2, 3)]);
    const bc = betweenness(path);
    expect(bc.get(2)).toBe(1); // every 1↔3 path goes through 2
    expect(bc.get(1)).toBe(0);
  });

  it("ranks the barbell's middle highest and ignores isolated people", () => {
    const bc = betweenness(barbell);
    // 4 sits on all 9 paths between the triangles' 3×3 pairs; 7 connected nodes → norm 15.
    expect(bc.get(4)).toBeCloseTo(9 / 15);
    expect(bc.get(3)).toBeCloseTo(bc.get(5)!);
    expect(bc.get(3)!).toBeGreaterThan(bc.get(1)!);
    expect(bc.get(8)).toBe(0);
  });

  it("splits credit between equal shortest paths", () => {
    const square = buildAdjacency([1, 2, 3, 4], [e(1, 2), e(2, 3), e(3, 4), e(4, 1)]);
    const bc = betweenness(square);
    expect(bc.get(1)).toBeCloseTo(bc.get(2)!); // symmetric
    expect(bc.get(1)).toBeCloseTo(0.5 / 3);
  });
});

describe("clusters", () => {
  it("separates the two triangles and is deterministic", () => {
    const cl = clusters(barbell);
    expect(cl.get(1)).toBe(cl.get(2));
    expect(cl.get(2)).toBe(cl.get(3));
    expect(cl.get(5)).toBe(cl.get(6));
    expect(cl.get(6)).toBe(cl.get(7));
    expect(cl.get(1)).not.toBe(cl.get(6));
    expect(cl.has(8)).toBe(false);
    expect(clusters(barbell)).toEqual(cl);
  });

  it("keeps two friend groups apart when one person links them", () => {
    const clique = (ids: number[]) => ids.flatMap((a, i) => ids.slice(i + 1).map((b) => e(a, b)));
    const adj = buildAdjacency(
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      [...clique([1, 2, 3, 4, 5]), ...clique([6, 7, 8, 9, 10]), e(5, 6)],
    );
    const cl = clusters(adj);
    expect(new Set([1, 2, 3, 4, 5].map((n) => cl.get(n))).size).toBe(1);
    expect(new Set([6, 7, 8, 9, 10].map((n) => cl.get(n))).size).toBe(1);
    expect(cl.get(1)).not.toBe(cl.get(10));
    expect(
      findBridges(adj)
        .map((b) => b.id)
        .sort(),
    ).toEqual([5, 6]);
  });

  it("numbers clusters largest first", () => {
    const adj = buildAdjacency([1, 2, 3, 4, 5], [e(1, 2), e(3, 4), e(4, 5), e(3, 5)]);
    const cl = clusters(adj);
    expect(cl.get(3)).toBe(0);
    expect(cl.get(1)).toBe(1);
  });
});

describe("articulationPoints", () => {
  it("finds the people holding groups together", () => {
    expect([...articulationPoints(barbell)].sort()).toEqual([3, 4, 5]);
    const cycle = buildAdjacency([1, 2, 3], [e(1, 2), e(2, 3), e(3, 1)]);
    expect(articulationPoints(cycle).size).toBe(0);
  });
});

describe("findBridges", () => {
  it("lists connectors between clusters, most central first", () => {
    const bridges = findBridges(barbell);
    expect(bridges[0]).toMatchObject({ id: 4, cutVertex: true });
    expect(bridges.map((b) => b.id)).toContain(3);
    expect(bridges.map((b) => b.id)).not.toContain(1); // betweenness 0
    expect(bridges[0].clustersLinked).toBeGreaterThanOrEqual(2);
  });

  it("returns nothing for a graph without edges", () => {
    expect(findBridges(buildAdjacency([1, 2], []))).toEqual([]);
  });
});

describe("introSuggestions", () => {
  const chess = { id: 10, name: "Chess" };
  const bemacs = { id: 20, name: "BEMACS" };
  const people = [
    { id: 1, displayName: "Ana", circles: [chess], interests: ["Climbing", "jazz"] },
    { id: 2, displayName: "Bo", circles: [bemacs], interests: ["climbing ", "Jazz"] },
    { id: 3, displayName: "Cy", circles: [chess, bemacs], interests: [] },
    { id: 4, displayName: "Di", circles: [bemacs], interests: [] },
    { id: 5, displayName: "Ed", circles: [], interests: ["sailing"] },
  ];

  it("ranks shared interests above shared circles and explains why", () => {
    const adj = buildAdjacency([1, 2, 3, 4, 5], []);
    const out = introSuggestions(people, adj);
    expect(out[0]).toMatchObject({ a: 1, b: 2 });
    expect(out[0].reasons[0]).toBe("both into climbing, jazz");
    expect(out.some((s) => s.a === 5 || s.b === 5)).toBe(false); // shares nothing
    // smaller circle (Chess, 2 people) beats the larger one (BEMACS, 3)
    const ana_cy = out.find((s) => s.a === 1 && s.b === 3)!;
    const bo_cy = out.find((s) => s.a === 2 && s.b === 3)!;
    expect(ana_cy.score).toBeGreaterThan(bo_cy.score);
  });

  it("skips connected and dismissed pairs, and counts mutual connections", () => {
    const adj = buildAdjacency([1, 2, 3, 4, 5], [e(1, 2), e(3, 5), e(4, 5)]);
    const out = introSuggestions(people, adj, new Set([pairKey(3, 2)]));
    expect(out.find((s) => s.a === 1 && s.b === 2)).toBeUndefined();
    expect(out.find((s) => s.a === 2 && s.b === 3)).toBeUndefined();
    expect(out.find((s) => s.a === 3 && s.b === 4)!.reasons).toContain("1 mutual: Ed");
  });

  it("caps suggestions per person", () => {
    const many = Array.from({ length: 8 }, (_, i) => ({
      id: i + 1,
      displayName: `P${i}`,
      circles: [chess],
      interests: [],
    }));
    const out = introSuggestions(
      many,
      buildAdjacency(
        many.map((p) => p.id),
        [],
      ),
      new Set(),
      50,
      2,
    );
    const counts = new Map<number, number>();
    for (const s of out) for (const id of [s.a, s.b]) counts.set(id, (counts.get(id) ?? 0) + 1);
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(2);
  });
});
