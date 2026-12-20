// Calendar → interactions, always via a confirmation queue (never auto-committed).
import { and, asc, eq, inArray } from "drizzle-orm";
import type { InteractionKind } from "@/core/constants";
import type { DB } from "@/server/db";
import { type CalendarCandidate, calendarCandidate, contactHandle, person, setting } from "@/server/db/schema";
import { type Fetch, listCalendarEvents } from "@/server/integrations/google";
import { aliasesFrom, logInteraction } from "@/server/repositories/people";

export {
  type CalendarPerson,
  type CandidateMatch,
  matchCalendarEvents,
  suggestedKind,
} from "@/core/matching/calendar-match";

import { type CalendarPerson, type CandidateMatch, matchCalendarEvents } from "@/core/matching/calendar-match";

function calendarPeople(db: DB): CalendarPerson[] {
  const people = db
    .select()
    .from(person)
    .all()
    .filter((p) => !p.archivedAt);
  const emails = db.select().from(contactHandle).where(eq(contactHandle.kind, "email")).all();
  return people.map((p) => ({
    id: p.id,
    names: [p.displayName, p.fullName, p.nickname, ...aliasesFrom(p.description)].filter((n): n is string => !!n),
    emails: emails.filter((e) => e.personId === p.id).map((e) => e.value),
  }));
}

/** Adds new matches to the queue. Events already queued (or decided) are skipped. Returns how many were added. */
export function queueCandidates(db: DB, matches: CandidateMatch[]): number {
  let added = 0;
  for (const m of matches) added += db.insert(calendarCandidate).values(m).onConflictDoNothing().run().changes;
  return added;
}

export function pendingCandidates(db: DB): CalendarCandidate[] {
  return db
    .select()
    .from(calendarCandidate)
    .where(eq(calendarCandidate.status, "pending"))
    .orderBy(asc(calendarCandidate.date))
    .all();
}

export function acceptCandidate(db: DB, id: number, kind: InteractionKind, personIds: number[]) {
  db.transaction((tx) => {
    const c = tx
      .select()
      .from(calendarCandidate)
      .where(and(eq(calendarCandidate.id, id), eq(calendarCandidate.status, "pending")))
      .get();
    if (!c || personIds.length === 0) return;
    logInteraction(tx as unknown as DB, { date: c.date, kind, note: c.title, personIds, source: "calendar" });
    tx.update(calendarCandidate).set({ status: "accepted" }).where(eq(calendarCandidate.id, id)).run();
  });
}

export function rejectCandidates(db: DB, ids: number[]) {
  if (ids.length)
    db.update(calendarCandidate).set({ status: "rejected" }).where(inArray(calendarCandidate.id, ids)).run();
}

const SYNC_KEY = "calendar_last_sync";
const FIRST_SYNC_DAYS = 60;

export function lastCalendarSync(db: DB): string | null {
  return (db.select().from(setting).where(eq(setting.key, SYNC_KEY)).get()?.value as string | undefined) ?? null;
}

/** Pulls past events since the last sync (first time: 60 days) and queues the ones that involve people. */
export async function syncCalendar(db: DB, fetchImpl: Fetch = fetch, now: Date = new Date()) {
  const last = lastCalendarSync(db);
  const from = last ? new Date(last) : new Date(now.getTime() - FIRST_SYNC_DAYS * 86_400_000);
  // Re-read a day of overlap so events edited after the last sync aren't missed (the queue dedupes).
  from.setDate(from.getDate() - 1);
  const events = await listCalendarEvents(db, from, now, fetchImpl);
  const added = queueCandidates(db, matchCalendarEvents(events, calendarPeople(db)));
  const value = now.toISOString();
  db.insert(setting).values({ key: SYNC_KEY, value }).onConflictDoUpdate({ target: setting.key, set: { value } }).run();
  return { scanned: events.length, added };
}
