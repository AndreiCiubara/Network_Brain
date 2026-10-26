import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { daysBetween } from "./scoring";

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
