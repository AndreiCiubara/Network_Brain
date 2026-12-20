import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { type Cadence, lastContact, type Status, status, strengthScore } from "@/core/scoring";
import type { DB } from "@/server/db";
import {
  type Circle,
  type ContactHandle,
  circle,
  contactHandle,
  type HandleKind,
  type InteractionKind,
  type InteractionSource,
  interaction,
  interactionParticipant,
  type Person,
  person,
  personCircle,
  type Tier,
  tierChangeLog,
} from "@/server/db/schema";
import { type PersonRelationship, relationshipsFor } from "@/server/repositories/relationships";
import { getCadence } from "@/server/repositories/settings";

export { CIRCLE_PALETTE, NO_CIRCLE_COLOR } from "@/core/constants";

import { CIRCLE_PALETTE } from "@/core/constants";

export interface CircleRef {
  id: number;
  name: string;
  color: string;
}

export interface PersonSummary {
  id: number;
  displayName: string;
  fullName: string | null;
  nickname: string | null;
  tier: Tier | null;
  gender: Person["gender"];
  isFamily: boolean;
  isPromotionCandidate: boolean;
  description: string | null;
  birthday: string | null;
  interests: string[];
  circles: CircleRef[]; // primary (oldest circle) first
  score: number;
  status: Status;
  lastContact: string | null;
  lastOneOnOne: string | null;
  interactionCount: number;
  /** Best number for WhatsApp: primary whatsapp, then any whatsapp, then primary/any phone. */
  waPhone: string | null;
  email: string | null;
  /** Other names this person goes by, e.g. the original seed label ("Tudor varu") — used for import matching. */
  aliases: string[];
}

export interface PersonDetail {
  person: Person;
  circles: CircleRef[];
  handles: ContactHandle[];
  interactions: { id: number; date: string; kind: InteractionKind; note: string | null; with: string[] }[];
  relationships: PersonRelationship[];
  tierLog: { fromTier: Tier | null; toTier: Tier | null; changedAt: string; reason: string | null }[];
  score: number;
  status: Status;
  lastContact: string | null;
}

const touch = () => ({ updatedAt: new Date().toISOString() });

// ---------- circles ----------

export function listCircles(db: DB): Circle[] {
  return db.select().from(circle).orderBy(asc(circle.name)).all();
}

/** Find a circle by case-insensitive name, creating it with the next palette color. */
export function ensureCircle(db: DB, rawName: string): Circle {
  const name = rawName.trim();
  if (!name) throw new Error("Circle name is required");
  const existing = db.select().from(circle).where(sql`lower(${circle.name}) = lower(${name})`).get();
  if (existing) return existing;
  const count = db.select({ n: sql<number>`count(*)` }).from(circle).get()!.n;
  return db
    .insert(circle)
    .values({ name, color: CIRCLE_PALETTE[count % CIRCLE_PALETTE.length] })
    .returning()
    .get();
}

export function addPersonToCircle(db: DB, personId: number, circleName: string): Circle {
  const c = ensureCircle(db, circleName);
  db.insert(personCircle).values({ personId, circleId: c.id }).onConflictDoNothing().run();
  return c;
}

export function removePersonFromCircle(db: DB, personId: number, circleId: number) {
  db.delete(personCircle)
    .where(and(eq(personCircle.personId, personId), eq(personCircle.circleId, circleId)))
    .run();
}

export function bulkEditCircle(db: DB, personIds: number[], circleName: string, op: "add" | "remove") {
  db.transaction((tx) => {
    const c =
      op === "add" ? ensureCircle(tx as unknown as DB, circleName) : findCircle(tx as unknown as DB, circleName);
    if (!c) return;
    for (const id of personIds) {
      if (op === "add") tx.insert(personCircle).values({ personId: id, circleId: c.id }).onConflictDoNothing().run();
      else
        tx.delete(personCircle)
          .where(and(eq(personCircle.personId, id), eq(personCircle.circleId, c.id)))
          .run();
    }
  });
}

function findCircle(db: DB, name: string) {
  return db.select().from(circle).where(sql`lower(${circle.name}) = lower(${name.trim()})`).get();
}

function circlesByPerson(db: DB, personIds?: number[]): Map<number, CircleRef[]> {
  const rows = db
    .select({ personId: personCircle.personId, id: circle.id, name: circle.name, color: circle.color })
    .from(personCircle)
    .innerJoin(circle, eq(circle.id, personCircle.circleId))
    .where(personIds ? inArray(personCircle.personId, personIds) : undefined)
    .orderBy(asc(circle.id))
    .all();
  const map = new Map<number, CircleRef[]>();
  for (const { personId, ...c } of rows) {
    if (!map.has(personId)) map.set(personId, []);
    map.get(personId)!.push(c);
  }
  return map;
}

function bestHandles(db: DB): Map<number, { wa: string | null; email: string | null }> {
  const rows = db
    .select()
    .from(contactHandle)
    .where(inArray(contactHandle.kind, ["whatsapp", "phone", "email"]))
    .all();
  // Lower rank wins: primary WhatsApp, WhatsApp, primary phone, phone.
  const waRank = (h: ContactHandle) => (h.kind === "whatsapp" ? 0 : 2) + (h.isPrimary ? 0 : 1);
  const out = new Map<number, { wa: string | null; email: string | null; rank: number; emailPrimary: boolean }>();
  for (const h of rows) {
    const cur = out.get(h.personId) ?? { wa: null, email: null, rank: 99, emailPrimary: false };
    if (h.kind === "email") {
      if (!cur.email || (h.isPrimary && !cur.emailPrimary))
        Object.assign(cur, { email: h.value, emailPrimary: h.isPrimary });
    } else if (waRank(h) < cur.rank) {
      Object.assign(cur, { wa: h.value, rank: waRank(h) });
    }
    out.set(h.personId, cur);
  }
  return out;
}

/** The seed import keeps the original contact label as an "Imported as: …" line in the description. */
export function aliasesFrom(description: string | null): string[] {
  return [...(description ?? "").matchAll(/^Imported as: (.+)$/gm)].map((m) => m[1].trim()).filter(Boolean);
}

// ---------- people ----------

export function listPeople(db: DB, today: Date = new Date(), cadence: Cadence = getCadence(db)): PersonSummary[] {
  const people = db.select().from(person).where(isNull(person.archivedAt)).orderBy(asc(person.displayName)).all();
  const circles = circlesByPerson(db);
  const contacts = bestHandles(db);
  const ints = db
    .select({ personId: interactionParticipant.personId, date: interaction.date, kind: interaction.kind })
    .from(interactionParticipant)
    .innerJoin(interaction, eq(interaction.id, interactionParticipant.interactionId))
    .all();
  const byPerson = new Map<number, { date: string; kind: InteractionKind }[]>();
  for (const { personId, ...i } of ints) {
    if (!byPerson.has(personId)) byPerson.set(personId, []);
    byPerson.get(personId)!.push(i);
  }
  return people.map((p) => {
    const mine = byPerson.get(p.id) ?? [];
    const last = lastContact(mine);
    return {
      id: p.id,
      displayName: p.displayName,
      fullName: p.fullName,
      nickname: p.nickname,
      tier: p.tier,
      gender: p.gender,
      isFamily: p.isFamily,
      isPromotionCandidate: p.isPromotionCandidate,
      description: p.description,
      birthday: p.birthday,
      interests: p.interests,
      circles: circles.get(p.id) ?? [],
      score: strengthScore(mine, p.tier, today, cadence),
      status: status(last, p.tier, today, cadence),
      lastContact: last,
      lastOneOnOne: lastContact(mine.filter((i) => i.kind === "one_on_one")),
      interactionCount: mine.length,
      waPhone: contacts.get(p.id)?.wa ?? null,
      email: contacts.get(p.id)?.email ?? null,
      aliases: aliasesFrom(p.description),
    };
  });
}

export function getPersonDetail(
  db: DB,
  id: number,
  today: Date = new Date(),
  cadence: Cadence = getCadence(db),
): PersonDetail | null {
  const p = db.select().from(person).where(eq(person.id, id)).get();
  if (!p) return null;
  const handles = db
    .select()
    .from(contactHandle)
    .where(eq(contactHandle.personId, id))
    .orderBy(desc(contactHandle.isPrimary), asc(contactHandle.id))
    .all();
  const ints = db
    .select({ id: interaction.id, date: interaction.date, kind: interaction.kind, note: interaction.note })
    .from(interactionParticipant)
    .innerJoin(interaction, eq(interaction.id, interactionParticipant.interactionId))
    .where(eq(interactionParticipant.personId, id))
    .orderBy(desc(interaction.date), desc(interaction.id))
    .all();
  const others = ints.length
    ? db
        .select({ interactionId: interactionParticipant.interactionId, name: person.displayName })
        .from(interactionParticipant)
        .innerJoin(person, eq(person.id, interactionParticipant.personId))
        .where(
          and(
            inArray(
              interactionParticipant.interactionId,
              ints.map((i) => i.id),
            ),
            sql`${interactionParticipant.personId} <> ${id}`,
          ),
        )
        .all()
    : [];
  const tierLog = db
    .select({
      fromTier: tierChangeLog.fromTier,
      toTier: tierChangeLog.toTier,
      changedAt: tierChangeLog.changedAt,
      reason: tierChangeLog.reason,
    })
    .from(tierChangeLog)
    .where(eq(tierChangeLog.personId, id))
    .orderBy(desc(tierChangeLog.id))
    .all();
  const last = lastContact(ints);
  return {
    person: p,
    circles: circlesByPerson(db, [id]).get(id) ?? [],
    handles,
    interactions: ints.map((i) => ({
      ...i,
      with: others.filter((o) => o.interactionId === i.id).map((o) => o.name),
    })),
    relationships: relationshipsFor(db, id),
    tierLog,
    score: strengthScore(ints, p.tier, today, cadence),
    status: status(last, p.tier, today, cadence),
    lastContact: last,
  };
}

export function createPerson(db: DB, displayName: string, tier: Tier | null = null): Person {
  return db.transaction((tx) => {
    const p = tx.insert(person).values({ displayName: displayName.trim(), tier }).returning().get();
    if (tier != null)
      tx.insert(tierChangeLog).values({ personId: p.id, fromTier: null, toTier: tier, reason: "added" }).run();
    return p;
  });
}

export type PersonPatch = Partial<
  Pick<
    Person,
    | "displayName"
    | "fullName"
    | "nickname"
    | "gender"
    | "birthday"
    | "city"
    | "howMet"
    | "company"
    | "position"
    | "description"
    | "interests"
    | "isFamily"
    | "isPromotionCandidate"
  >
>;

/** Updates plain fields. Tier changes go through `setTier` so they are always logged. */
export function updatePerson(db: DB, id: number, patch: PersonPatch) {
  if (Object.keys(patch).length === 0) return;
  db.update(person)
    .set({ ...patch, ...touch() })
    .where(eq(person.id, id))
    .run();
}

/** Sets a tier and logs the change. No-op (returns false) if the tier is unchanged. */
export function setTier(db: DB, id: number, tier: Tier | null, reason?: string | null): boolean {
  return db.transaction((tx) => {
    const current = tx.select({ tier: person.tier }).from(person).where(eq(person.id, id)).get();
    if (!current) throw new Error(`Person ${id} not found`);
    if (current.tier === tier) return false;
    tx.update(person)
      .set({ tier, ...touch() })
      .where(eq(person.id, id))
      .run();
    tx.insert(tierChangeLog)
      .values({ personId: id, fromTier: current.tier, toTier: tier, reason: reason?.trim() || null })
      .run();
    return true;
  });
}

/**
 * Reverts the most recent tier change for a person (used by triage undo).
 * Deletes the log row rather than writing a new one, so a mis-keyed tier leaves no trace in metrics.
 */
export function undoLastTierChange(db: DB, id: number) {
  db.transaction((tx) => {
    const last = tx
      .select()
      .from(tierChangeLog)
      .where(eq(tierChangeLog.personId, id))
      .orderBy(desc(tierChangeLog.id))
      .limit(1)
      .get();
    if (!last) return;
    tx.update(person)
      .set({ tier: last.fromTier, ...touch() })
      .where(eq(person.id, id))
      .run();
    tx.delete(tierChangeLog).where(eq(tierChangeLog.id, last.id)).run();
  });
}

export function archivePerson(db: DB, id: number, archived: boolean) {
  db.update(person)
    .set({ archivedAt: archived ? new Date().toISOString() : null, ...touch() })
    .where(eq(person.id, id))
    .run();
}

// ---------- handles ----------

export function addHandle(db: DB, personId: number, kind: HandleKind, value: string): ContactHandle {
  return db.transaction((tx) => {
    const hasPrimary = tx
      .select({ id: contactHandle.id })
      .from(contactHandle)
      .where(and(eq(contactHandle.personId, personId), eq(contactHandle.kind, kind), eq(contactHandle.isPrimary, true)))
      .get();
    return tx
      .insert(contactHandle)
      .values({ personId, kind, value: value.trim(), isPrimary: !hasPrimary })
      .returning()
      .get();
  });
}

export function updateHandle(db: DB, id: number, patch: { kind?: HandleKind; value?: string }) {
  db.update(contactHandle).set(patch).where(eq(contactHandle.id, id)).run();
}

/** Makes a handle the primary one among the person's handles of the same kind. */
export function setPrimaryHandle(db: DB, id: number) {
  db.transaction((tx) => {
    const h = tx.select().from(contactHandle).where(eq(contactHandle.id, id)).get();
    if (!h) return;
    tx.update(contactHandle)
      .set({ isPrimary: false })
      .where(and(eq(contactHandle.personId, h.personId), eq(contactHandle.kind, h.kind)))
      .run();
    tx.update(contactHandle).set({ isPrimary: true }).where(eq(contactHandle.id, id)).run();
  });
}

export function deleteHandle(db: DB, id: number) {
  db.delete(contactHandle).where(eq(contactHandle.id, id)).run();
}

// ---------- interactions ----------

export function logInteraction(
  db: DB,
  input: {
    date: string;
    kind: InteractionKind;
    note?: string | null;
    location?: string | null;
    personIds: number[];
    source?: InteractionSource;
  },
) {
  return db.transaction((tx) => {
    const i = tx
      .insert(interaction)
      .values({
        date: input.date,
        kind: input.kind,
        note: input.note || null,
        location: input.location || null,
        source: input.source ?? "manual",
      })
      .returning()
      .get();
    for (const personId of new Set(input.personIds)) {
      tx.insert(interactionParticipant).values({ interactionId: i.id, personId }).run();
    }
    return i;
  });
}

export function deleteInteraction(db: DB, id: number) {
  db.delete(interaction).where(eq(interaction.id, id)).run();
}
