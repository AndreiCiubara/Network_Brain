"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { GENDERS, HANDLE_KINDS, INTERACTION_KINDS, RELATIONSHIP_KINDS } from "@/lib/db/schema";
import * as people from "@/lib/people";
import * as relationships from "@/lib/relationships";
import { completeReview } from "@/lib/review";
import { cadenceSchema, setCadence } from "@/lib/settings";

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
