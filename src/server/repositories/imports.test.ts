import { describe, expect, it } from "vitest";
import { openDb } from "@/server/db";
import { interaction } from "@/server/db/schema";
import { importMessageDays } from "@/server/repositories/imports";
import { addHandle, createPerson, listPeople, logInteraction } from "@/server/repositories/people";
import { getWhatsApp, setWhatsApp } from "@/server/repositories/settings";

describe("importMessageDays", () => {
  it("creates message interactions per day and is idempotent", () => {
    const db = openDb(":memory:");
    const a = createPerson(db, "Ana").id;
    const b = createPerson(db, "Bo").id;
    logInteraction(db, { date: "2026-10-02", kind: "message", personIds: [a] }); // already logged by hand

    const days = [
      { date: "2026-10-01", personIds: [a, b], messages: 5 },
      { date: "2026-10-02", personIds: [a, b], messages: 1 },
    ];
    expect(importMessageDays(db, days)).toEqual({ created: 3, skipped: 1 });
    expect(importMessageDays(db, days)).toEqual({ created: 0, skipped: 4 });

    const rows = db.select().from(interaction).all();
    expect(rows).toHaveLength(3); // 1 manual + 2 imported
    expect(rows.filter((r) => r.source === "whatsapp_import").map((r) => r.note)).toEqual([
      "WhatsApp · 5 messages",
      "WhatsApp · 1 message",
    ]);
    expect(listPeople(db).find((p) => p.id === b)!.lastContact).toBe("2026-10-02");
  });
});

describe("contact handles on the summary", () => {
  it("prefers WhatsApp over phone, primary over not", () => {
    const db = openDb(":memory:");
    const a = createPerson(db, "Ana").id;
    addHandle(db, a, "phone", "+39 111");
    addHandle(db, a, "email", "ana@example.com");
    expect(listPeople(db)[0]).toMatchObject({ waPhone: "+39 111", email: "ana@example.com" });
    addHandle(db, a, "whatsapp", "+39 222");
    expect(listPeople(db)[0].waPhone).toBe("+39 222");
  });
});

describe("WhatsApp settings", () => {
  it("defaults and validates", () => {
    const db = openDb(":memory:");
    expect(getWhatsApp(db)).toEqual({ countryCode: "39", template: "Hey {name}! " });
    setWhatsApp(db, { countryCode: "40", template: "Salut {name}" });
    expect(getWhatsApp(db).countryCode).toBe("40");
    expect(() => setWhatsApp(db, { countryCode: "+40", template: "" })).toThrow();
  });
});

describe("applyMatches", () => {
  it("adds missing handles, fills company/position, and creates new people", async () => {
    const { applyMatches, handleKey } = await import("@/server/repositories/imports");
    const { getPersonDetail } = await import("@/server/repositories/people");
    const db = openDb(":memory:");
    const a = createPerson(db, "Renzo").id;
    addHandle(db, a, "linkedin", "https://www.linkedin.com/in/renzo/");

    const r = applyMatches(db, [
      {
        personId: a,
        handles: [
          { kind: "linkedin", value: "http://linkedin.com/in/renzo" }, // same as existing
          { kind: "email", value: "renzo@acme.com" },
        ],
        company: "Acme",
        position: "Analyst",
      },
      {
        createName: "Jane Doe",
        howMet: "LinkedIn",
        handles: [{ kind: "linkedin", value: "https://linkedin.com/in/jane" }],
      },
      { handles: [] }, // neither id nor name: ignored
    ]);
    expect(r).toEqual({ created: 1, updated: 1, handlesAdded: 2 });
    const d = getPersonDetail(db, a)!;
    expect(d.person).toMatchObject({ company: "Acme", position: "Analyst" });
    expect(d.handles.map((h) => h.kind).sort()).toEqual(["email", "linkedin"]);
    const jane = listPeople(db).find((p) => p.displayName === "Jane Doe")!;
    expect(jane.tier).toBeNull();
    expect(handleKey("phone", "+39 333 1")).toBe(handleKey("whatsapp", "0039 3331"));
  });
});
