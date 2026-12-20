// Fuzzy matching of an outside name ("Tudor Popescu", "+39 333…", "Giovanni R.") to people
// in the network. Shared by the LinkedIn, Google Contacts and WhatsApp importers. Client-safe.
import { waNumber } from "@/core/parsers/whatsapp";

export interface MatchablePerson {
  id: number;
  displayName: string;
  fullName?: string | null;
  nickname?: string | null;
  waPhone?: string | null;
  aliases?: string[];
}

export interface Match<T> {
  person: T;
  score: number; // 0–1
  reason: string;
}

/** Lowercase, accents stripped, brackets/punctuation/emoji removed: "Renzo Bellì (SF)" → "renzo belli". */
export function normalizeName(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .replace(/[-']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Jaro–Winkler similarity, 0–1. */
export function jaroWinkler(a: string, b: string): number {
  if (a === b) return 1;
  if (!a || !b) return 0;
  const range = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const aHit = new Array(a.length).fill(false);
  const bHit = new Array(b.length).fill(false);
  let matches = 0;
  for (let i = 0; i < a.length; i++) {
    for (let j = Math.max(0, i - range); j < Math.min(b.length, i + range + 1); j++) {
      if (bHit[j] || a[i] !== b[j]) continue;
      aHit[i] = bHit[j] = true;
      matches++;
      break;
    }
  }
  if (!matches) return 0;
  let t = 0;
  for (let i = 0, j = 0; i < a.length; i++) {
    if (!aHit[i]) continue;
    while (!bHit[j]) j++;
    if (a[i] !== b[j++]) t++;
  }
  const jaro = (matches / a.length + matches / b.length + (matches - t / 2) / matches) / 3;
  let prefix = 0;
  while (prefix < 4 && a[prefix] === b[prefix]) prefix++;
  return jaro + prefix * 0.1 * (1 - jaro);
}

// Typo tolerance is for words of about the same length ("Fanell"/"Fanelli"), not prefixes ("Vlad"/"Vladut").
const tokenMatch = (x: string, y: string) =>
  x === y || (x.length >= 4 && y.length >= 4 && Math.abs(x.length - y.length) <= 1 && jaroWinkler(x, y) >= 0.93);

/** How well `query` names `person`, with a short human reason. */
export function scoreName(
  query: string,
  person: MatchablePerson,
  defaultCountryCode = "39",
): { score: number; reason: string } {
  // Phone-number senders (unsaved WhatsApp contacts) match on the number itself.
  if (/^\+?[\d\s().-]{8,}$/.test(query.trim())) {
    const q = waNumber(query, defaultCountryCode);
    const p = person.waPhone ? waNumber(person.waPhone, defaultCountryCode) : null;
    return q && p && q === p ? { score: 1, reason: "same phone number" } : { score: 0, reason: "" };
  }
  const q = normalizeName(query);
  const qTokens = q.split(" ").filter(Boolean);
  if (!qTokens.length) return { score: 0, reason: "" };
  let best = { score: 0, reason: "" };
  const consider = (score: number, reason: string) => {
    if (score > best.score) best = { score, reason };
  };
  const names: [string, string | null | undefined][] = [
    ["name", person.displayName],
    ["full name", person.fullName],
    ["nickname", person.nickname],
    ...(person.aliases ?? []).map((a): [string, string] => ["saved name", a]),
  ];
  for (const [label, raw] of names) {
    if (!raw) continue;
    const c = normalizeName(raw);
    const cTokens = c.split(" ").filter(Boolean);
    if (!cTokens.length) continue;
    if (c === q) {
      consider(1, `same ${label}`);
      continue;
    }
    const covered = cTokens.filter((t) => qTokens.some((u) => tokenMatch(t, u))).length;
    if (covered === cTokens.length) {
      // Every word of our name appears in theirs.
      if (cTokens.length >= 2) consider(0.95, `${label} matches`);
      else consider(qTokens.length === 1 ? 0.9 : 0.7, `${label} “${raw}” appears in “${query}”`);
    } else if (covered > 0 && cTokens.length >= 2) {
      consider(0.5 + 0.2 * (covered / cTokens.length), `partly matches ${label}`);
    }
    // Whole-name similarity is for typos, so only compare names with the same number of words.
    if (cTokens.length === qTokens.length) {
      const jw = jaroWinkler(c, q);
      if (jw >= 0.9) consider(0.85 * jw, `similar to ${label}`);
    }
  }
  return best;
}

/**
 * Best candidates for `query`, highest first, above `min`. `ambiguous` is true when the
 * runner-up is nearly as good, so the UI should ask instead of preselecting.
 */
export function matchName<T extends MatchablePerson>(
  query: string,
  people: T[],
  { min = 0.6, limit = 3, defaultCountryCode = "39" } = {},
): { matches: Match<T>[]; ambiguous: boolean } {
  const matches = people
    .map((person) => ({ person, ...scoreName(query, person, defaultCountryCode) }))
    .filter((m) => m.score >= min)
    .sort((a, b) => b.score - a.score || a.person.displayName.localeCompare(b.person.displayName))
    .slice(0, limit);
  const ambiguous = matches.length > 1 && matches[0].score - matches[1].score < 0.05;
  return { matches, ambiguous };
}
