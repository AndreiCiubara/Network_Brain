/**
 * Seeded random graphs and classic fixtures, for tests, benchmarks and the README visual.
 * Nothing here touches real data.
 */
import type { Edge } from "./adjacency";

/** mulberry32: tiny, fast, good-enough 32-bit PRNG. Same seed, same sequence. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface GeneratedGraph {
  ids: number[];
  edges: Edge[];
  /** Planted community of each id, when the generator has one. */
  truth?: Map<number, number>;
}

/**
 * Stochastic block model (planted partition): nodes in the same block are linked with
 * probability `pIn`, across blocks with `pOut`. Tie strengths are uniform on 1–3.
 */
export function plantedPartition(sizes: number[], pIn: number, pOut: number, seed = 1): GeneratedGraph {
  const rand = mulberry32(seed);
  const ids: number[] = [];
  const truth = new Map<number, number>();
  sizes.forEach((size, block) => {
    for (let k = 0; k < size; k++) {
      const id = ids.length + 1;
      ids.push(id);
      truth.set(id, block);
    }
  });
  const edges: Edge[] = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const p = truth.get(ids[i]) === truth.get(ids[j]) ? pIn : pOut;
      if (rand() < p) edges.push({ a: ids[i], b: ids[j], strength: 1 + Math.floor(rand() * 3) });
    }
  }
  return { ids, edges, truth };
}

/** Erdős–Rényi G(n, p) with unit strengths. */
export function randomGraph(n: number, p: number, seed = 1): GeneratedGraph {
  const rand = mulberry32(seed);
  const ids = Array.from({ length: n }, (_, i) => i + 1);
  const edges: Edge[] = [];
  for (let i = 1; i <= n; i++) for (let j = i + 1; j <= n; j++) if (rand() < p) edges.push({ a: i, b: j });
  return { ids, edges };
}

/**
 * Zachary's karate club (1977): 34 members, 78 friendships, the standard community-detection
 * benchmark. `truth` is the faction each member joined after the club split (0 = Mr. Hi).
 */
export function karateClub(): GeneratedGraph {
  const pairs =
    "0-1 0-2 0-3 0-4 0-5 0-6 0-7 0-8 0-10 0-11 0-12 0-13 0-17 0-19 0-21 0-31 1-2 1-3 1-7 1-13 1-17 " +
    "1-19 1-21 1-30 2-3 2-7 2-8 2-9 2-13 2-27 2-28 2-32 3-7 3-12 3-13 4-6 4-10 5-6 5-10 5-16 6-16 " +
    "8-30 8-32 8-33 9-33 13-33 14-32 14-33 15-32 15-33 18-32 18-33 19-33 20-32 20-33 22-32 22-33 " +
    "23-25 23-27 23-29 23-32 23-33 24-25 24-27 24-31 25-31 26-29 26-33 27-33 28-31 28-33 29-32 " +
    "29-33 30-32 30-33 31-32 31-33 32-33";
  const edges = pairs.split(" ").map((p) => {
    const [a, b] = p.split("-").map(Number);
    return { a, b };
  });
  const officer = new Set([9, 14, 15, 18, 20, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33]);
  const ids = Array.from({ length: 34 }, (_, i) => i);
  return { ids, edges, truth: new Map(ids.map((id) => [id, officer.has(id) ? 1 : 0])) };
}
