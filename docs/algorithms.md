# Graph algorithms

Everything here lives in `src/core/graph`, has no dependencies, and is deterministic: the same graph always gives the same output, so results can be cached, diffed and tested exactly.

## Representation

`fromAdjacency` turns the app's `Map<id, Map<id, strength>>` into an immutable `Graph` in compressed sparse row form. Nodes are dense indices `0..n-1`, ordered by ascending id. The neighbours of `i` are `targets[offsets[i] .. offsets[i+1])`, sorted, with matching `weights`. Each undirected edge is stored once from each end. Algorithms work on indices and typed arrays; `byId` maps results back to ids at the boundary.

## Betweenness centrality

**Question:** who sits on the shortest paths between other people? These are the brokers whose introductions connect otherwise separate groups.

**Method:** Brandes (2001). From every source, one shortest-path search counts the shortest paths σ to every node. A reverse sweep then accumulates dependencies δ(v) = Σ (σ(v)/σ(w))·(1 + δ(w)) over the successors w of v. Unweighted graphs use BFS. Weighted graphs use Dijkstra on a binary heap, with distance = 1 / strength, so stronger ties count as closer. Scores are normalised by (c−1)(c−2) over the c people in each connected component, which matches networkx.

**Cost:** O(nm) unweighted, O(nm log n) weighted, O(n + m) memory.

**Tests:** exact networkx values on Zachary's karate club (to 1e-12), both unweighted and weighted; an independent oracle that counts shortest paths with Floyd–Warshall, on 60 random graphs.

## Communities

**Question:** which groups of people form the circles in my life, as the data sees them?

**Method:** Louvain (Blondel et al., 2008). Phase one moves each node to the neighbouring community with the largest modularity gain, ΔQ ∝ k_i,in − Σ_tot · k_i / 2m, until no move helps. Phase two collapses each community into one weighted node and repeats on the smaller graph. A final refinement pass walks back down the levels and moves single nodes again, in the spirit of Rotta and Noack (2011), which recovers moves that early aggregation locked in. Nodes are visited in index order and a move must strictly improve Q, so the result is deterministic.

**Cost:** roughly O(m) per pass, with a handful of passes in practice.

**Tests:** reaches the best known partition of the karate club (Q = 0.4198, four communities). Recovers planted partitions exactly. On 60 random block models it averages a higher Q than greedy CNM (Clauset, Newman and Moore, 2004) and is never more than 0.025 behind. Q is computed independently and checked against networkx.

The previous implementation, greedy CNM, is kept in `community/greedy.ts` as the test baseline.

## Cut vertices and bridges

**Question:** who is the only link between me and a group of people, and which single friendships hold parts of the network together?

**Method:** Hopcroft–Tarjan (1973) in one depth-first search, tracking discovery time and low-link. A non-root node is a cut vertex if some child's low-link is at least its discovery time. A root is a cut vertex if it has more than one DFS child. An edge (u, v) is a bridge if low(v) > disc(u). The search is iterative, with an explicit stack and a per-node edge cursor.

**Cost:** O(n + m) time and memory, at any depth.

**Tests:** karate club (member 0 is the only cut vertex; 0–11 the only bridge); agreement with brute-force removal on 150 random graphs; a 200,000-node path, where the previous recursive version overflowed the call stack at 20,000.

## Layout

`forceLayout` is a deterministic force-directed layout in the spirit of ForceAtlas2 (Jacomy et al., 2014). It uses degree-weighted repulsion, linear attraction scaled by tie strength, gravity, and a cooling step limit. Optional groups seed each community around its own point and weaken attraction between groups. It is O(k·n²) and is meant for offline rendering, such as the README figure. The interactive views use d3-force through react-force-graph.

## Intro suggestions

For every pair of people who are not linked: 3 points per shared interest, 2 / log₂(circle size + 1) per shared circle (so a small shared circle counts for more than a big one), and 1 per mutual connection. Each suggestion keeps its reasons, so the UI can say why two people should meet. Results are capped per person, and dismissed pairs are skipped.

## References

- U. Brandes. _A faster algorithm for betweenness centrality._ Journal of Mathematical Sociology, 2001.
- V. D. Blondel, J.-L. Guillaume, R. Lambiotte, E. Lefebvre. _Fast unfolding of communities in large networks._ J. Stat. Mech., 2008.
- R. Rotta, A. Noack. _Multilevel local search algorithms for modularity clustering._ ACM JEA, 2011.
- A. Clauset, M. E. J. Newman, C. Moore. _Finding community structure in very large networks._ Phys. Rev. E, 2004.
- J. Hopcroft, R. Tarjan. _Algorithm 447: efficient algorithms for graph manipulation._ CACM, 1973.
- M. Jacomy, T. Venturini, S. Heymann, M. Bastian. _ForceAtlas2._ PLoS ONE, 2014.
- W. W. Zachary. _An information flow model for conflict and fission in small groups._ J. Anthropological Research, 1977.
