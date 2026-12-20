import { describe, expect, it } from "vitest";
import {
  circleDiversity,
  circleShare,
  type InteractionRecord,
  interactionsPerWeek,
  lastMonths,
  lastQuarters,
  lastWeeks,
  newPeoplePerMonth,
  promotionsAndDemotions,
  quarterOf,
  tierCountsOverTime,
} from "@/core/metrics";

const today = new Date(2026, 9, 26); // Mon 2026-10-26

describe("period keys", () => {
  it("lists months, weeks and quarters oldest first, crossing year ends", () => {
    expect(lastMonths(today, 3)).toEqual(["2026-08", "2026-09", "2026-10"]);
    expect(lastMonths(new Date(2026, 0, 15), 2)).toEqual(["2025-12", "2026-01"]);
    expect(lastWeeks(today, 3)).toEqual(["2026-W42", "2026-W43", "2026-W44"]);
    expect(lastQuarters(today, 3)).toEqual(["2026-Q2", "2026-Q3", "2026-Q4"]);
    expect(quarterOf("2026-01-31")).toBe("2026-Q1");
  });
});

describe("tierCountsOverTime", () => {
  it("replays the log month by month and respects creation and archiving", () => {
    const people = [
      { id: 1, tier: 1 as const, createdAt: "2026-08-10T10:00:00Z", archivedAt: null },
      { id: 2, tier: 3 as const, createdAt: "2026-08-10T10:00:00Z", archivedAt: null },
      { id: 3, tier: null, createdAt: "2026-09-05T10:00:00Z", archivedAt: null },
      { id: 4, tier: 2 as const, createdAt: "2026-08-01T10:00:00Z", archivedAt: "2026-09-20T00:00:00Z" },
    ];
    const log = [
      { personId: 1, fromTier: null, toTier: 2 as const, changedAt: "2026-08-12T00:00:00Z" },
      { personId: 1, fromTier: 2 as const, toTier: 1 as const, changedAt: "2026-10-02T00:00:00Z" }, // promoted in Oct
      { personId: 2, fromTier: null, toTier: 3 as const, changedAt: "2026-09-01T00:00:00Z" }, // untriaged in Aug
      { personId: 4, fromTier: null, toTier: 2 as const, changedAt: "2026-08-02T00:00:00Z" },
    ];
    expect(tierCountsOverTime(people, log, ["2026-07", "2026-08", "2026-09", "2026-10"])).toEqual([
      { month: "2026-07", t1: 0, t2: 0, t3: 0, t4: 0, untriaged: 0 },
      { month: "2026-08", t1: 0, t2: 2, t3: 0, t4: 0, untriaged: 1 },
      { month: "2026-09", t1: 0, t2: 1, t3: 1, t4: 0, untriaged: 1 }, // 4 archived
      { month: "2026-10", t1: 1, t2: 0, t3: 1, t4: 0, untriaged: 1 },
    ]);
  });
});

describe("promotionsAndDemotions", () => {
  it("counts moves between tiers per quarter, ignoring triage", () => {
    const out = promotionsAndDemotions(
      [
        { personId: 1, fromTier: null, toTier: 2, changedAt: "2026-07-01T00:00:00Z" }, // triage
        { personId: 1, fromTier: 2, toTier: 1, changedAt: "2026-08-01T00:00:00Z" },
        { personId: 2, fromTier: 1, toTier: 3, changedAt: "2026-10-03T00:00:00Z" },
        { personId: 3, fromTier: 4, toTier: 2, changedAt: "2026-10-04T00:00:00Z" },
        { personId: 4, fromTier: 2, toTier: null, changedAt: "2026-10-05T00:00:00Z" }, // un-triaged
        { personId: 5, fromTier: 2, toTier: 1, changedAt: "2025-01-01T00:00:00Z" }, // out of range
      ],
      ["2026-Q3", "2026-Q4"],
    );
    expect(out).toEqual([
      { quarter: "2026-Q3", promotions: 1, demotions: 0 },
      { quarter: "2026-Q4", promotions: 1, demotions: -1 },
    ]);
  });
});

describe("newPeoplePerMonth", () => {
  it("buckets by created month", () => {
    const people = [
      { id: 1, tier: null, createdAt: "2026-09-30T23:00:00Z", archivedAt: null },
      { id: 2, tier: null, createdAt: "2026-10-01T08:00:00Z", archivedAt: null },
      { id: 3, tier: null, createdAt: "2026-10-20T08:00:00Z", archivedAt: "2026-10-21T00:00:00Z" },
    ];
    expect(newPeoplePerMonth(people, ["2026-09", "2026-10"])).toEqual([
      { month: "2026-09", people: 1 },
      { month: "2026-10", people: 2 },
    ]);
  });
});

const ints: InteractionRecord[] = [
  { id: 1, date: "2026-10-26", kind: "one_on_one", personIds: [1] },
  { id: 2, date: "2026-10-25", kind: "group", personIds: [1, 2, 3] }, // Sunday → W43
  { id: 3, date: "2026-10-20", kind: "message", personIds: [2] },
  { id: 4, date: "2026-10-19", kind: "call", personIds: [3] },
  { id: 5, date: "2026-09-10", kind: "event", personIds: [1, 4] },
];

describe("interactionsPerWeek", () => {
  it("counts interactions (not participants) per ISO week in three groups", () => {
    expect(interactionsPerWeek(ints, ["2026-W43", "2026-W44"])).toEqual([
      { week: "2026-W43", inPerson: 1, groups: 1, messages: 1 },
      { week: "2026-W44", inPerson: 1, groups: 0, messages: 0 },
    ]);
  });
});

describe("circle diversity", () => {
  const circle = new Map([
    [1, "BEMACS"],
    [2, "BEMACS"],
    [3, "Chess"],
    [4, "Family"],
  ]);

  it("is 1 for a single circle and grows as time spreads out", () => {
    const out = circleDiversity(ints, circle, ["2026-08", "2026-09", "2026-10"]);
    expect(out[0]).toEqual({ month: "2026-08", effectiveCircles: 0, circlesTouched: 0 });
    expect(out[1]).toEqual({ month: "2026-09", effectiveCircles: 2, circlesTouched: 2 }); // even split
    expect(out[2].circlesTouched).toBe(2);
    expect(out[2].effectiveCircles).toBeGreaterThan(1);
    expect(out[2].effectiveCircles).toBeLessThan(2); // BEMACS 4 touches vs Chess 2
    const one = circleDiversity([{ id: 9, date: "2026-10-01", kind: "group", personIds: [1, 2] }], circle, ["2026-10"]);
    expect(one[0].effectiveCircles).toBe(1);
  });

  it("shares time per circle since a date, including people with no circle", () => {
    const out = circleShare(
      [...ints, { id: 6, date: "2026-10-22", kind: "message", personIds: [99] }],
      circle,
      "2026-10-01",
    );
    expect(out.map((r) => [r.circle, r.count])).toEqual([
      ["BEMACS", 4],
      ["Chess", 2],
      ["No circle", 1],
    ]);
    expect(out.reduce((s, r) => s + r.share, 0)).toBeCloseTo(1);
  });
});
