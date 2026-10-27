"use server";

import { revalidatePath } from "next/cache";
import { addMinutesLocal } from "@/lib/utils";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { EVENT_STATUSES, GENDERS, HANDLE_KINDS, INTERACTION_KINDS, INVITEE_STATUSES, OPPORTUNITY_STATUSES, RELATIONSHIP_KINDS } from "@/lib/db/schema";
import * as calendar from "@/lib/calendar";
import * as claude from "@/lib/claude";
import { checkInContext, pseudonymousCandidates } from "@/lib/claude-context";
import * as events from "@/lib/event-plans";
import * as google from "@/lib/google";
import * as people from "@/lib/people";
import * as relationships from "@/lib/relationships";
import * as social from "@/lib/social-data";
import { completeReview } from "@/lib/review";
import { buildAdjacency } from "@/lib/graph";
import { applyMatches, importMessageDays } from "@/lib/imports";
import { matchName } from "@/lib/name-match";
import { cadenceSchema, setCadence, setWhatsApp, whatsappSchema } from "@/lib/settings";

const id = z.number().int().positive();
const tier = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).nullable();
const name = z.string().trim().min(1).max(200);
const optText = z
  .string()
  .trim()
  .max(10_000)
  .nullable()
  .transform((v) => (v ? v : null));
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const refresh = () => revalidatePath("/", "layout");

export async function getPersonDetailAction(personId: number) {
  return people.getPersonDetail(getDb(), id.parse(personId));
}

export async function createPersonAction(displayName: string) {
  const p = people.createPerson(getDb(), name.parse(displayName));
  refresh();
  return p.id;
}

const patchSchema = z
  .object({
    displayName: name,
    fullName: optText,
    nickname: optText,
    gender: z.enum(GENDERS).nullable(),
    birthday: isoDate.nullable(),
    city: optText,
    howMet: optText,
    company: optText,
    position: optText,
    description: optText,
    interests: z.array(z.string().trim().min(1).max(100)).max(50),
    isFamily: z.boolean(),
    isPromotionCandidate: z.boolean(),
  })
  .partial()
  .strict();

export async function updatePersonAction(personId: number, patch: z.input<typeof patchSchema>) {
  people.updatePerson(getDb(), id.parse(personId), patchSchema.parse(patch));
  refresh();
}

export async function setTierAction(personId: number, newTier: 1 | 2 | 3 | 4 | null, reason?: string | null) {
  people.setTier(getDb(), id.parse(personId), tier.parse(newTier), z.string().max(500).nullish().parse(reason));
  refresh();
}

export async function undoTierAction(personId: number) {
  people.undoLastTierChange(getDb(), id.parse(personId));
  refresh();
}

export async function archivePersonAction(personId: number, archived: boolean) {
  people.archivePerson(getDb(), id.parse(personId), z.boolean().parse(archived));
  refresh();
}

export async function addCircleAction(personId: number, circleName: string) {
  const c = people.addPersonToCircle(getDb(), id.parse(personId), name.parse(circleName));
  refresh();
  return c;
}

export async function removeCircleAction(personId: number, circleName: string) {
  people.bulkEditCircle(getDb(), [id.parse(personId)], name.parse(circleName), "remove");
  refresh();
}

export async function bulkCircleAction(personIds: number[], circleName: string, op: "add" | "remove") {
  people.bulkEditCircle(getDb(), z.array(id).min(1).parse(personIds), name.parse(circleName), z.enum(["add", "remove"]).parse(op));
  refresh();
}

export async function addHandleAction(personId: number, kind: string, value: string) {
  people.addHandle(getDb(), id.parse(personId), z.enum(HANDLE_KINDS).parse(kind), name.parse(value));
  refresh();
}

export async function updateHandleAction(handleId: number, patch: { kind?: string; value?: string }) {
  const p = z.object({ kind: z.enum(HANDLE_KINDS), value: name }).partial().strict().parse(patch);
  people.updateHandle(getDb(), id.parse(handleId), p);
  refresh();
}

export async function setPrimaryHandleAction(handleId: number) {
  people.setPrimaryHandle(getDb(), id.parse(handleId));
  refresh();
}

export async function deleteHandleAction(handleId: number) {
  people.deleteHandle(getDb(), id.parse(handleId));
  refresh();
}

const interactionSchema = z.object({
  date: isoDate,
  kind: z.enum(INTERACTION_KINDS),
  note: optText.optional(),
  location: optText.optional(),
  personIds: z.array(id).min(1, "Pick at least one person"),
});

export async function logInteractionAction(input: z.input<typeof interactionSchema>) {
  people.logInteraction(getDb(), interactionSchema.parse(input));
  refresh();
}

export async function deleteInteractionAction(interactionId: number) {
  people.deleteInteraction(getDb(), id.parse(interactionId));
  refresh();
}

export async function setCadenceAction(cadence: { 1: number; 2: number; 3: number; 4: number }) {
  setCadence(getDb(), cadenceSchema.parse(cadence));
  refresh();
}

const reviewSchema = z.object({
  pingIds: z.array(id).max(20),
  oneOnOneId: id.nullable(),
  note: optText.optional(),
});

export async function completeReviewAction(input: z.input<typeof reviewSchema>) {
  completeReview(getDb(), reviewSchema.parse(input));
  refresh();
}

const relKind = z.enum(RELATIONSHIP_KINDS);

export async function connectAction(personId: number, otherIds: number[], kind: string = "friends") {
  relationships.connect(getDb(), id.parse(personId), z.array(id).min(1).max(200).parse(otherIds), relKind.parse(kind));
  refresh();
}

export async function connectGroupAction(personIds: number[], kind: string = "friends") {
  const created = relationships.connectGroup(
    getDb(),
    z.array(id).min(2).max(relationships.MAX_GROUP_SIZE).parse(personIds),
    relKind.parse(kind),
  );
  refresh();
  return created;
}

const relPatch = z
  .object({ kind: relKind, strength: z.number().int().min(1).max(3), note: optText })
  .partial()
  .strict();

export async function updateRelationshipAction(relationshipId: number, patch: z.input<typeof relPatch>) {
  relationships.updateRelationship(getDb(), id.parse(relationshipId), relPatch.parse(patch));
  refresh();
}

export async function deleteRelationshipAction(relationshipId: number) {
  relationships.deleteRelationship(getDb(), id.parse(relationshipId));
  refresh();
}

export async function dismissIntroAction(a: number, b: number) {
  relationships.dismissIntro(getDb(), id.parse(a), id.parse(b));
  refresh();
}

const messageDays = z
  .array(z.object({ date: isoDate, personIds: z.array(id).min(1).max(200), messages: z.number().int().min(1) }))
  .max(20_000);

export async function importWhatsAppAction(days: z.input<typeof messageDays>) {
  const result = importMessageDays(getDb(), messageDays.parse(days));
  refresh();
  return result;
}

const matchItems = z
  .array(
    z.object({
      personId: id.optional(),
      createName: z.string().trim().min(1).max(200).optional(),
      howMet: z.string().max(200).nullish(),
      handles: z.array(z.object({ kind: z.enum(HANDLE_KINDS), value: z.string().trim().min(1).max(500) })).max(20),
      company: z.string().max(200).nullish(),
      position: z.string().max(200).nullish(),
    }),
  )
  .max(5000);

export async function applyMatchesAction(items: z.input<typeof matchItems>) {
  const result = applyMatches(getDb(), matchItems.parse(items));
  refresh();
  return result;
}

export async function setWhatsAppAction(value: { countryCode: string; template: string }) {
  setWhatsApp(getDb(), whatsappSchema.parse(value));
  refresh();
}

export async function createEventAction(input: { title: string; date?: string | null; note?: string | null }) {
  const e = events.createEvent(
    getDb(),
    z.object({ title: name, date: isoDate.nullish(), note: optText.optional() }).parse(input),
  );
  refresh();
  return e.id;
}

export async function updateEventAction(
  eventId: number,
  patch: { title?: string; date?: string | null; note?: string | null; status?: string },
) {
  const p = z
    .object({ title: name, date: isoDate.nullable(), note: optText, status: z.enum(EVENT_STATUSES) })
    .partial()
    .strict()
    .parse(patch);
  events.updateEvent(getDb(), id.parse(eventId), p);
  refresh();
}

export async function deleteEventAction(eventId: number) {
  events.deleteEvent(getDb(), id.parse(eventId));
  refresh();
}

export async function setInviteeAction(eventId: number, personIds: number[], status: string) {
  events.setInvitee(getDb(), id.parse(eventId), z.array(id).min(1).max(200).parse(personIds), z.enum(INVITEE_STATUSES).parse(status));
  refresh();
}

export async function removeInviteeAction(eventId: number, personId: number) {
  events.removeInvitee(getDb(), id.parse(eventId), id.parse(personId));
  refresh();
}

export async function completeEventAction(eventId: number, today: string) {
  const n = events.completeEvent(getDb(), id.parse(eventId), isoDate.parse(today));
  refresh();
  return n;
}

// ---------- Google (opt-in) ----------

export async function syncCalendarAction() {
  return asResult(async () => {
    const r = await calendar.syncCalendar(getDb());
    refresh();
    return r;
  });
}

export async function acceptCandidateAction(candidateId: number, kind: string, personIds: number[]) {
  calendar.acceptCandidate(getDb(), id.parse(candidateId), z.enum(INTERACTION_KINDS).parse(kind), z.array(id).min(1).parse(personIds));
  refresh();
}

export async function rejectCandidatesAction(candidateIds: number[]) {
  calendar.rejectCandidates(getDb(), z.array(id).parse(candidateIds));
  refresh();
}

export async function disconnectGoogleAction() {
  await google.disconnect(getDb());
  refresh();
}

/** Google contacts as import rows (names, phones, emails) for the match-review screen. */
export async function googleContactsAction() {
  return asResult(async () => (await google.listContacts(getDb()))
    .map((c) => ({
      key: c.resourceName,
      name: c.names?.[0]?.displayName?.trim() ?? "",
      detail: [c.phoneNumbers?.[0]?.value, c.emailAddresses?.[0]?.value].filter(Boolean).join(" · ") || null,
      handles: [
        ...(c.phoneNumbers ?? []).filter((p) => p.value).map((p) => ({ kind: "phone" as const, value: p.value! })),
        ...(c.emailAddresses ?? []).filter((e) => e.value).map((e) => ({ kind: "email" as const, value: e.value! })),
      ],
    }))
    .filter((r) => r.name && r.handles.length));
}

const scheduleSchema = z.object({
  personId: id,
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
  minutes: z.number().int().min(15).max(600),
  timeZone: z.string().min(1).max(64),
  invite: z.boolean(),
});

/** Creates "1:1 with X" on the primary calendar. Emails an invite only if asked and an email is known. */
export async function scheduleOneOnOneAction(input: z.input<typeof scheduleSchema>) {
  return asResult(() => scheduleOneOnOne(input));
}

async function scheduleOneOnOne(input: z.input<typeof scheduleSchema>) {
  const { personId, start, minutes, timeZone, invite } = scheduleSchema.parse(input);
  const db = getDb();
  const p = people.getPersonDetail(db, personId);
  if (!p) throw new Error("Person not found");
  const email = p.handles.find((h) => h.kind === "email" && h.isPrimary)?.value ?? p.handles.find((h) => h.kind === "email")?.value;
  // Both times are wall-clock in `timeZone`; Google applies the zone.
  return google.createCalendarEvent(db, {
    summary: `1:1 with ${p.person.displayName}`,
    start: `${start}:00`,
    end: `${addMinutesLocal(start, minutes)}:00`,
    timeZone,
    attendeeEmail: email,
    invite,
  });
}

// ---------- Claude (opt-in) ----------

function requireClaude() {
  const client = claude.claudeClient();
  if (!client) throw new Error("Claude isn't set up: add ANTHROPIC_API_KEY to .env.local and restart.");
  return client;
}

/** Errors thrown inside server actions are redacted in production, so return them as data. */
async function asResult<T>(fn: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  try {
    return { ok: true, value: await fn() };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function draftCheckInAction(personId: number, language: string) {
  return asResult(async () => {
    const detail = people.getPersonDetail(getDb(), id.parse(personId));
    if (!detail) throw new Error("Person not found");
    const ctx = checkInContext(detail, new Date(), z.string().min(1).max(40).parse(language));
    return claude.draftCheckIn(requireClaude(), ctx);
  });
}

/** Parses a free-text note, then matches the names it mentions to people locally. Nothing is saved. */
export async function parseNoteAction(text: string) {
  return asResult(async () => {
    const parsed = await claude.parseNote(requireClaude(), z.string().trim().min(3).max(4000).parse(text), new Date());
    const everyone = people.listPeople(getDb());
    const names = parsed.people.map((n) => {
      const { matches, ambiguous } = matchName(n, everyone, { min: 0.6 });
      return {
        name: n,
        // Only fill in names we're sure of; anything fuzzier is asked about in the form.
        personId: matches[0] && !ambiguous && matches[0].score >= 0.9 ? matches[0].person.id : null,
        candidates: matches.map((m) => ({ id: m.person.id, name: m.person.displayName })),
      };
    });
    return { ...parsed, names };
  });
}

export async function claudeInviteesAction(eventId: number) {
  return asResult(async () => {
    const db = getDb();
    const event = events.listEvents(db).find((e) => e.id === id.parse(eventId));
    if (!event) throw new Error("Event not found");
    const everyone = people.listPeople(db);
    const adj = buildAdjacency(
      everyone.map((p) => p.id),
      relationships.listRelationships(db).map((r) => ({ a: r.personAId, b: r.personBId, strength: r.strength })),
    );
    const guests = event.invitees.filter((i) => i.status !== "declined").map((i) => i.personId);
    const { candidates, refToId } = pseudonymousCandidates(everyone, adj, guests, event.invitees.map((i) => i.personId), new Date());
    if (!candidates.length) return [];
    const picks = await claude.suggestInviteesWithClaude(
      requireClaude(),
      { title: event.title, date: event.date, note: event.note, guestCount: guests.length },
      candidates,
    );
    return picks.map((p) => ({ personId: refToId.get(p.ref)!, reason: p.reason }));
  });
}

// ---------- Find wifey (my inputs) ----------

export async function setExposureTargetsAction(targets: { events: number; newPeople: number; conversations: number }) {
  social.setExposureTargets(getDb(), social.exposureTargetsSchema.parse(targets));
  refresh();
}

export async function logConversationAction(date: string, note?: string | null) {
  social.logConversation(getDb(), isoDate.parse(date), z.string().max(500).nullish().parse(note));
  refresh();
}

export async function deleteConversationAction(conversationId: number) {
  social.deleteConversation(getDb(), id.parse(conversationId));
  refresh();
}

export async function createOpportunityAction(title: string, note?: string | null) {
  social.createOpportunity(getDb(), name.parse(title), optText.optional().parse(note ?? null));
  refresh();
}

export async function updateOpportunityAction(opportunityId: number, patch: { title?: string; status?: string; note?: string | null }) {
  const p = z.object({ title: name, status: z.enum(OPPORTUNITY_STATUSES), note: optText }).partial().strict().parse(patch);
  social.updateOpportunity(getDb(), id.parse(opportunityId), p);
  refresh();
}

export async function deleteOpportunityAction(opportunityId: number) {
  social.deleteOpportunity(getDb(), id.parse(opportunityId));
  refresh();
}

export async function createReflectionAction(input: { date: string; setting: string; rating: number; note?: string | null }) {
  social.createReflection(
    getDb(),
    z.object({ date: isoDate, setting: name, rating: z.number().int().min(1).max(3), note: optText.optional() }).parse(input),
  );
  refresh();
}

export async function deleteReflectionAction(reflectionId: number) {
  social.deleteReflection(getDb(), id.parse(reflectionId));
  refresh();
}
