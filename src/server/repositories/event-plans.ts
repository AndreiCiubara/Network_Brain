import { and, asc, desc, eq } from "drizzle-orm";
import type { EventStatus, InviteeStatus } from "@/core/constants";
import type { DB } from "@/server/db";
import { eventInvitee, eventPlan } from "@/server/db/schema";
import { logInteraction } from "@/server/repositories/people";

export interface EventWithInvitees {
  id: number;
  title: string;
  date: string | null;
  status: EventStatus;
  note: string | null;
  invitees: { personId: number; status: InviteeStatus }[];
}

/** Upcoming and undated events first (soonest first), then past ones (most recent first). */
export function listEvents(db: DB): EventWithInvitees[] {
  const events = db.select().from(eventPlan).orderBy(desc(eventPlan.id)).all();
  const invitees = db.select().from(eventInvitee).orderBy(asc(eventInvitee.personId)).all();
  return events
    .map((e) => ({
      ...e,
      invitees: invitees.filter((i) => i.eventPlanId === e.id).map(({ personId, status }) => ({ personId, status })),
    }))
    .sort((a, b) => {
      const done = (e: EventWithInvitees) => (e.status === "done" ? 1 : 0);
      if (done(a) !== done(b)) return done(a) - done(b);
      if (done(a)) return (b.date ?? "").localeCompare(a.date ?? "");
      return (a.date ?? "9999").localeCompare(b.date ?? "9999") || b.id - a.id;
    });
}

export function createEvent(db: DB, input: { title: string; date?: string | null; note?: string | null }) {
  return db
    .insert(eventPlan)
    .values({
      title: input.title.trim(),
      date: input.date || null,
      note: input.note || null,
      status: input.date ? "planned" : "idea",
    })
    .returning()
    .get();
}

export function updateEvent(
  db: DB,
  id: number,
  patch: Partial<{ title: string; date: string | null; note: string | null; status: EventStatus }>,
) {
  if (Object.keys(patch).length) db.update(eventPlan).set(patch).where(eq(eventPlan.id, id)).run();
}

export function deleteEvent(db: DB, id: number) {
  db.delete(eventPlan).where(eq(eventPlan.id, id)).run();
}

export function setInvitee(db: DB, eventId: number, personIds: number[], status: InviteeStatus) {
  db.transaction((tx) => {
    for (const personId of new Set(personIds)) {
      tx.insert(eventInvitee)
        .values({ eventPlanId: eventId, personId, status })
        .onConflictDoUpdate({ target: [eventInvitee.eventPlanId, eventInvitee.personId], set: { status } })
        .run();
    }
  });
}

export function removeInvitee(db: DB, eventId: number, personId: number) {
  db.delete(eventInvitee)
    .where(and(eq(eventInvitee.eventPlanId, eventId), eq(eventInvitee.personId, personId)))
    .run();
}

/**
 * Marks an event done and logs one `event` interaction with everyone marked going.
 * Doing it twice doesn't log twice. Returns how many people were logged.
 */
export function completeEvent(db: DB, id: number, date: string): number {
  return db.transaction((tx) => {
    const e = tx.select().from(eventPlan).where(eq(eventPlan.id, id)).get();
    if (!e || e.status === "done") return 0;
    const going = tx
      .select({ personId: eventInvitee.personId })
      .from(eventInvitee)
      .where(and(eq(eventInvitee.eventPlanId, id), eq(eventInvitee.status, "going")))
      .all()
      .map((r) => r.personId);
    const when = e.date ?? date;
    tx.update(eventPlan).set({ status: "done", date: when }).where(eq(eventPlan.id, id)).run();
    if (going.length)
      logInteraction(tx as unknown as DB, { date: when, kind: "event", note: e.title, personIds: going });
    return going.length;
  });
}
