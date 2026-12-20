import { asc, eq } from "drizzle-orm";
import type { InteractionRecord, PersonHistory, TierLogEntry } from "@/core/metrics";
import type { DB } from "@/server/db";
import { circle, interaction, interactionParticipant, person, personCircle, tierChangeLog } from "@/server/db/schema";

export interface MetricsData {
  people: PersonHistory[];
  log: TierLogEntry[];
  interactions: InteractionRecord[];
  /** person id → primary (oldest) circle name */
  primaryCircle: Map<number, string>;
}

/** Everything the metrics need, in four queries. Archived people's history is kept for past months. */
export function loadMetricsData(db: DB): MetricsData {
  const people = db
    .select({ id: person.id, tier: person.tier, createdAt: person.createdAt, archivedAt: person.archivedAt })
    .from(person)
    .all();
  const log = db
    .select({
      personId: tierChangeLog.personId,
      fromTier: tierChangeLog.fromTier,
      toTier: tierChangeLog.toTier,
      changedAt: tierChangeLog.changedAt,
    })
    .from(tierChangeLog)
    .orderBy(asc(tierChangeLog.id))
    .all();
  const rows = db
    .select({
      id: interaction.id,
      date: interaction.date,
      kind: interaction.kind,
      personId: interactionParticipant.personId,
    })
    .from(interaction)
    .innerJoin(interactionParticipant, eq(interactionParticipant.interactionId, interaction.id))
    .all();
  const byId = new Map<number, InteractionRecord>();
  for (const r of rows) {
    if (!byId.has(r.id)) byId.set(r.id, { id: r.id, date: r.date, kind: r.kind, personIds: [] });
    byId.get(r.id)!.personIds.push(r.personId);
  }
  const memberships = db
    .select({ personId: personCircle.personId, name: circle.name })
    .from(personCircle)
    .innerJoin(circle, eq(circle.id, personCircle.circleId))
    .orderBy(asc(circle.id))
    .all();
  const primaryCircle = new Map<number, string>();
  for (const m of memberships) if (!primaryCircle.has(m.personId)) primaryCircle.set(m.personId, m.name);
  return { people, log, interactions: [...byId.values()], primaryCircle };
}
