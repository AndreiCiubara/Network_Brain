import { describe, expect, it } from "vitest";
import { openDb } from "./db";
import {
  createOpportunity,
  createReflection,
  deleteConversation,
  deleteOpportunity,
  getExposureTargets,
  listConversations,
  listOpportunities,
  listReflections,
  logConversation,
  setExposureTargets,
  updateOpportunity,
} from "./social-data";

describe("social data", () => {
  it("stores exposure targets with defaults and validation", () => {
    const db = openDb(":memory:");
    expect(getExposureTargets(db)).toEqual({ events: 1, newPeople: 2, conversations: 3 });
    setExposureTargets(db, { events: 2, newPeople: 3, conversations: 5 });
    expect(getExposureTargets(db).conversations).toBe(5);
    expect(() => setExposureTargets(db, { events: -1, newPeople: 0, conversations: 0 })).toThrow();
  });

  it("logs and removes conversations, newest first", () => {
    const db = openDb(":memory:");
    logConversation(db, "2026-10-20", "salsa class");
    const b = logConversation(db, "2026-10-26");
    expect(listConversations(db).map((c) => c.date)).toEqual(["2026-10-26", "2026-10-20"]);
    deleteConversation(db, b.id);
    expect(listConversations(db)).toHaveLength(1);
  });

  it("orders opportunities keep → idea → tried → drop", () => {
    const db = openDb(":memory:");
    const salsa = createOpportunity(db, "Salsa class");
    const choir = createOpportunity(db, "University choir", "Tuesdays");
    const hike = createOpportunity(db, "CAI hiking group");
    updateOpportunity(db, salsa.id, { status: "keep" });
    updateOpportunity(db, hike.id, { status: "drop" });
    expect(listOpportunities(db).map((o) => [o.title, o.status])).toEqual([
      ["Salsa class", "keep"],
      ["University choir", "idea"],
      ["CAI hiking group", "drop"],
    ]);
    deleteOpportunity(db, choir.id);
    expect(listOpportunities(db)).toHaveLength(2);
  });

  it("keeps reflections newest first", () => {
    const db = openDb(":memory:");
    createReflection(db, { date: "2026-10-10", setting: "House party", rating: 1, note: "Too loud to talk" });
    createReflection(db, { date: "2026-10-24", setting: "Board-game night", rating: 3, note: "Easy to chat between rounds" });
    expect(listReflections(db).map((r) => r.setting)).toEqual(["Board-game night", "House party"]);
  });
});
