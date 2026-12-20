// Growth metrics (Phase 5). Pure and client-safe; everything is derived from the
// tier change log, people's created dates and the interaction log.
import type { InteractionKind, Tier } from "@/core/constants";
import { isoWeek } from "@/core/health";

const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM" for the last `count` months ending with `today`'s month, oldest first. */
export function lastMonths(today: Date, count: number): string[] {
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
    out.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`);
  }
  return out;
}

/** ISO week keys for the last `count` weeks ending with `today`'s week, oldest first. */
export function lastWeeks(today: Date, count: number): string[] {
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 7 * i);
    out.push(isoWeek(d));
  }
  return out;
}

export function quarterOf(date: string): string {
  const [y, m] = date.split("-").map(Number);
  return `${y}-Q${Math.ceil(m / 3)}`;
}

/** Last `count` quarter keys ending with `today`'s, oldest first. */
export function lastQuarters(today: Date, count: number): string[] {
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth() - 3 * i, 1);
    out.push(quarterOf(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`));
  }
  return out;
}

/** Last instant of a "YYYY-MM" month as an ISO string, for comparing against timestamps. */
function monthEnd(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 1) - 1).toISOString();
}

export interface PersonHistory {
  id: number;
  tier: Tier | null; // current tier, used when a person has no log at all
  createdAt: string; // ISO
  archivedAt: string | null;
}

export interface TierLogEntry {
  personId: number;
  fromTier: Tier | null;
  toTier: Tier | null;
  changedAt: string; // ISO
}

export type TierCounts = { month: string; t1: number; t2: number; t3: number; t4: number; untriaged: number };

/** How many people sat in each tier at the end of each month, replayed from the tier log. */
export function tierCountsOverTime(people: PersonHistory[], log: TierLogEntry[], months: string[]): TierCounts[] {
  const byPerson = new Map<number, TierLogEntry[]>();
  for (const e of [...log].sort((a, b) => a.changedAt.localeCompare(b.changedAt))) {
    if (!byPerson.has(e.personId)) byPerson.set(e.personId, []);
    byPerson.get(e.personId)!.push(e);
  }
  return months.map((month) => {
    const end = monthEnd(month);
    const row: TierCounts = { month, t1: 0, t2: 0, t3: 0, t4: 0, untriaged: 0 };
    for (const p of people) {
      if (p.createdAt > end || (p.archivedAt && p.archivedAt <= end)) continue;
      const entries = byPerson.get(p.id);
      let tier: Tier | null;
      if (!entries) tier = p.tier;
      else {
        const last = entries.filter((e) => e.changedAt <= end).at(-1);
        tier = last ? last.toTier : null;
      }
      if (tier == null) row.untriaged++;
      else row[`t${tier}` as "t1"]++;
    }
    return row;
  });
}

/**
 * Promotions (towards tier 1) and demotions per quarter. Triage (from untriaged) and
 * un-triaging are neither. Demotions are returned as negative numbers for a diverging chart.
 */
export function promotionsAndDemotions(log: TierLogEntry[], quarters: string[]) {
  const rows = new Map(quarters.map((q) => [q, { quarter: q, promotions: 0, demotions: 0 }]));
  for (const e of log) {
    if (e.fromTier == null || e.toTier == null || e.fromTier === e.toTier) continue;
    const row = rows.get(quarterOf(e.changedAt.slice(0, 10)));
    if (!row) continue;
    if (e.toTier < e.fromTier) row.promotions++;
    else row.demotions--;
  }
  return [...rows.values()];
}

export function newPeoplePerMonth(people: PersonHistory[], months: string[]) {
  const counts = new Map(months.map((m) => [m, 0]));
  for (const p of people) {
    const m = p.createdAt.slice(0, 7);
    if (counts.has(m)) counts.set(m, counts.get(m)! + 1);
  }
  return months.map((month) => ({ month, people: counts.get(month)! }));
}

export interface InteractionRecord {
  id: number;
  date: string; // YYYY-MM-DD
  kind: InteractionKind;
  personIds: number[];
}

/** Interaction kinds folded into three readable groups (one hue each). */
export const KIND_GROUPS = {
  inPerson: ["one_on_one", "call"],
  groups: ["group", "event"],
  messages: ["message", "other"],
} as const satisfies Record<string, readonly InteractionKind[]>;

export function interactionsPerWeek(interactions: InteractionRecord[], weeks: string[]) {
  const rows = new Map(weeks.map((w) => [w, { week: w, inPerson: 0, groups: 0, messages: 0 }]));
  for (const i of interactions) {
    const [y, m, d] = i.date.split("-").map(Number);
    const row = rows.get(isoWeek(new Date(y, m - 1, d)));
    if (!row) continue;
    const group = (Object.keys(KIND_GROUPS) as (keyof typeof KIND_GROUPS)[]).find((g) =>
      (KIND_GROUPS[g] as readonly string[]).includes(i.kind),
    )!;
    row[group]++;
  }
  return [...rows.values()];
}

/**
 * Circle diversity per month: the "effective number of circles" I spent time with,
 * exp(Shannon entropy) over each participant's primary circle. 1 = all time in one circle;
 * n = time spread evenly across n circles. People with no circle are left out.
 */
export function circleDiversity(
  interactions: InteractionRecord[],
  primaryCircle: Map<number, string>,
  months: string[],
): { month: string; effectiveCircles: number; circlesTouched: number }[] {
  const touches = new Map(months.map((m) => [m, new Map<string, number>()]));
  for (const i of interactions) {
    const bucket = touches.get(i.date.slice(0, 7));
    if (!bucket) continue;
    for (const pid of i.personIds) {
      const c = primaryCircle.get(pid);
      if (c) bucket.set(c, (bucket.get(c) ?? 0) + 1);
    }
  }
  return months.map((month) => {
    const counts = [...touches.get(month)!.values()];
    const total = counts.reduce((a, b) => a + b, 0);
    const entropy = total ? -counts.reduce((h, c) => h + (c / total) * Math.log(c / total), 0) : 0;
    return {
      month,
      effectiveCircles: total ? Math.round(Math.exp(entropy) * 100) / 100 : 0,
      circlesTouched: counts.length,
    };
  });
}

/** Share of interaction-time per circle since `sinceDate`, largest first. */
export function circleShare(interactions: InteractionRecord[], primaryCircle: Map<number, string>, sinceDate: string) {
  const counts = new Map<string, number>();
  for (const i of interactions) {
    if (i.date < sinceDate) continue;
    for (const pid of i.personIds) {
      const c = primaryCircle.get(pid) ?? "No circle";
      counts.set(c, (counts.get(c) ?? 0) + 1);
    }
  }
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  return [...counts]
    .map(([circle, count]) => ({ circle, count, share: total ? count / total : 0 }))
    .sort((a, b) => b.count - a.count || a.circle.localeCompare(b.circle));
}
