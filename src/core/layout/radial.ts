import type { Tier } from "@/core/constants";

/** Ring radius (graph units) per tier; untriaged people sit on the dim outer ring. */
export const RING_RADII: Record<"1" | "2" | "3" | "4" | "untriaged", number> = {
  "1": 90,
  "2": 170,
  "3": 250,
  "4": 330,
  untriaged: 430,
};

export const RINGS: { tier: Tier | null; radius: number }[] = [
  { tier: 1, radius: RING_RADII["1"] },
  { tier: 2, radius: RING_RADII["2"] },
  { tier: 3, radius: RING_RADII["3"] },
  { tier: 4, radius: RING_RADII["4"] },
  { tier: null, radius: RING_RADII.untriaged },
];

export function ringRadius(tier: Tier | null): number {
  return tier == null ? RING_RADII.untriaged : RING_RADII[String(tier) as "1"];
}

/** The ring nearest to a point — used to decide where a dragged node was dropped. */
export function nearestRing(x: number, y: number): { tier: Tier | null; radius: number } {
  const d = Math.hypot(x, y);
  return RINGS.reduce((best, r) => (Math.abs(r.radius - d) < Math.abs(best.radius - d) ? r : best));
}

export interface LayoutInput {
  id: number;
  tier: Tier | null;
  groupKey: string; // people sharing a key (primary circle) sit next to each other
  name: string;
}

/** Evenly spaces each ring's people by angle, grouped by primary circle so circles form arcs. */
export function radialPositions(people: LayoutInput[]): Map<number, { x: number; y: number }> {
  const byRing = new Map<Tier | null, LayoutInput[]>();
  for (const p of people) {
    if (!byRing.has(p.tier)) byRing.set(p.tier, []);
    byRing.get(p.tier)!.push(p);
  }
  const out = new Map<number, { x: number; y: number }>();
  for (const [tier, members] of byRing) {
    members.sort((a, b) => a.groupKey.localeCompare(b.groupKey) || a.name.localeCompare(b.name));
    const r = ringRadius(tier);
    // Offset each ring a little so nodes on neighbouring rings don't line up radially.
    const offset = -Math.PI / 2 + (tier ?? 5) * 0.37;
    members.forEach((p, i) => {
      const a = offset + (2 * Math.PI * i) / members.length;
      out.set(p.id, { x: r * Math.cos(a), y: r * Math.sin(a) });
    });
  }
  return out;
}
