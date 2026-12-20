import { describe, expect, it } from "vitest";
import { openDb } from "@/server/db";
import { archivePerson, createPerson, getPersonDetail, listPeople } from "@/server/repositories/people";
import {
  connect,
  connectGroup,
  deleteRelationship,
  dismissIntro,
  listDismissedIntros,
  listRelationships,
  MAX_GROUP_SIZE,
  updateRelationship,
} from "@/server/repositories/relationships";

function setup() {
  const db = openDb(":memory:");
  const [a, b, c, d] = ["Ana", "Bo", "Cy", "Di"].map((n) => createPerson(db, n).id);
  return { db, a, b, c, d };
}

describe("relationships", () => {
  it("stores one edge per pair regardless of direction", () => {
    const { db, a, b, c } = setup();
    expect(connect(db, b, [a, c, c, b])).toBe(2); // self and duplicate ignored
    expect(connect(db, a, [b], "family")).toBe(0); // b–a already exists
    const rels = listRelationships(db);
    expect(rels).toHaveLength(2);
    expect(rels.every((r) => r.personAId < r.personBId)).toBe(true);
    expect(rels.find((r) => r.personBId === b)!.kind).toBe("friends"); // untouched
  });

  it("shows edges from both sides in the person detail, strongest first", () => {
    const { db, a, b, c } = setup();
    connect(db, a, [b]);
    connect(db, c, [a], "family", 3);
    const rels = getPersonDetail(db, a)!.relationships;
    expect(rels.map((r) => [r.otherName, r.kind, r.strength])).toEqual([
      ["Cy", "family", 3],
      ["Bo", "friends", 2],
    ]);
    expect(getPersonDetail(db, b)!.relationships[0].otherName).toBe("Ana");
  });

  it("connects a whole group and enforces the size cap", () => {
    const { db, a, b, c, d } = setup();
    connect(db, a, [b]);
    expect(connectGroup(db, [a, b, c, d], "classmates")).toBe(5); // 6 pairs, 1 existed
    expect(listRelationships(db)).toHaveLength(6);
    expect(() =>
      connectGroup(
        db,
        Array.from({ length: MAX_GROUP_SIZE + 1 }, (_, i) => i + 1),
      ),
    ).toThrow();
  });

  it("updates, deletes and hides edges to archived people", () => {
    const { db, a, b, c } = setup();
    connect(db, a, [b, c]);
    const [first] = listRelationships(db);
    updateRelationship(db, first.id, { strength: 3, note: "flatmates" });
    expect(listRelationships(db).find((r) => r.id === first.id)).toMatchObject({ strength: 3, note: "flatmates" });
    archivePerson(db, c, true);
    expect(listRelationships(db)).toHaveLength(1);
    deleteRelationship(db, first.id);
    expect(listRelationships(db)).toHaveLength(0);
  });

  it("records dismissed intros as ordered pairs", () => {
    const { db, a, b } = setup();
    dismissIntro(db, b, a);
    dismissIntro(db, a, b);
    expect(listDismissedIntros(db)).toEqual([`${a}-${b}`]);
  });

  it("exposes interests on the summary", () => {
    const db = openDb(":memory:");
    const p = createPerson(db, "Ana");
    expect(listPeople(db).find((x) => x.id === p.id)!.interests).toEqual([]);
  });
});
