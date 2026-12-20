// Builds the minimal context sent to Claude. Kept separate (and tested) because this is
// the privacy boundary: whatever these functions return is all that leaves the machine.

import type { Tier } from "@/core/constants";
import type { Adjacency } from "@/core/graph";
import { type InviteCandidate, suggestInvitees } from "@/core/invitees";
import { firstName } from "@/core/parsers/whatsapp";
import { daysBetween } from "@/core/scoring";
import type { CheckInContext, PseudonymousCandidate } from "@/server/integrations/claude";
import type { PersonDetail } from "@/server/repositories/people";

const CLOSENESS: Record<Tier, string> = {
  1: "close friend",
  2: "friend",
  3: "someone I've known for years but am not close to",
  4: "someone I'd like to get to know better",
};

export function closeness(tier: Tier | null, isFamily = false): string {
  const base = tier == null ? "acquaintance" : CLOSENESS[tier];
  return isFamily ? `${base} (family)` : base;
}

// Auto-generated notes ("WhatsApp · 3 messages") carry no meaning for a draft.
const AUTO_NOTE = /^WhatsApp · \d+ messages?$/;
const MAX_NOTE = 300;

export function checkInContext(detail: PersonDetail, today: Date, language: string): CheckInContext {
  const notes = detail.interactions
    .filter((i) => i.note && !AUTO_NOTE.test(i.note.trim()))
    .slice(0, 3)
    .map((i) => ({ date: i.date, kind: i.kind.replaceAll("_", " "), note: i.note!.trim().slice(0, MAX_NOTE) }));
  return {
    firstName: firstName(detail.person.displayName),
    closeness: closeness(detail.person.tier, detail.person.isFamily),
    daysSinceContact: detail.lastContact ? daysBetween(detail.lastContact, today) : null,
    recentNotes: notes,
    interests: detail.person.interests.slice(0, 10),
    language,
  };
}

/**
 * Up to `max` candidates for an event, pre-ranked by the local suggester so the prompt stays
 * small, then pseudonymised as p1, p2… The map turns Claude's refs back into person ids.
 */
export function pseudonymousCandidates(
  people: (InviteCandidate & { interests: string[]; isFamily?: boolean })[],
  adj: Adjacency,
  guestIds: number[],
  excludeIds: number[],
  today: Date,
  max = 40,
): { candidates: PseudonymousCandidate[]; refToId: Map<string, number> } {
  const byId = new Map(people.map((p) => [p.id, p]));
  const ranked = suggestInvitees(people, adj, guestIds, today, max, undefined, excludeIds);
  const refToId = new Map<string, number>();
  const candidates = ranked.map((s, i) => {
    const p = byId.get(s.id)!;
    const ref = `p${i + 1}`;
    refToId.set(ref, p.id);
    return {
      ref,
      closeness: closeness(p.tier, p.isFamily),
      circles: p.circles.map((c) => c.name),
      interests: p.interests.slice(0, 10),
      daysSinceContact: p.lastContact ? daysBetween(p.lastContact, today) : null,
      knowsGuests: guestIds.filter((g) => adj.get(p.id)?.has(g)).length,
    };
  });
  return { candidates, refToId };
}
