import type { InteractionKind, Tier } from "@/core/constants";

export type Cadence = Record<Tier, number>;

/** Days between contacts per tier. Also the half-life used for score decay. */
export const DEFAULT_CADENCE: Cadence = { 1: 14, 2: 30, 3: 90, 4: 60 };

/** Half-life used for untriaged people, who have no cadence target. */
export const UNTRIAGED_HALF_LIFE = 90;

export const INTERACTION_POINTS: Record<InteractionKind, number> = {
  one_on_one: 25,
  call: 15,
  event: 12,
  group: 10,
  message: 4,
  other: 5,
};

export type Status = "healthy" | "overdue" | "at_risk";

export interface ScoredInteraction {
  date: string; // YYYY-MM-DD
  kind: InteractionKind;
}

const DAY_MS = 86_400_000;

/** Whole days from `date` (YYYY-MM-DD) to `today`, in UTC so DST never shifts the result. */
export function daysBetween(date: string, today: Date): number {
  const [y, m, d] = date.split("-").map(Number);
  const from = Date.UTC(y, m - 1, d);
  const to = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((to - from) / DAY_MS);
}

export function halfLifeFor(tier: Tier | null, cadence: Cadence = DEFAULT_CADENCE): number {
  return tier == null ? UNTRIAGED_HALF_LIFE : cadence[tier];
}

/** 0–100. Each interaction's points halve every `halfLife` days. */
export function strengthScore(
  interactions: ScoredInteraction[],
  tier: Tier | null,
  today: Date = new Date(),
  cadence: Cadence = DEFAULT_CADENCE,
): number {
  const halfLife = halfLifeFor(tier, cadence);
  let total = 0;
  for (const i of interactions) {
    // Future-dated interactions count at full value rather than growing.
    const age = Math.max(0, daysBetween(i.date, today));
    total += INTERACTION_POINTS[i.kind] * Math.pow(0.5, age / halfLife);
  }
  return Math.min(100, total);
}

export function lastContact(interactions: ScoredInteraction[]): string | null {
  let latest: string | null = null;
  for (const i of interactions) if (latest == null || i.date > latest) latest = i.date;
  return latest;
}

/**
 * Never-contacted people are `at_risk` only for tier 1–2; for tier 3–4 and
 * untriaged there is no "days since" to compare, so they stay `healthy`.
 * Untriaged people with contact history are also `healthy` — no target to miss.
 */
export function status(
  last: string | null,
  tier: Tier | null,
  today: Date = new Date(),
  cadence: Cadence = DEFAULT_CADENCE,
): Status {
  if (tier == null) return "healthy";
  if (last == null) return tier <= 2 ? "at_risk" : "healthy";
  const days = daysBetween(last, today);
  const target = cadence[tier];
  if (days > 2 * target) return "at_risk";
  if (days > target) return "overdue";
  return "healthy";
}

export function nodeOpacity(score: number): number {
  return 0.35 + 0.65 * (Math.max(0, Math.min(100, score)) / 100);
}
