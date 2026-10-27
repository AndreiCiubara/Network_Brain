// "Find wifey" computations (Phase 5). Pure and client-safe.
//
// Ground rule from the spec: this is about MY inputs (where I spend time, how much I go out,
// what I try). Gender is only ever aggregated per circle; nothing here ranks or lists
// individual women, and the connector ranking never looks at gender at all.
import type { Gender, InteractionKind } from "./constants";
import { betweenness, type Adjacency } from "./graph";
import { isoWeek } from "./health";

export interface CircleMember {
  id: number;
  gender: Gender | null;
  circles: { id: number; name: string }[];
}

export interface CircleMix {
  circleId: number;
  name: string;
  m: number;
  f: number;
  other: number;
  unknown: number;
  total: number;
  /** Share of women among members whose gender is set; null if fewer than 2 are set. */
  womenShare: number | null;
  /** My interactions with this circle's members in the recent window, per member. */
  recentPerMember: number;
  highlight: string | null;
}

/** A circle counts as mixed when at least this share of members (with gender set) are women. */
export const MIXED_THRESHOLD = 0.35;

/**
 * Gender mix per circle (circles with at least 2 members), plus a highlight on mixed
 * circles where I've spent less time than in a typical circle lately.
 */
export function genderMixByCircle(members: CircleMember[], recentByPerson: Map<number, number>): CircleMix[] {
  const rows = new Map<number, CircleMix>();
  for (const p of members) {
    for (const c of p.circles) {
      const r =
        rows.get(c.id) ??
        { circleId: c.id, name: c.name, m: 0, f: 0, other: 0, unknown: 0, total: 0, womenShare: null, recentPerMember: 0, highlight: null };
      r[p.gender ?? "unknown"]++;
      r.total++;
      r.recentPerMember += recentByPerson.get(p.id) ?? 0;
      rows.set(c.id, r);
    }
  }
  const out = [...rows.values()].filter((r) => r.total >= 2);
  for (const r of out) {
    const known = r.m + r.f + r.other;
    r.womenShare = known >= 2 ? r.f / known : null;
    r.recentPerMember = r.recentPerMember / r.total;
  }
  const sorted = out.map((r) => r.recentPerMember).sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : 0;
  for (const r of out) {
    if (r.womenShare != null && r.womenShare >= MIXED_THRESHOLD && r.recentPerMember <= median) {
      r.highlight =
        r.recentPerMember === 0
          ? "Mixed circle you haven't spent time with lately"
          : "Mixed circle you see less than your other circles";
    }
  }
  return out.sort((a, b) => Number(!!b.highlight) - Number(!!a.highlight) || b.total - a.total || a.name.localeCompare(b.name));
}

/** Network-wide gender split (counts only). */
export function overallMix(members: { gender: Gender | null }[]) {
  const mix = { m: 0, f: 0, other: 0, unknown: 0 };
  for (const p of members) mix[p.gender ?? "unknown"]++;
  return mix;
}

/** Deliberately has no gender: connectors are ranked on reach alone. */
export interface ConnectorInput {
  id: number;
  displayName: string;
  circles: { id: number; name: string }[];
}

export interface Connector {
  id: number;
  score: number;
  degree: number;
  circles: number;
  reasons: string[];
}

/**
 * People with large, varied networks: many links, sitting between groups (betweenness),
 * in several circles. Score = 0.4·links + 0.4·betweenness + 0.2·circles, each scaled to the max.
 */
export function connectors(people: ConnectorInput[], adj: Adjacency, limit = 8): Connector[] {
  const bc = betweenness(adj);
  const deg = (id: number) => adj.get(id)?.size ?? 0;
  const maxDeg = Math.max(1, ...people.map((p) => deg(p.id)));
  const maxBc = Math.max(1e-9, ...people.map((p) => bc.get(p.id) ?? 0));
  const maxCircles = Math.max(1, ...people.map((p) => p.circles.length));
  return people
    .filter((p) => deg(p.id) >= 2 || p.circles.length >= 2)
    .map((p) => {
      const d = deg(p.id);
      const b = bc.get(p.id) ?? 0;
      const reasons: string[] = [];
      if (d) reasons.push(`knows ${d} ${d === 1 ? "person" : "people"} in your network`);
      if (b > 0) reasons.push("links separate groups");
      if (p.circles.length >= 2) reasons.push(`in ${p.circles.map((c) => c.name).join(", ")}`);
      return {
        id: p.id,
        score: 0.4 * (d / maxDeg) + 0.4 * (b / maxBc) + 0.2 * (p.circles.length / maxCircles),
        degree: d,
        circles: p.circles.length,
        reasons,
      };
    })
    .sort((a, b) => b.score - a.score || a.id - b.id)
    .slice(0, limit);
}

export interface ExposureTargets {
  events: number;
  newPeople: number;
  conversations: number;
}
export const DEFAULT_EXPOSURE_TARGETS: ExposureTargets = { events: 1, newPeople: 2, conversations: 3 };

export interface ExposureWeek {
  week: string;
  events: number;
  newPeople: number;
  conversations: number;
}

const weekOf = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return isoWeek(new Date(y, m - 1, d));
};

/**
 * Per ISO week: events attended (interactions of kind `event`), new people met (people whose
 * first-ever interaction falls that week), and conversations started (manual log).
 */
export function weeklyExposure(
  interactions: { date: string; kind: InteractionKind; personIds: number[] }[],
  conversationDates: string[],
  weeks: string[],
): ExposureWeek[] {
  const rows = new Map(weeks.map((w) => [w, { week: w, events: 0, newPeople: 0, conversations: 0 }]));
  const firstSeen = new Map<number, string>();
  for (const i of interactions) {
    if (i.kind === "event") {
      const r = rows.get(weekOf(i.date));
      if (r) r.events++;
    }
    for (const pid of i.personIds) {
      const prev = firstSeen.get(pid);
      if (!prev || i.date < prev) firstSeen.set(pid, i.date);
    }
  }
  for (const date of firstSeen.values()) {
    const r = rows.get(weekOf(date));
    if (r) r.newPeople++;
  }
  for (const date of conversationDates) {
    const r = rows.get(weekOf(date));
    if (r) r.conversations++;
  }
  return [...rows.values()];
}

/** Totals for a date range (inclusive, YYYY-MM-DD): events, people first met, conversations started. */
export function periodExposure(
  interactions: { date: string; kind: InteractionKind; personIds: number[] }[],
  conversationDates: string[],
  from: string,
  to: string,
): Omit<ExposureWeek, "week"> {
  const inRange = (d: string) => d >= from && d <= to;
  const firstSeen = new Map<number, string>();
  let events = 0;
  for (const i of interactions) {
    if (i.kind === "event" && inRange(i.date)) events++;
    for (const pid of i.personIds) {
      const prev = firstSeen.get(pid);
      if (!prev || i.date < prev) firstSeen.set(pid, i.date);
    }
  }
  return {
    events,
    newPeople: [...firstSeen.values()].filter(inRange).length,
    conversations: conversationDates.filter(inRange).length,
  };
}
