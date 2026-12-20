import { and, eq, isNull, or } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { RelationshipKind } from "@/core/constants";
import { pairKey } from "@/core/graph";
import type { DB } from "@/server/db";
import { introDismissal, person, type Relationship, relationship } from "@/server/db/schema";

/** Pairs are always stored low id first, so (a, b) and (b, a) are the same edge. */
const ordered = (a: number, b: number) => (a < b ? [a, b] : [b, a]) as [number, number];

export { MAX_GROUP_SIZE } from "@/core/constants";

import { MAX_GROUP_SIZE } from "@/core/constants";

export interface PersonRelationship {
  id: number;
  otherId: number;
  otherName: string;
  kind: RelationshipKind;
  strength: number;
  note: string | null;
}

/** Every edge between two non-archived people. */
export function listRelationships(db: DB): Relationship[] {
  const pa = alias(person, "pa");
  const pb = alias(person, "pb");
  return db
    .select({
      id: relationship.id,
      personAId: relationship.personAId,
      personBId: relationship.personBId,
      kind: relationship.kind,
      strength: relationship.strength,
      note: relationship.note,
    })
    .from(relationship)
    .innerJoin(pa, eq(pa.id, relationship.personAId))
    .innerJoin(pb, eq(pb.id, relationship.personBId))
    .where(and(isNull(pa.archivedAt), isNull(pb.archivedAt)))
    .all();
}

export function relationshipsFor(db: DB, personId: number): PersonRelationship[] {
  const rows = db
    .select()
    .from(relationship)
    .where(or(eq(relationship.personAId, personId), eq(relationship.personBId, personId)))
    .all();
  if (rows.length === 0) return [];
  const names = new Map(
    db
      .select({ id: person.id, name: person.displayName })
      .from(person)
      .all()
      .map((p) => [p.id, p.name]),
  );
  return rows
    .map((r) => {
      const otherId = r.personAId === personId ? r.personBId : r.personAId;
      return {
        id: r.id,
        otherId,
        otherName: names.get(otherId) ?? "?",
        kind: r.kind,
        strength: r.strength,
        note: r.note,
      };
    })
    .sort((x, y) => y.strength - x.strength || x.otherName.localeCompare(y.otherName));
}

/** Connects `personId` to each of `otherIds`. Existing edges are left as they are. Returns edges created. */
export function connect(
  db: DB,
  personId: number,
  otherIds: number[],
  kind: RelationshipKind = "friends",
  strength = 2,
): number {
  return db.transaction((tx) => {
    let created = 0;
    for (const other of new Set(otherIds)) {
      if (other === personId) continue;
      const [a, b] = ordered(personId, other);
      const r = tx
        .insert(relationship)
        .values({ personAId: a, personBId: b, kind, strength })
        .onConflictDoNothing()
        .run();
      created += r.changes;
    }
    return created;
  });
}

/** Marks everyone in `ids` as knowing each other (all pairs). Returns edges created. */
export function connectGroup(db: DB, ids: number[], kind: RelationshipKind = "friends"): number {
  const unique = [...new Set(ids)];
  if (unique.length > MAX_GROUP_SIZE) throw new Error(`Connect at most ${MAX_GROUP_SIZE} people at once`);
  return db.transaction((tx) => {
    let created = 0;
    for (let i = 0; i < unique.length; i++) {
      for (let j = i + 1; j < unique.length; j++) {
        const [a, b] = ordered(unique[i], unique[j]);
        created += tx
          .insert(relationship)
          .values({ personAId: a, personBId: b, kind })
          .onConflictDoNothing()
          .run().changes;
      }
    }
    return created;
  });
}

export function updateRelationship(
  db: DB,
  id: number,
  patch: Partial<{ kind: RelationshipKind; strength: number; note: string | null }>,
) {
  if (Object.keys(patch).length) db.update(relationship).set(patch).where(eq(relationship.id, id)).run();
}

export function deleteRelationship(db: DB, id: number) {
  db.delete(relationship).where(eq(relationship.id, id)).run();
}

export function dismissIntro(db: DB, x: number, y: number) {
  const [a, b] = ordered(x, y);
  db.insert(introDismissal).values({ personAId: a, personBId: b }).onConflictDoNothing().run();
}

export function listDismissedIntros(db: DB): string[] {
  return db
    .select({ a: introDismissal.personAId, b: introDismissal.personBId })
    .from(introDismissal)
    .all()
    .map(({ a, b }) => pairKey(a, b));
}
