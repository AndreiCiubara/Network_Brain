// Event planner: who to invite. Pure and client-safe.
import type { Tier } from "@/core/constants";
import type { Adjacency } from "@/core/graph";
import { pingPriority } from "@/core/health";
import { type Cadence, DEFAULT_CADENCE } from "@/core/scoring";

export interface InviteCandidate {
  id: number;
  displayName: string;
  tier: Tier | null;
  lastContact: string | null;
  circles: { id: number; name: string }[];
}

export interface InviteSuggestion {
  id: number;
  score: number;
  reasons: string[];
}

/** Base appeal per tier: close people and potentials first, acquaintances least. */
export const INVITE_TIER_BASE: Record<Tier, number> = { 1: 2, 2: 1.5, 3: 0.5, 4: 1.5 };

/**
 * Suggests invitees for an activity, picking greedily so the list stays mixed: after each
 * pick the rest are re-scored against everyone invited so far. A candidate gains for
 *  - being overdue (a good excuse to catch up),
 *  - knowing people already invited (they won't be alone),
 *  - bringing a circle that isn't represented yet.
 * Untriaged people, the group itself and anyone in `excludeIds` (e.g. declined) are never suggested.
 */
export function suggestInvitees(
  people: InviteCandidate[],
  adj: Adjacency,
  invitedIds: number[],
  today: Date,
  limit = 8,
  cadence: Cadence = DEFAULT_CADENCE,
  excludeIds: number[] = [],
): InviteSuggestion[] {
  const byId = new Map(people.map((p) => [p.id, p]));
  const invited = new Set(invitedIds);
  const excluded = new Set(excludeIds);
  const pool = people.filter((p) => p.tier != null && !invited.has(p.id) && !excluded.has(p.id));
  const out: InviteSuggestion[] = [];

  while (out.length < limit && pool.length) {
    const group = [...invited];
    const groupCircles = new Set(group.flatMap((id) => byId.get(id)?.circles.map((c) => c.id) ?? []));
    let best: InviteSuggestion | null = null;
    let bestIdx = -1;
    pool.forEach((p, idx) => {
      const reasons: string[] = [];
      let score = INVITE_TIER_BASE[p.tier!];

      const overdue = Math.min(pingPriority(p, today, cadence) / 8, 1);
      if (overdue > 0) {
        score += 3 * overdue;
        reasons.push(p.lastContact ? "overdue, a good excuse to catch up" : "never seen, a good excuse to meet");
      }

      const knows = group.filter((id) => adj.get(p.id)?.has(id));
      if (knows.length) {
        score += 1.5 * Math.min(knows.length, 3);
        reasons.push(
          `knows ${knows
            .slice(0, 3)
            .map((id) => byId.get(id)?.displayName)
            .join(", ")}`,
        );
      }

      const fresh = p.circles.filter((c) => !groupCircles.has(c.id));
      if (fresh.length && group.length) {
        score += 1;
        reasons.push(`brings in ${fresh.map((c) => c.name).join(", ")}`);
      }

      if (
        !best ||
        score > best.score + 1e-9 ||
        (Math.abs(score - best.score) < 1e-9 && p.displayName < byId.get(best.id)!.displayName)
      ) {
        best = { id: p.id, score, reasons };
        bestIdx = idx;
      }
    });
    if (!best) break;
    out.push(best);
    invited.add((best as InviteSuggestion).id);
    pool.splice(bestIdx, 1);
  }
  return out;
}
