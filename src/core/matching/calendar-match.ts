// Matching calendar events to people. Pure and client-safe.
import type { InteractionKind } from "@/core/constants";
import type { GCalEvent } from "@/core/matching/google-types";
import { normalizeName } from "@/core/matching/name-match";

export interface CalendarPerson {
  id: number;
  names: string[]; // display name, full name, nickname, aliases
  emails: string[];
}

export interface CandidateMatch {
  googleEventId: string;
  date: string;
  title: string;
  personIds: number[];
}

/**
 * People an event involves: attendees whose email we know, plus names in the title
 * ("Coffee with Tudor"). Names match on whole words, ignoring case and accents; names
 * shorter than 3 letters are ignored. Cancelled events and events with nobody matched are dropped.
 */
export function matchCalendarEvents(events: GCalEvent[], people: CalendarPerson[]): CandidateMatch[] {
  const byEmail = new Map<string, number>();
  for (const p of people) for (const e of p.emails) byEmail.set(e.trim().toLowerCase(), p.id);
  const patterns = people.flatMap((p) =>
    p.names
      .map((n) => normalizeName(n))
      .filter((n) => n.length >= 3)
      .map((n) => ({ id: p.id, re: new RegExp(`(^|\\s)${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|\\s)`) })),
  );

  const out: CandidateMatch[] = [];
  for (const ev of events) {
    if (ev.status === "cancelled") continue;
    const date = ev.start?.date ?? ev.start?.dateTime?.slice(0, 10);
    if (!date) continue;
    const ids = new Set<number>();
    for (const a of ev.attendees ?? []) {
      if (a.self || a.responseStatus === "declined" || !a.email) continue;
      const id = byEmail.get(a.email.toLowerCase());
      if (id != null) ids.add(id);
    }
    const title = ev.summary ?? "";
    const normTitle = normalizeName(title);
    for (const { id, re } of patterns) if (re.test(normTitle)) ids.add(id);
    if (ids.size)
      out.push({ googleEventId: ev.id, date, title: title || "(no title)", personIds: [...ids].sort((a, b) => a - b) });
  }
  return out;
}

/** Suggested kind: one person → 1:1, several → group. */
export function suggestedKind(personIds: number[]): InteractionKind {
  return personIds.length === 1 ? "one_on_one" : "group";
}
