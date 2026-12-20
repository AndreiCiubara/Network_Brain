import { describe, expect, it } from "vitest";
import { buildAdjacency } from "./adjacency";
import { louvain } from "./community/louvain";
import { fromAdjacency } from "./csr";
import { plantedPartition } from "./generators";
import { forceLayout } from "./layout";

describe("forceLayout", () => {
  const { ids, edges } = plantedPartition([25, 25, 20], 0.3, 0.01, 9);
  const g = fromAdjacency(buildAdjacency(ids, edges));
  const groups = louvain(g).community;

  it("is deterministic and stays inside the unit square", () => {
    const a = forceLayout(g, { groups, iterations: 120 });
    const b = forceLayout(g, { groups, iterations: 120 });
    expect(a.x).toEqual(b.x);
    for (let i = 0; i < g.n; i++) {
      expect(a.x[i]).toBeGreaterThanOrEqual(0);
      expect(a.x[i]).toBeLessThanOrEqual(1);
      expect(a.y[i]).toBeGreaterThanOrEqual(0);
      expect(a.y[i]).toBeLessThanOrEqual(1);
    }
  });

  it("places linked people closer together than unlinked ones", () => {
    const { x, y } = forceLayout(g, { groups, iterations: 200 });
    const dist = (i: number, j: number) => Math.hypot(x[i] - x[j], y[i] - y[j]);
    let linked = 0;
    let linkedCount = 0;
    for (let i = 0; i < g.n; i++)
      for (let e = g.offsets[i]; e < g.offsets[i + 1]; e++) {
        linked += dist(i, g.targets[e]);
        linkedCount++;
      }
    let all = 0;
    for (let i = 0; i < g.n; i++) for (let j = i + 1; j < g.n; j++) all += dist(i, j);
    expect(linked / linkedCount).toBeLessThan((0.6 * all) / ((g.n * (g.n - 1)) / 2));
  });
});
