// Shared enums and constants. Client-safe: must not import drizzle or the DB.

export const TIERS = [1, 2, 3, 4] as const;
export const GENDERS = ["m", "f", "other"] as const;
export const HANDLE_KINDS = [
  "phone",
  "whatsapp",
  "instagram",
  "linkedin",
  "email",
  "telegram",
  "other",
] as const;
export const RELATIONSHIP_KINDS = [
  "friends",
  "family",
  "partners",
  "colleagues",
  "classmates",
  "acquaintances",
] as const;
export const INTERACTION_KINDS = [
  "one_on_one",
  "group",
  "call",
  "message",
  "event",
  "other",
] as const;
export const INTERACTION_SOURCES = ["manual", "calendar", "whatsapp_import", "other"] as const;
export const EVENT_STATUSES = ["idea", "planned", "done"] as const;
export const INVITEE_STATUSES = ["suggested", "invited", "going", "declined"] as const;

export type Tier = (typeof TIERS)[number];
export type Gender = (typeof GENDERS)[number];
export type HandleKind = (typeof HANDLE_KINDS)[number];
export type InteractionKind = (typeof INTERACTION_KINDS)[number];
export type RelationshipKind = (typeof RELATIONSHIP_KINDS)[number];
export type InteractionSource = (typeof INTERACTION_SOURCES)[number];

/** Distinct hues that read well on a dark background. */
export const CIRCLE_PALETTE = [
  "#60a5fa", "#f472b6", "#34d399", "#fbbf24", "#a78bfa", "#f87171",
  "#22d3ee", "#fb923c", "#a3e635", "#e879f9", "#2dd4bf", "#facc15",
];
export const NO_CIRCLE_COLOR = "#94a3b8";


/** Most people "They all know each other" links at once (n people → n(n-1)/2 edges). */
export const MAX_GROUP_SIZE = 40;

export const CANDIDATE_STATUSES = ["pending", "accepted", "rejected"] as const;
export type InviteeStatus = (typeof INVITEE_STATUSES)[number];
export type EventStatus = (typeof EVENT_STATUSES)[number];

export const OPPORTUNITY_STATUSES = ["idea", "tried", "keep", "drop"] as const;
export type OpportunityStatus = (typeof OPPORTUNITY_STATUSES)[number];
