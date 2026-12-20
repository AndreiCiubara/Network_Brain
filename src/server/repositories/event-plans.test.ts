import { describe, expect, it } from "vitest";
import { openDb } from "@/server/db";
import {
  completeEvent,
  createEvent,
  deleteEvent,
  listEvents,
  removeInvitee,
  setInvitee,
  updateEvent,
} from "@/server/repositories/event-plans";
import { createPerson, getPersonDetail } from "@/server/repositories/people";

describe("event plans", () => {
  it("tracks invitees and logs an event interaction once when done", () => {
    const db = openDb(":memory:");
    const [a, b, c] = ["Ana", "Bo", "Cy"].map((n) => createPerson(db, n).id);
    const e = createEvent(db, { title: "Dinner at Crema", date: "2026-11-07" });
    expect(e.status).toBe("planned");

    setInvitee(db, e.id, [a, b, c], "invited");
    setInvitee(db, e.id, [a, b], "going");
    setInvitee(db, e.id, [c], "declined");
    expect(listEvents(db)[0].invitees).toEqual([
      { personId: a, status: "going" },
      { personId: b, status: "going" },
      { personId: c, status: "declined" },
    ]);

    expect(completeEvent(db, e.id, "2026-11-08")).toBe(2);
    expect(completeEvent(db, e.id, "2026-11-08")).toBe(0);
    const ana = getPersonDetail(db, a)!;
    expect(ana.interactions).toHaveLength(1);
    expect(ana.interactions[0]).toMatchObject({
      date: "2026-11-07",
      kind: "event",
      note: "Dinner at Crema",
      with: ["Bo"],
    });
    expect(getPersonDetail(db, c)!.interactions).toHaveLength(0);
    expect(listEvents(db)[0].status).toBe("done");
  });

  it("uses today's date for undated events, sorts upcoming first, and deletes cleanly", () => {
    const db = openDb(":memory:");
    const a = createPerson(db, "Ana").id;
    const idea = createEvent(db, { title: "Climbing someday" });
    const soon = createEvent(db, { title: "Chess night", date: "2026-11-01" });
    const later = createEvent(db, { title: "Ski trip", date: "2027-01-15" });
    expect(idea.status).toBe("idea");
    expect(listEvents(db).map((e) => e.title)).toEqual(["Chess night", "Ski trip", "Climbing someday"]);

    setInvitee(db, idea.id, [a], "going");
    completeEvent(db, idea.id, "2026-10-26");
    expect(listEvents(db).at(-1)).toMatchObject({ title: "Climbing someday", date: "2026-10-26", status: "done" });

    updateEvent(db, later.id, { title: "Ski weekend" });
    removeInvitee(db, idea.id, a);
    deleteEvent(db, soon.id);
    expect(listEvents(db).map((e) => e.title)).toEqual(["Ski weekend", "Climbing someday"]);
  });
});
