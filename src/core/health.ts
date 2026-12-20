// Dashboard and weekly-review computations. Pure and client-safe: no DB imports.
import type { Tier } from "@/core/constants";
import { daysBetween, DEFAULT_CADENCE, type Cadence } from "@/core/scoring";

/** How much a missed cadence matters per tier. Tier 4 outranks 3: those are relationships I'm building. */
export const TIER_WEIGHT: Record<Tier, number> = { 1: 4, 2: 3, 3: 1, 4: 2 };

/** Never-contacted people count as this many cadences overdue (the at-risk threshold). */
export const NEVER_CONTACTED_RATIO = 2;

/** Tier a promotion candidate is working towards. Potentials (4) aim for friend (2). */
export const PROMOTION_TARGET: Record<Tier, Tier | null> = { 1: null, 2: 1, 3: 2, 4: 2 };

/** Strength score that counts as "ready" for the target tier. */
export const PROMOTION_READY_SCORE: Record<1 | 2, number> = { 1: 60, 2: 40 };

interface Contactable {
  tier: Tier | null;
  lastContact: string | null;
}

/** Days since last contact divided by the tier's cadence. Null for untriaged people (no target). */
export function overdueRatio(p: Contactable, today: Date, cadence: Cadence = DEFAULT_CADENCE): number | null {
  if (p.tier == null) return null;
  if (p.lastContact == null) return NEVER_CONTACTED_RATIO;
  return daysBetween(p.lastContact, today) / cadence[p.tier];
}

/** Overdue ratio × tier weight; 0 when not overdue. */
export function pingPriority(p: Contactable, today: Date, cadence: Cadence = DEFAULT_CADENCE): number {
  const ratio = overdueRatio(p, today, cadence);
  if (ratio == null || ratio <= 1) return 0;
  return ratio * TIER_WEIGHT[p.tier!];
}

/** The `n` overdue people with the highest priority, most urgent first. */
export function pingSuggestions<T extends Contactable & { displayName: string }>(
  people: T[],
  today: Date,
  n = 3,
  cadence: Cadence = DEFAULT_CADENCE,
): (T & { priority: number })[] {
  return people
    .map((p) => ({ ...p, priority: pingPriority(p, today, cadence) }))
    .filter((p) => p.priority > 0)
    .sort((a, b) => b.priority - a.priority || a.displayName.localeCompare(b.displayName))
    .slice(0, n);
}

export interface PromotionProgress {
  target: Tier | null;
  /** 0–1 share of the ready score reached. */
  progress: number;
}

export function promotionProgress(p: { tier: Tier | null; score: number }): PromotionProgress {
  const target = p.tier == null ? null : PROMOTION_TARGET[p.tier];
  if (target == null) return { target: null, progress: 0 };
  const ready = PROMOTION_READY_SCORE[target as 1 | 2];
  return { target, progress: Math.min(1, p.score / ready) };
}

export interface UpcomingBirthday {
  date: string; // YYYY-MM-DD of the next occurrence
  daysUntil: number;
  turning: number | null; // null if the stored year looks like a placeholder
}

const pad = (n: number) => String(n).padStart(2, "0");
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** Next occurrence of a YYYY-MM-DD birthday on or after `today`. Feb 29 falls on Feb 28 in non-leap years. */
export function nextBirthday(birthday: string, today: Date): UpcomingBirthday {
  const [by, bm, bd] = birthday.split("-").map(Number);
  const occurrence = (year: number) => {
    const day = bm === 2 && bd === 29 && !isLeap(year) ? 28 : bd;
    return `${year}-${pad(bm)}-${pad(day)}`;
  };
  let year = today.getFullYear();
  let date = occurrence(year);
  if (daysBetween(date, today) > 0) date = occurrence(++year);
  return { date, daysUntil: 0 - daysBetween(date, today) || 0, turning: by > 1900 ? year - by : null };
}

export function upcomingBirthdays<T extends { birthday: string | null }>(
  people: T[],
  today: Date,
  withinDays = 14,
): (T & UpcomingBirthday)[] {
  return people
    .filter((p): p is T & { birthday: string } => !!p.birthday)
    .map((p) => ({ ...p, ...nextBirthday(p.birthday, today) }))
    .filter((p) => p.daysUntil <= withinDays)
    .sort((a, b) => a.daysUntil - b.daysUntil);
}

// ---------- weekly review ----------

/** ISO-8601 week key, e.g. "2026-W44". Weeks start on Monday. */
export function isoWeek(d: Date): string {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day); // Thursday decides the year
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((date.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${pad(week)}`;
}

/**
 * Consecutive weeks with a completed review. The current week only has to be done by
 * its end, so an unfinished current week doesn't break a streak that reached last week.
 */
export function reviewStreak(completedWeeks: string[], today: Date): number {
  const done = new Set(completedWeeks);
  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!done.has(isoWeek(cursor))) cursor.setDate(cursor.getDate() - 7);
  let streak = 0;
  while (done.has(isoWeek(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 7);
  }
  return streak;
}
