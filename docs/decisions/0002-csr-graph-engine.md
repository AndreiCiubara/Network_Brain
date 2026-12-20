# 2. Compressed sparse rows for the graph engine

Status: accepted, December 2026

## Context

Graph analysis ran on `Map<id, Map<id, strength>>`. It was easy to write, but every neighbour lookup hashed, every BFS allocated, and the recursive Tarjan overflowed the call stack on deep graphs. Betweenness for 1,000 people took over a second, which would make the graph view janky as the network grows.

## Decision

Convert once per analysis into an immutable CSR `Graph` (typed arrays: `offsets`, `targets`, `weights`, `strength`) with dense indices ordered by id. All algorithms take a `Graph`, and thin wrappers keep the old `Map`-based signatures for the UI.

## Consequences

- Betweenness is 6.4× faster and the inner loops allocate nothing.
- Deterministic ordering makes results stable across runs and easy to test exactly.
- Converting costs O(n + m), which is negligible next to any analysis.
- Callers work with indices internally and map back to ids with `byId`.
