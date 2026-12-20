/**
 * Benchmarks for the graph engine: `npm run bench`.
 * Inputs are seeded stochastic block models, i.e. friend groups with sparse links between them.
 * Reports the median of repeated runs after a warm-up; numbers in docs/benchmarks.md.
 */
import {
  betweennessCentrality,
  biconnectivity,
  buildAdjacency,
  fromAdjacency,
  type Graph,
  louvain,
  plantedPartition,
} from "@/core/graph";

function graph(blocks: number, size: number, pIn: number, pOut: number): Graph {
  const { ids, edges } = plantedPartition(Array(blocks).fill(size), pIn, pOut, 1);
  return fromAdjacency(buildAdjacency(ids, edges));
}

function time(fn: () => unknown, budgetMs = 1500): number {
  fn(); // warm-up (JIT)
  const samples: number[] = [];
  const start = performance.now();
  while (samples.length < 5 || (performance.now() - start < budgetMs && samples.length < 200)) {
    const t = performance.now();
    fn();
    samples.push(performance.now() - t);
  }
  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length / 2)];
}

const fmt = (ms: number) =>
  ms < 1 ? `${(ms * 1000).toFixed(0)} µs` : ms < 1000 ? `${ms.toFixed(1)} ms` : `${(ms / 1000).toFixed(2)} s`;

const cases: [string, Graph][] = [
  ["150 nodes (a real personal network)", graph(6, 25, 0.3, 0.01)],
  ["1 000 nodes", graph(10, 100, 0.08, 0.002)],
  ["10 000 nodes", graph(40, 250, 0.03, 0.0002)],
];

console.log("| Graph | Edges | Betweenness (BFS) | Betweenness (weighted) | Louvain | Tarjan |");
console.log("|---|---:|---:|---:|---:|---:|");
for (const [name, g] of cases) {
  const small = g.n <= 1000;
  const row = [
    name,
    g.m.toLocaleString("en-US"),
    small ? fmt(time(() => betweennessCentrality(g))) : "—",
    small ? fmt(time(() => betweennessCentrality(g, { weighted: true }))) : "—",
    fmt(time(() => louvain(g))),
    fmt(time(() => biconnectivity(g))),
  ];
  console.log(`| ${row.join(" | ")} |`);
}
