import { describe, expect, it } from "vitest";
import { openDb } from "@/server/db";
import { createPerson, listPeople, logInteraction } from "@/server/repositories/people";
import { completeReview, listReviews } from "@/server/repositories/review";
import { DEFAULT_CADENCE } from "@/core/scoring";
import { getCadence, setCadence } from "@/server/repositories/settings";

const today = new Date(2026, 9, 26);

describe("cadence setting", () => {
  it("defaults, persists, and drives status everywhere", () => {
    const db = openDb(":memory:");
    expect(getCadence(db)).toEqual(DEFAULT_CADENCE);

    const p = createPerson(db, "Tudor", 1);
    logInteraction(db, { date: "2026-10-16", kind: "call", personIds: [p.id] }); // 10 days ago
    expect(listPeople(db, today)[0].status).toBe("healthy");

    setCadence(db, { 1: 7, 2: 30, 3: 90, 4: 60 });
    expect(getCadence(db)[1]).toBe(7);
    expect(listPeople(db, today)[0].status).toBe("overdue");

    expect(() => setCadence(db, { 1: 0, 2: 30, 3: 90, 4: 60 })).toThrow();
  });
});

describe("weekly reviews", () => {
  it("stores the ISO week and de-duplicated picks, newest first", () => {
    const db = openDb(":memory:");
    const a = createPerson(db, "A");
    completeReview(db, { pingIds: [a.id, a.id], oneOnOneId: a.id }, new Date(2026, 9, 19));
    completeReview(db, { pingIds: [], oneOnOneId: null, note: "quiet week" }, today);
    const reviews = listReviews(db);
    expect(reviews.map((r) => r.week)).toEqual(["2026-W44", "2026-W43"]);
    expect(reviews[1]).toMatchObject({ pingIds: [a.id], oneOnOneId: a.id });
    expect(reviews[0].note).toBe("quiet week");
  });
});

describe("summary fields", () => {
  it("tracks the last one-on-one separately from last contact", () => {
    const db = openDb(":memory:");
    const p = createPerson(db, "Vlad", 2);
    logInteraction(db, { date: "2026-10-01", kind: "one_on_one", personIds: [p.id] });
    logInteraction(db, { date: "2026-10-20", kind: "message", personIds: [p.id] });
    expect(listPeople(db, today)[0]).toMatchObject({ lastContact: "2026-10-20", lastOneOnOne: "2026-10-01" });
  });
});
