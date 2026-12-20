import { eq } from "drizzle-orm";
import { z } from "zod";
import { type Cadence, DEFAULT_CADENCE } from "@/core/scoring";
import type { DB } from "@/server/db";
import { setting } from "@/server/db/schema";

const days = z.number().int().min(1).max(3650);
export const cadenceSchema = z.object({ 1: days, 2: days, 3: days, 4: days });

export function getCadence(db: DB): Cadence {
  const row = db.select().from(setting).where(eq(setting.key, "cadence")).get();
  const parsed = cadenceSchema.safeParse(row?.value);
  return parsed.success ? parsed.data : DEFAULT_CADENCE;
}

export function setCadence(db: DB, cadence: Cadence) {
  const value = cadenceSchema.parse(cadence);
  db.insert(setting)
    .values({ key: "cadence", value })
    .onConflictDoUpdate({ target: setting.key, set: { value } })
    .run();
}

export const whatsappSchema = z.object({
  countryCode: z.string().regex(/^\d{1,4}$/),
  template: z.string().max(500),
});
export type WhatsAppSettings = z.infer<typeof whatsappSchema>;
export const DEFAULT_WHATSAPP: WhatsAppSettings = { countryCode: "39", template: "Hey {name}! " };

export function getWhatsApp(db: DB): WhatsAppSettings {
  const row = db.select().from(setting).where(eq(setting.key, "whatsapp")).get();
  const parsed = whatsappSchema.safeParse(row?.value);
  return parsed.success ? parsed.data : DEFAULT_WHATSAPP;
}

export function setWhatsApp(db: DB, value: WhatsAppSettings) {
  const v = whatsappSchema.parse(value);
  db.insert(setting)
    .values({ key: "whatsapp", value: v })
    .onConflictDoUpdate({ target: setting.key, set: { value: v } })
    .run();
}
