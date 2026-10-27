import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "./db";
import { conversationLog, opportunity, reflection, setting, type Opportunity, type Reflection } from "./db/schema";
import type { OpportunityStatus } from "./constants";
import { DEFAULT_EXPOSURE_TARGETS, type ExposureTargets } from "./social";

const perWeek = z.number().int().min(0).max(100);
export const exposureTargetsSchema = z.object({ events: perWeek, newPeople: perWeek, conversations: perWeek });

export function getExposureTargets(db: DB): ExposureTargets {
  const row = db.select().from(setting).where(eq(setting.key, "exposure_targets")).get();
  const parsed = exposureTargetsSchema.safeParse(row?.value);
  return parsed.success ? parsed.data : DEFAULT_EXPOSURE_TARGETS;
}

export function setExposureTargets(db: DB, targets: ExposureTargets) {
  const value = exposureTargetsSchema.parse(targets);
  db.insert(setting).values({ key: "exposure_targets", value }).onConflictDoUpdate({ target: setting.key, set: { value } }).run();
}

// ---------- conversations started ----------

export function logConversation(db: DB, date: string, note?: string | null) {
  return db.insert(conversationLog).values({ date, note: note || null }).returning().get();
}

export function deleteConversation(db: DB, id: number) {
  db.delete(conversationLog).where(eq(conversationLog.id, id)).run();
}

export function listConversations(db: DB, limit = 500) {
  return db.select().from(conversationLog).orderBy(desc(conversationLog.date), desc(conversationLog.id)).limit(limit).all();
}

// ---------- opportunities ----------

const ORDER: Record<OpportunityStatus, number> = { keep: 0, idea: 1, tried: 2, drop: 3 };

/** "Keep doing" first, then ideas, things tried, and dropped last. */
export function listOpportunities(db: DB): Opportunity[] {
  return db
    .select()
    .from(opportunity)
    .orderBy(desc(opportunity.updatedAt))
    .all()
    .sort((a, b) => ORDER[a.status] - ORDER[b.status]);
}

export function createOpportunity(db: DB, title: string, note?: string | null) {
  return db.insert(opportunity).values({ title: title.trim(), note: note || null }).returning().get();
}

export function updateOpportunity(db: DB, id: number, patch: Partial<{ title: string; status: OpportunityStatus; note: string | null }>) {
  if (Object.keys(patch).length)
    db.update(opportunity).set({ ...patch, updatedAt: new Date().toISOString() }).where(eq(opportunity.id, id)).run();
}

export function deleteOpportunity(db: DB, id: number) {
  db.delete(opportunity).where(eq(opportunity.id, id)).run();
}

// ---------- reflections ----------

export function listReflections(db: DB, limit = 100): Reflection[] {
  return db.select().from(reflection).orderBy(desc(reflection.date), desc(reflection.id)).limit(limit).all();
}

export function createReflection(db: DB, input: { date: string; setting: string; rating: number; note?: string | null }) {
  return db
    .insert(reflection)
    .values({ date: input.date, setting: input.setting.trim(), rating: input.rating, note: input.note || null })
    .returning()
    .get();
}

export function deleteReflection(db: DB, id: number) {
  db.delete(reflection).where(eq(reflection.id, id)).run();
}
