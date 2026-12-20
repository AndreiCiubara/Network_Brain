import { describe, expect, it } from "vitest";
import { buildAdjacency } from "../adjacency";
import { clusters } from "../analysis";
import { fromAdjacency } from "../csr";
import { karateClub, mulberry32, plantedPartition } from "../generators";
import { greedyModularity } from "./greedy";
import { louvain } from "./louvain";
import { modularity } from "./modularity";

const karate = () => {
  const { ids, edges, truth } = karateClub();
  return { g: fromAdjacency(buildAdjacency(ids, edges)), truth: truth as Map<number, number> };
};

/** Two partitions are equal up to renaming of the labels. */
function samePartition(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  const ab = new Map<number, number>();
  const ba = new Map<number, number>();
  for (let i = 0; i < a.length; i++) {
    if ((ab.get(a[i]) ?? b[i]) !== b[i] || (ba.get(b[i]) ?? a[i]) !== a[i]) return false;
    ab.set(a[i], b[i]);
    ba.set(b[i], a[i]);
  }
  return true;
}

describe("modularity", () => {
  it("matches networkx for the karate club's real two-faction split", () => {
    const { g, truth } = karate();
    expect(
      modularity(
        g,
        g.ids.map((id) => truth.get(id) as number),
      ),
    ).toBeCloseTo(0.3582347140039448, 12);
  });

  it("is 0 for everyone in one community", () => {
    const { g } = karate();
    expect(modularity(g, new Int32Array(g.n))).toBeCloseTo(0, 12);
  });
});

describe("louvain", () => {
  it("reaches the best known partition of the karate club (Q ≈ 0.4198, 4 communities)", () => {
    const { g } = karate();
    const result = louvain(g);
    expect(result.modularity).toBeCloseTo(0.4197896120973044, 6);
    expect(result.count).toBe(4);
    expect(result.modularity).toBeCloseTo(modularity(g, result.community), 12);
  });

  it("recovers a planted partition exactly", () => {
    const { ids, edges, truth } = plantedPartition([40, 35, 30, 30, 25, 20], 0.3, 0.01, 3);
    const g = fromAdjacency(buildAdjacency(ids, edges));
    const { community } = louvain(g);
    expect(
      samePartition(
        community,
        g.ids.map((id) => truth?.get(id) as number),
      ),
    ).toBe(true);
  });

  it("beats greedy CNM on average and is never much worse (60 random block models)", () => {
    // Both are heuristics, so neither wins every time: on 200 graphs Louvain is ahead on 90%,
    // by +0.011 on average, and at most 0.02 behind.
    const rand = mulberry32(11);
    const gains: number[] = [];
    for (let trial = 0; trial < 60; trial++) {
      const sizes = Array.from({ length: 2 + Math.floor(rand() * 5) }, () => 8 + Math.floor(rand() * 20));
      const { ids, edges } = plantedPartition(sizes, 0.2 + rand() * 0.3, 0.02 + rand() * 0.05, trial);
      const adj = buildAdjacency(ids, edges);
      const g = fromAdjacency(adj);
      const greedy = greedyModularity(adj);
      const qGreedy = modularity(
        g,
        g.ids.map((id) => greedy.get(id) ?? -1 - id),
      );
      gains.push(louvain(g).modularity - qGreedy);
    }
    expect(gains.reduce((a, b) => a + b) / gains.length).toBeGreaterThan(0.005);
    expect(Math.min(...gains)).toBeGreaterThan(-0.025);
  });

  it("is deterministic and handles graphs without edges", () => {
    const { g } = karate();
    expect(louvain(g).community).toEqual(louvain(g).community);
    const empty = louvain(fromAdjacency(buildAdjacency([1, 2, 3], [])));
    expect(empty).toMatchObject({ count: 3, modularity: 0 });
  });
});

describe("clusters", () => {
  it("numbers groups largest first and leaves isolated people out", () => {
    const { ids, edges } = plantedPartition([12, 30, 20], 0.5, 0.005, 5);
    const adj = buildAdjacency([...ids, 999], edges);
    const cl = clusters(adj);
    expect(cl.has(999)).toBe(false);
    const sizes = [0, 1, 2].map((k) => [...cl.values()].filter((c) => c === k).length);
    expect(sizes).toEqual([30, 20, 12]);
  });
});
