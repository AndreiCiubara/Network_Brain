import type { Graph } from "./csr";
import { mulberry32 } from "./generators";

export interface LayoutOptions {
  iterations?: number;
  seed?: number;
  /** Optional group per node (e.g. Louvain communities): seeds positions and pulls groups apart. */
  groups?: ArrayLike<number>;
  /** Attraction multiplier for edges between different groups (default 0.2). */
  interGroupAttraction?: number;
  repulsion?: number;
  gravity?: number;
}

export interface Layout {
  /** Coordinates normalised to the unit square, centred, aspect ratio preserved. */
  x: Float64Array;
  y: Float64Array;
}

/**
 * Deterministic force-directed layout in the spirit of ForceAtlas2 (Jacomy et al., 2014):
 * degree-weighted repulsion between every pair, linear attraction along edges scaled by tie
 * strength, and gravity towards the centre, with a cooling step limit.
 *
 * O(iterations · n²): meant for offline rendering of a few hundred nodes (the README
 * figure); the app's interactive views use d3-force via react-force-graph instead.
 */
export function forceLayout(g: Graph, options: LayoutOptions = {}): Layout {
  const { iterations = 450, seed = 7, groups, interGroupAttraction = 0.2, repulsion = 0.012, gravity = 0.08 } = options;
  const { n, offsets, targets, weights } = g;
  const rand = mulberry32(seed);
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const mass = new Float64Array(n);
  for (let i = 0; i < n; i++) mass[i] = 1 + offsets[i + 1] - offsets[i];

  // Seed positions: each group starts around its own point on a circle.
  const groupCount = groups ? Math.max(...Array.from(groups)) + 1 : 1;
  for (let i = 0; i < n; i++) {
    const k = groups ? groups[i] : 0;
    const angle = (2 * Math.PI * k) / groupCount;
    const r = groupCount > 1 ? 1 : 0;
    const jitter = Math.sqrt(-2 * Math.log(1 - rand())) * 0.25;
    const theta = 2 * Math.PI * rand();
    x[i] = r * Math.cos(angle) + jitter * Math.cos(theta);
    y[i] = r * Math.sin(angle) + jitter * Math.sin(theta);
  }

  const fx = new Float64Array(n);
  const fy = new Float64Array(n);
  for (let it = 0; it < iterations; it++) {
    fx.fill(0);
    fy.fill(0);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = x[i] - x[j];
        const dy = y[i] - y[j];
        const f = (repulsion * mass[i] * mass[j]) / (dx * dx + dy * dy + 1e-4);
        fx[i] += dx * f;
        fy[i] += dy * f;
        fx[j] -= dx * f;
        fy[j] -= dy * f;
      }
    }
    for (let i = 0; i < n; i++) {
      for (let e = offsets[i]; e < offsets[i + 1]; e++) {
        const j = targets[e];
        if (j <= i) continue;
        const scale = groups && groups[i] !== groups[j] ? interGroupAttraction : 1;
        const k = weights[e] * scale;
        const dx = x[i] - x[j];
        const dy = y[i] - y[j];
        fx[i] -= dx * k;
        fy[i] -= dy * k;
        fx[j] += dx * k;
        fy[j] += dy * k;
      }
      fx[i] -= x[i] * gravity * mass[i];
      fy[i] -= y[i] * gravity * mass[i];
    }
    // Cooling: the largest allowed step shrinks linearly to a small floor.
    const limit = 0.1 * (1 - it / iterations) + 0.002;
    for (let i = 0; i < n; i++) {
      const sx = fx[i] / mass[i];
      const sy = fy[i] / mass[i];
      const len = Math.hypot(sx, sy);
      const step = len > limit ? limit / len : 1;
      x[i] += sx * step;
      y[i] += sy * step;
    }
  }
  return normalise(x, y);
}

function normalise(x: Float64Array, y: Float64Array): Layout {
  if (x.length === 0) return { x, y };
  const minX = Math.min(...x);
  const maxX = Math.max(...x);
  const minY = Math.min(...y);
  const maxY = Math.max(...y);
  const span = Math.max(maxX - minX, maxY - minY) || 1;
  const ox = (1 - (maxX - minX) / span) / 2;
  const oy = (1 - (maxY - minY) / span) / 2;
  for (let i = 0; i < x.length; i++) {
    x[i] = ox + (x[i] - minX) / span;
    y[i] = oy + (y[i] - minY) / span;
  }
  return { x, y };
}
