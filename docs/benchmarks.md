# Benchmarks

`npm run bench` runs `scripts/bench.ts`. Inputs are seeded stochastic block models: groups of friends with dense ties inside and sparse ties between, which is the shape of a real personal network. Each measurement is the median of repeated runs after one warm-up run, with a 1.5 s budget per cell.

## Current engine

Node 22.23, Intel Xeon @ 2.10 GHz, 4 vCPU (shared cloud VM; expect ±30 % between runs).

| Graph                                                   |  Edges | Betweenness (BFS) | Betweenness (weighted) | Louvain | Cut vertices + bridges |
| ------------------------------------------------------- | -----: | ----------------: | ---------------------: | ------: | ---------------------: |
| 150 nodes: 6 groups of 25, p_in 0.3, p_out 0.01         |    667 |            3.6 ms |                 6.5 ms |  121 µs |                  11 µs |
| 1,000 nodes: 10 groups of 100, p_in 0.08, p_out 0.002   |  4,755 |            162 ms |                 344 ms |  2.1 ms |                  81 µs |
| 10,000 nodes: 40 groups of 250, p_in 0.03, p_out 0.0002 | 47,565 |                 — |                      — | 41.8 ms |                 1.0 ms |

Betweenness is O(nm), so it is skipped at 10,000 nodes. A personal network sits in the first row.

## Against the previous implementation

Measured once on the same machine, against `lib/graph.ts` at commit `a719370` (nested `Map`s, greedy CNM, recursive Tarjan):

| Operation                   | Graph            |         Before |   After | Speed-up |
| --------------------------- | ---------------- | -------------: | ------: | -------: |
| Betweenness                 | 150 nodes        |        17.8 ms |  2.8 ms |     6.4× |
| Betweenness                 | 1,000 nodes      |       1,134 ms |  178 ms |     6.4× |
| Communities (CNM → Louvain) | 150 nodes        |         8.9 ms | 0.17 ms |      53× |
| Communities (CNM → Louvain) | 1,000 nodes      |         580 ms | 2.25 ms |     258× |
| Cut vertices                | 20,000-node path | stack overflow |  1.3 ms |        — |

The betweenness gain comes from the data layout: typed arrays instead of nested `Map`s, and no allocation inside the per-source loop. The community gain is algorithmic: CNM merges pairs one at a time, Louvain moves nodes locally and then aggregates.

Louvain also finds better partitions. Over 200 seeded block models it matched or beat CNM's modularity on 180, with a median gain of +0.0085 and a worst case of −0.0196.
