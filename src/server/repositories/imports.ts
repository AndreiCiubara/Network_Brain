import { and, eq, inArray } from "drizzle-orm";
import type { MessageDay } from "@/core/parsers/whatsapp";
import type { DB } from "@/server/db";
import { contactHandle, type HandleKind, interaction, interactionParticipant, person } from "@/server/db/schema";

export interface ImportResult {
  created: number;
  skipped: number;
}

/**
 * Creates one `message` interaction per day (source whatsapp_import). People who already
 * have a message logged that day are left out, so re-importing the same chat is a no-op.
 * Only dates and counts are stored — never message text.
 */
export function importMessageDays(db: DB, days: MessageDay[]): ImportResult {
  return db.transaction((tx) => {
    let created = 0;
    let skipped = 0;
    for (const day of days) {
      const already = new Set(
        tx
          .select({ personId: interactionParticipant.personId })
          .from(interactionParticipant)
          .innerJoin(interaction, eq(interaction.id, interactionParticipant.interactionId))
          .where(
            and(
              eq(interaction.date, day.date),
              eq(interaction.kind, "message"),
              inArray(interactionParticipant.personId, day.personIds),
            ),
          )
          .all()
          .map((r) => r.personId),
      );
      const fresh = day.personIds.filter((id) => !already.has(id));
      skipped += day.personIds.length - fresh.length;
      if (fresh.length === 0) continue;
      const i = tx
        .insert(interaction)
        .values({
          date: day.date,
          kind: "message",
          source: "whatsapp_import",
          note: `WhatsApp · ${day.messages} message${day.messages === 1 ? "" : "s"}`,
        })
        .returning()
        .get();
      for (const personId of fresh) tx.insert(interactionParticipant).values({ interactionId: i.id, personId }).run();
      created += fresh.length;
    }
    return { created, skipped };
  });
}

export interface MatchApplication {
  /** Existing person to update, or omit and give `createName` to add someone new (untriaged). */
  personId?: number;
  createName?: string;
  howMet?: string | null;
  handles: { kind: HandleKind; value: string }[];
  company?: string | null;
  position?: string | null;
}

/** Comparable form of a handle so re-imports don't add "the same" phone or URL twice. */
export function handleKey(kind: HandleKind, value: string): string {
  const v = value.trim().toLowerCase();
  if (kind === "phone" || kind === "whatsapp") return `tel:${v.replace(/\D/g, "").replace(/^00/, "")}`;
  if (kind === "linkedin" || kind === "instagram")
    return `${kind}:${v.replace(/^https?:\/\/(www\.)?/, "").replace(/\/+$/, "")}`;
  return `${kind}:${v}`;
}

/**
 * Applies confirmed import matches (LinkedIn, Google Contacts): adds missing handles and
 * fills company/position. Handles that already exist are left alone.
 */
export function applyMatches(db: DB, items: MatchApplication[]) {
  return db.transaction((tx) => {
    let created = 0;
    let updated = 0;
    let handlesAdded = 0;
    for (const item of items) {
      let personId = item.personId;
      if (personId == null) {
        if (!item.createName?.trim()) continue;
        personId = tx
          .insert(person)
          .values({ displayName: item.createName.trim(), howMet: item.howMet ?? null })
          .returning()
          .get().id;
        created++;
      } else {
        updated++;
      }
      const existing = new Set(
        tx
          .select()
          .from(contactHandle)
          .where(eq(contactHandle.personId, personId))
          .all()
          .map((h) => handleKey(h.kind, h.value)),
      );
      for (const h of item.handles) {
        const key = handleKey(h.kind, h.value);
        if (!h.value.trim() || existing.has(key)) continue;
        existing.add(key);
        const hasPrimary = tx
          .select({ id: contactHandle.id })
          .from(contactHandle)
          .where(
            and(
              eq(contactHandle.personId, personId),
              eq(contactHandle.kind, h.kind),
              eq(contactHandle.isPrimary, true),
            ),
          )
          .get();
        tx.insert(contactHandle)
          .values({ personId, kind: h.kind, value: h.value.trim(), isPrimary: !hasPrimary })
          .run();
        handlesAdded++;
      }
      const patch: { company?: string; position?: string; updatedAt: string } = { updatedAt: new Date().toISOString() };
      if (item.company) patch.company = item.company;
      if (item.position) patch.position = item.position;
      if (patch.company || patch.position) tx.update(person).set(patch).where(eq(person.id, personId)).run();
    }
    return { created, updated, handlesAdded };
  });
}
