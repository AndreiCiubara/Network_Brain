import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export * from "@/core/constants";
import { CANDIDATE_STATUSES, EVENT_STATUSES, OPPORTUNITY_STATUSES, GENDERS, HANDLE_KINDS, INTERACTION_KINDS, INTERACTION_SOURCES, INVITEE_STATUSES, RELATIONSHIP_KINDS, type Tier } from "@/core/constants";

const now = () => new Date().toISOString();

export const person = sqliteTable(
  "person",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    displayName: text("display_name").notNull(),
    fullName: text("full_name"),
    nickname: text("nickname"),
    tier: integer("tier").$type<Tier>(),
    gender: text("gender", { enum: GENDERS }),
    birthday: text("birthday"), // YYYY-MM-DD
    city: text("city"),
    howMet: text("how_met"),
    company: text("company"),
    position: text("position"),
    description: text("description"),
    interests: text("interests", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    isFamily: integer("is_family", { mode: "boolean" }).notNull().default(false),
    isPromotionCandidate: integer("is_promotion_candidate", { mode: "boolean" })
      .notNull()
      .default(false),
    createdAt: text("created_at").notNull().$defaultFn(now),
    updatedAt: text("updated_at").notNull().$defaultFn(now),
    archivedAt: text("archived_at"),
  },
  (t) => [check("person_tier_check", sql`${t.tier} IS NULL OR ${t.tier} BETWEEN 1 AND 4`)],
);

export const contactHandle = sqliteTable(
  "contact_handle",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    personId: integer("person_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: HANDLE_KINDS }).notNull(),
    value: text("value").notNull(),
    isPrimary: integer("is_primary", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [index("contact_handle_person_idx").on(t.personId)],
);

export const circle = sqliteTable(
  "circle",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    color: text("color").notNull(),
    description: text("description"),
  },
  (t) => [uniqueIndex("circle_name_unique").on(sql`lower(${t.name})`)],
);

export const personCircle = sqliteTable(
  "person_circle",
  {
    personId: integer("person_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    circleId: integer("circle_id")
      .notNull()
      .references(() => circle.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.personId, t.circleId] })],
);

export const relationship = sqliteTable(
  "relationship",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    personAId: integer("person_a_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    personBId: integer("person_b_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: RELATIONSHIP_KINDS }).notNull().default("friends"),
    strength: integer("strength").notNull().default(2),
    note: text("note"),
  },
  (t) => [
    check("relationship_strength_check", sql`${t.strength} BETWEEN 1 AND 3`),
    check("relationship_distinct_check", sql`${t.personAId} <> ${t.personBId}`),
    // Pairs are stored with person_a_id < person_b_id (see lib/relationships.ts), so this keeps one edge per pair.
    uniqueIndex("relationship_pair_unique").on(t.personAId, t.personBId),
    index("relationship_person_b_idx").on(t.personBId),
  ],
);

export const interaction = sqliteTable(
  "interaction",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    date: text("date").notNull(), // YYYY-MM-DD
    kind: text("kind", { enum: INTERACTION_KINDS }).notNull(),
    note: text("note"),
    location: text("location"),
    source: text("source", { enum: INTERACTION_SOURCES }).notNull().default("manual"),
  },
  (t) => [index("interaction_date_idx").on(t.date)],
);

export const interactionParticipant = sqliteTable(
  "interaction_participant",
  {
    interactionId: integer("interaction_id")
      .notNull()
      .references(() => interaction.id, { onDelete: "cascade" }),
    personId: integer("person_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.interactionId, t.personId] }),
    index("interaction_participant_person_idx").on(t.personId),
  ],
);

export const eventPlan = sqliteTable("event_plan", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  date: text("date"),
  status: text("status", { enum: EVENT_STATUSES }).notNull().default("idea"),
  note: text("note"),
});

export const eventInvitee = sqliteTable(
  "event_invitee",
  {
    eventPlanId: integer("event_plan_id")
      .notNull()
      .references(() => eventPlan.id, { onDelete: "cascade" }),
    personId: integer("person_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    status: text("status", { enum: INVITEE_STATUSES }).notNull().default("suggested"),
  },
  (t) => [primaryKey({ columns: [t.eventPlanId, t.personId] })],
);

export const tierChangeLog = sqliteTable(
  "tier_change_log",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    personId: integer("person_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    fromTier: integer("from_tier").$type<Tier>(),
    toTier: integer("to_tier").$type<Tier>(),
    changedAt: text("changed_at").notNull().$defaultFn(now),
    reason: text("reason"),
  },
  (t) => [index("tier_change_log_person_idx").on(t.personId)],
);

export type Person = typeof person.$inferSelect;
export type Circle = typeof circle.$inferSelect;
export type ContactHandle = typeof contactHandle.$inferSelect;
export type Interaction = typeof interaction.$inferSelect;

/** Key/value app settings, e.g. `cadence` → { "1": 14, "2": 30, "3": 90, "4": 60 }. */
export const setting = sqliteTable("setting", {
  key: text("key").primaryKey(),
  value: text("value", { mode: "json" }).notNull(),
});

/** One row per completed weekly review. */
export const weeklyReview = sqliteTable(
  "weekly_review",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    completedAt: text("completed_at").notNull().$defaultFn(now),
    week: text("week").notNull(), // ISO week, e.g. 2026-W44
    pingIds: text("ping_ids", { mode: "json" }).$type<number[]>().notNull().default(sql`'[]'`),
    oneOnOneId: integer("one_on_one_id").references(() => person.id, { onDelete: "set null" }),
    note: text("note"),
  },
  (t) => [index("weekly_review_week_idx").on(t.week)],
);

export type WeeklyReview = typeof weeklyReview.$inferSelect;

/** Intro suggestions I've dismissed ("X and Y should meet"), stored as an ordered pair (a < b). */
export const introDismissal = sqliteTable(
  "intro_dismissal",
  {
    personAId: integer("person_a_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    personBId: integer("person_b_id")
      .notNull()
      .references(() => person.id, { onDelete: "cascade" }),
    dismissedAt: text("dismissed_at").notNull().$defaultFn(now),
  },
  (t) => [primaryKey({ columns: [t.personAId, t.personBId] })],
);

export type Relationship = typeof relationship.$inferSelect;

/**
 * Calendar events that look like they involve people, waiting for confirmation.
 * Never turned into interactions automatically.
 */
export const calendarCandidate = sqliteTable(
  "calendar_candidate",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    googleEventId: text("google_event_id").notNull(),
    date: text("date").notNull(), // YYYY-MM-DD
    title: text("title").notNull(),
    personIds: text("person_ids", { mode: "json" }).$type<number[]>().notNull(),
    status: text("status", { enum: CANDIDATE_STATUSES }).notNull().default("pending"),
    createdAt: text("created_at").notNull().$defaultFn(now),
  },
  (t) => [uniqueIndex("calendar_candidate_event_unique").on(t.googleEventId)],
);

export type CalendarCandidate = typeof calendarCandidate.$inferSelect;

// ---------- Retired Phase 5 tables ----------
// No longer used by the app. Kept so existing local databases and the 0004 migration
// snapshot stay in sync (removing them here would make the next `db:generate` drop them).

/** A conversation started with someone new. */
export const conversationLog = sqliteTable(
  "conversation_log",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    date: text("date").notNull(), // YYYY-MM-DD
    note: text("note"),
  },
  (t) => [index("conversation_log_date_idx").on(t.date)],
);

/** Activities to try, with a status. */
export const opportunity = sqliteTable("opportunity", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  status: text("status", { enum: OPPORTUNITY_STATUSES }).notNull().default("idea"),
  note: text("note"),
  createdAt: text("created_at").notNull().$defaultFn(now),
  updatedAt: text("updated_at").notNull().$defaultFn(now),
});

/** Notes on which settings went well. rating: 1 = meh, 2 = fine, 3 = great. */
export const reflection = sqliteTable("reflection", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  date: text("date").notNull(),
  setting: text("setting").notNull(),
  rating: integer("rating").notNull().default(2),
  note: text("note"),
  createdAt: text("created_at").notNull().$defaultFn(now),
});

export type Opportunity = typeof opportunity.$inferSelect;
export type Reflection = typeof reflection.$inferSelect;
