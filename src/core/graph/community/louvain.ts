import type { Graph } from "../csr";
import { modularity } from "./modularity";

export interface LouvainResult {
  /** Community index per node, numbered 0..count-1 in order of first appearance. */
  community: Int32Array;
  count: number;
  modularity: number;
  /** Number of communities after each aggregation level, finest first. */
  levels: number[];
}

/**
 * Community detection by the Louvain method (Blondel et al., 2008).
 *
 * Phase 1 moves each node to the neighbouring community with the largest modularity gain
 *   ΔQ ∝ k_i,in − Σ_tot · k_i / 2m
 * until no move helps; phase 2 collapses every community into a single weighted node and
 * repeats on the smaller graph. A final refinement pass walks back down the levels. Nodes are visited in index order, neighbours in ascending
 * order, and a move must strictly improve modularity, so results are deterministic.
 *
 * Roughly O(m) per pass and a handful of passes in practice: ~40 ms for 10 000 nodes and
 * 47 000 edges (docs/benchmarks.md).
 */
export function louvain(g: Graph, { maxLevels = 32, minGain = 1e-12, refine = true } = {}): LouvainResult {
  const m2 = g.totalStrength;
  const assignment = new Int32Array(g.n);
  for (let i = 0; i < g.n; i++) assignment[i] = i;
  if (m2 === 0) return { community: assignment, count: g.n, modularity: 0, levels: [] };

  let level: LevelGraph = {
    n: g.n,
    offsets: g.offsets,
    targets: g.targets,
    weights: g.weights,
    selfLoops: new Float64Array(g.n),
    strength: g.strength,
  };
  const levels: number[] = [];
  const hierarchy: LevelGraph[] = [level];
  const maps: Int32Array[] = []; // node at level l -> node at level l + 1

  for (let depth = 0; depth < maxLevels; depth++) {
    const local = moveNodes(level, m2, minGain);
    const { count, relabeled } = relabel(local);
    if (count === level.n) break; // nothing merged: converged
    levels.push(count);
    maps.push(relabeled);
    level = aggregate(level, relabeled, count);
    hierarchy.push(level);
  }

  // Multi-level refinement (Rotta & Noack, 2011): walk back down the hierarchy, projecting
  // the partition onto each finer level and letting single nodes move again. Each pass can
  // only raise modularity, and it fixes nodes that were merged too early.
  let partition: Int32Array = new Int32Array(hierarchy[hierarchy.length - 1].n);
  for (let c = 0; c < partition.length; c++) partition[c] = c;
  for (let l = maps.length - 1; l >= 0; l--) {
    const finer = new Int32Array(hierarchy[l].n);
    for (let i = 0; i < finer.length; i++) finer[i] = partition[maps[l][i]];
    partition = refine ? moveNodes(hierarchy[l], m2, minGain, finer) : finer;
  }
  for (let i = 0; i < g.n; i++) assignment[i] = partition[i];

  const { count, relabeled } = relabel(assignment);
  return { community: relabeled, count, modularity: modularity(g, relabeled), levels };
}

interface LevelGraph {
  n: number;
  offsets: Int32Array;
  targets: Int32Array;
  weights: Float64Array;
  /** A_ii: internal weight already collapsed into the node, counted from both ends. */
  selfLoops: Float64Array;
  /** k_i: weighted degree including self-loops. */
  strength: Float64Array;
}

/** Local moving phase. Starts from singletons, or from `initial` when refining. */
function moveNodes(lg: LevelGraph, m2: number, minGain: number, initial?: Int32Array): Int32Array {
  const { n, offsets, targets, weights, strength } = lg;
  const comm = new Int32Array(n);
  const tot = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    comm[i] = initial ? initial[i] : i;
    tot[comm[i]] += strength[i];
  }
  // Scratch: weight from the current node to each neighbouring community.
  const linkWeight = new Float64Array(n);
  const touched = new Int32Array(n);

  let moved = true;
  while (moved) {
    moved = false;
    for (let i = 0; i < n; i++) {
      const own = comm[i];
      const ki = strength[i];
      let nTouched = 0;
      linkWeight[own] = 0;
      touched[nTouched++] = own;
      for (let e = offsets[i]; e < offsets[i + 1]; e++) {
        const j = targets[e];
        if (j === i) continue;
        const c = comm[j];
        if (linkWeight[c] === 0 && c !== own) touched[nTouched++] = c;
        linkWeight[c] += weights[e];
      }

      tot[own] -= ki;
      let best = own;
      let bestGain = linkWeight[own] - (tot[own] * ki) / m2;
      for (let t = 0; t < nTouched; t++) {
        const c = touched[t];
        const gain = linkWeight[c] - (tot[c] * ki) / m2;
        if (gain > bestGain + minGain) {
          best = c;
          bestGain = gain;
        }
      }
      tot[best] += ki;
      if (best !== own) {
        comm[i] = best;
        moved = true;
      }
      for (let t = 0; t < nTouched; t++) linkWeight[touched[t]] = 0;
    }
  }
  return comm;
}

/** Renumber labels 0..count-1 in order of first appearance. */
function relabel(labels: Int32Array): { count: number; relabeled: Int32Array } {
  const map = new Map<number, number>();
  const relabeled = new Int32Array(labels.length);
  for (let i = 0; i < labels.length; i++) {
    let c = map.get(labels[i]);
    if (c === undefined) {
      c = map.size;
      map.set(labels[i], c);
    }
    relabeled[i] = c;
  }
  return { count: map.size, relabeled };
}

/** Collapse each community into one node; internal weight becomes a self-loop. */
function aggregate(lg: LevelGraph, comm: Int32Array, count: number): LevelGraph {
  const rows: Map<number, number>[] = Array.from({ length: count }, () => new Map());
  const selfLoops = new Float64Array(count);
  const strength = new Float64Array(count);
  for (let i = 0; i < lg.n; i++) {
    const ci = comm[i];
    selfLoops[ci] += lg.selfLoops[i];
    strength[ci] += lg.strength[i];
    for (let e = lg.offsets[i]; e < lg.offsets[i + 1]; e++) {
      const cj = comm[lg.targets[e]];
      if (cj === ci) selfLoops[ci] += lg.weights[e];
      else rows[ci].set(cj, (rows[ci].get(cj) ?? 0) + lg.weights[e]);
    }
  }
  const offsets = new Int32Array(count + 1);
  for (let c = 0; c < count; c++) offsets[c + 1] = offsets[c] + rows[c].size;
  const targets = new Int32Array(offsets[count]);
  const weights = new Float64Array(offsets[count]);
  for (let c = 0; c < count; c++) {
    let k = offsets[c];
    for (const [d, w] of [...rows[c]].sort((x, y) => x[0] - y[0])) {
      targets[k] = d;
      weights[k++] = w;
    }
  }
  return { n: count, offsets, targets, weights, selfLoops, strength };
}
