# 3. Louvain instead of greedy modularity for communities

Status: accepted, December 2026

## Context

Clusters came from greedy CNM agglomeration. It is simple, but it merges one pair at a time (580 ms for 1,000 nodes) and often stops at a local optimum: on the karate club it misses the best known partition.

## Decision

Use Louvain with multi-level refinement as the default, and keep CNM as a selectable baseline (`clusters(adj, "greedy")`) and as the test oracle.

## Consequences

- 53× faster at personal-network size and 258× faster at 1,000 nodes.
- Higher modularity on average: optimal on the karate club, and matching or beating CNM on 180 of 200 random block models. On the rest it is at most 0.02 behind.
- Node order and strict improvement make it deterministic. Plain Louvain is usually randomised, so the order is fixed here on purpose to keep cluster colours stable between renders.
