import { describe, expect, it } from "vitest";
import { openDb } from "@/server/db";
import { circle, person, personCircle, tierChangeLog } from "@/server/db/schema";
import { importPeople, parsePeopleCsv } from "@/server/repositories/csv-import";

const CSV = `display_name,original_label,circles,tier,gender,notes
Alex,Alex cousin,Family,,,cousin
Jane Doe,Jane Doe Bemacs,BEMACS; Chess ,2,F,
"Smith, John",John Smith,,,,"has, a comma"
Mattias,Mattias Bemacs & Bainsa,bemacs;BAINSA,,,
`;

describe("parsePeopleCsv", () => {
  it("parses rows, splits circles, normalizes blanks", () => {
    const { rows, errors } = parsePeopleCsv(CSV);
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toEqual({
      display_name: "Alex",
      original_label: "Alex cousin",
      circles: ["Family"],
      tier: null,
      gender: null,
      notes: "cousin",
    });
    expect(rows[1].circles).toEqual(["BEMACS", "Chess"]);
    expect(rows[1].tier).toBe(2);
    expect(rows[1].gender).toBe("f");
    expect(rows[2].display_name).toBe("Smith, John");
    expect(rows[2].notes).toBe("has, a comma");
  });

  it("reports invalid rows with line numbers", () => {
    const { rows, errors } = parsePeopleCsv(`display_name,original_label,circles,tier,gender,notes
,nobody,,,,
Bob,Bob,,7,,
Ok,Ok,,,,
`);
    expect(rows.map((r) => r.display_name)).toEqual(["Ok"]);
    expect(errors.map((e) => e.line)).toEqual([2, 3]);
  });
});

describe("importPeople", () => {
  it("creates people and circles, and is idempotent", () => {
    const db = openDb(":memory:");
    const { rows } = parsePeopleCsv(CSV);

    const first = importPeople(db, rows);
    expect(first.created).toBe(4);
    expect(first.circlesCreated).toEqual(["Family", "BEMACS", "Chess", "BAINSA"]);

    const people = db.select().from(person).all();
    const alex = people.find((p) => p.displayName === "Alex")!;
    expect(alex.isFamily).toBe(true);
    expect(alex.tier).toBeNull();
    expect(alex.description).toBe("cousin\n\nImported as: Alex cousin");
    expect(people.find((p) => p.displayName === "Mattias")!.isFamily).toBe(false);

    // "bemacs" matched the existing "BEMACS" circle case-insensitively
    expect(db.select().from(circle).all()).toHaveLength(4);
    expect(db.select().from(personCircle).all()).toHaveLength(5);

    // Only the pre-tiered row writes a tier log entry
    const log = db.select().from(tierChangeLog).all();
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ fromTier: null, toTier: 2, reason: "seed import" });

    const second = importPeople(db, rows);
    expect(second.created).toBe(0);
    expect(second.skipped).toHaveLength(4);
    expect(db.select().from(person).all()).toHaveLength(4);
  });

  it("imports the example seed file", async () => {
    const fs = await import("node:fs");
    const { rows, errors } = parsePeopleCsv(fs.readFileSync("seed/people.example.csv", "utf8"));
    expect(errors).toEqual([]);
    expect(importPeople(openDb(":memory:"), rows).created).toBe(rows.length);
  });
});

describe("aliasesFrom", () => {
  it("reads the original label back out of the description", async () => {
    const { aliasesFrom } = await import("@/server/repositories/people");
    expect(aliasesFrom("cousin\n\nImported as: Alex varu")).toEqual(["Alex varu"]);
    expect(aliasesFrom(null)).toEqual([]);
  });
});
