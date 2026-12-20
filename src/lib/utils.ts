import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { daysBetween } from "@/core/scoring";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Today as YYYY-MM-DD in local time. */
export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const TIER_LABELS: Record<1 | 2 | 3 | 4, string> = {
  1: "Close",
  2: "Friend",
  3: "Known",
  4: "Potential",
};

export function tierLabel(tier: 1 | 2 | 3 | 4 | null): string {
  return tier == null ? "Untriaged" : `T${tier} · ${TIER_LABELS[tier]}`;
}

export function formatLastContact(date: string | null): string {
  if (!date) return "never";
  const days = daysBetween(date, new Date());
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 60) return `${days}d ago`;
  return date;
}

const NON_TEXT_INPUTS = new Set(["checkbox", "radio", "button", "submit", "reset", "range", "color"]);

/** True when a keyboard event target is a text field, so global shortcuts should stay out of the way. */
export function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  if (!t) return false;
  if (t instanceof HTMLInputElement) return !NON_TEXT_INPUTS.has(t.type);
  return t.isContentEditable || t.tagName === "TEXTAREA" || t.tagName === "SELECT";
}

interface Searchable {
  displayName: string;
  fullName?: string | null;
  nickname?: string | null;
}

/** People matching `query`, best first: name starts with it, then a word starts with it, then contains it. */
export function searchPeople<T extends Searchable>(people: T[], query: string, limit = 8): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const rank = (p: T) => {
    const names = [p.displayName, p.fullName, p.nickname].filter(Boolean).map((n) => n!.toLowerCase());
    if (names.some((n) => n.startsWith(q))) return 0;
    if (names.some((n) => n.split(/[\s\-'()]+/).some((w) => w.startsWith(q)))) return 1;
    if (names.some((n) => n.includes(q))) return 2;
    return -1;
  };
  return people
    .map((p) => ({ p, r: rank(p) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || a.p.displayName.localeCompare(b.p.displayName))
    .slice(0, limit)
    .map((x) => x.p);
}

/** Adds minutes to a wall-clock "YYYY-MM-DDTHH:mm", rolling over midnight. No time zones involved. */
export function addMinutesLocal(start: string, minutes: number): string {
  const d = new Date(`${start}:00Z`);
  d.setUTCMinutes(d.getUTCMinutes() + minutes);
  return d.toISOString().slice(0, 16);
}
