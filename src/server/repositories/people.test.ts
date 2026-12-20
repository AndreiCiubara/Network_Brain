import { describe, expect, it } from "vitest";
import { openDb } from "@/server/db";
import { tierChangeLog } from "@/server/db/schema";
import {
  addHandle,
  bulkEditCircle,
  createPerson,
  getPersonDetail,
  listPeople,
  logInteraction,
  setPrimaryHandle,
  setTier,
  undoLastTierChange,
} from "@/server/repositories/people";

describe("tier changes", () => {
  it("logs every change, skips no-ops, and undo removes the log row", () => {
    const db = openDb(":memory:");
    const p = createPerson(db, "Tudor");
    expect(setTier(db, p.id, 1, "triage")).toBe(true);
    expect(setTier(db, p.id, 1)).toBe(false);
    expect(setTier(db, p.id, 2, "  ")).toBe(true);
    const log = db.select().from(tierChangeLog).all();
    expect(log.map((l) => [l.fromTier, l.toTier, l.reason])).toEqual([
      [null, 1, "triage"],
      [1, 2, null],
    ]);

    undoLastTierChange(db, p.id);
    expect(getPersonDetail(db, p.id)!.person.tier).toBe(1);
    expect(db.select().from(tierChangeLog).all()).toHaveLength(1);
  });
});

describe("listPeople", () => {
  it("computes score, status and last contact from interactions", () => {
    const db = openDb(":memory:");
    const today = new Date(2026, 9, 26);
    const a = createPerson(db, "A", 1);
    const b = createPerson(db, "B", 1);
    createPerson(db, "C", 1);
    logInteraction(db, { date: "2026-10-26", kind: "one_on_one", personIds: [a.id, b.id] });
    logInteraction(db, { date: "2026-10-01", kind: "call", personIds: [b.id] });

    const byName = Object.fromEntries(listPeople(db, today).map((p) => [p.displayName, p]));
    expect(byName.A).toMatchObject({ score: 25, status: "healthy", lastContact: "2026-10-26" });
    expect(byName.B.score).toBeGreaterThan(25);
    expect(byName.C).toMatchObject({ score: 0, status: "at_risk", lastContact: null });
  });
});

describe("circles and handles", () => {
  it("bulk adds/removes circles and keeps one primary handle per kind", () => {
    const db = openDb(":memory:");
    const a = createPerson(db, "A");
    const b = createPerson(db, "B");
    bulkEditCircle(db, [a.id, b.id], "Chess", "add");
    bulkEditCircle(db, [a.id, b.id], "chess", "add");
    expect(listPeople(db).every((p) => p.circles.length === 1)).toBe(true);
    bulkEditCircle(db, [a.id], "CHESS", "remove");
    expect(listPeople(db).find((p) => p.id === a.id)!.circles).toEqual([]);

    const h1 = addHandle(db, a.id, "phone", "+39 1");
    const h2 = addHandle(db, a.id, "phone", "+39 2");
    expect([h1.isPrimary, h2.isPrimary]).toEqual([true, false]);
    setPrimaryHandle(db, h2.id);
    const handles = getPersonDetail(db, a.id)!.handles;
    expect(handles.find((h) => h.id === h2.id)!.isPrimary).toBe(true);
    expect(handles.find((h) => h.id === h1.id)!.isPrimary).toBe(false);
  });
});
