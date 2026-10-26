import { eq } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "./db";
import { setting } from "./db/schema";
import { DEFAULT_CADENCE, type Cadence } from "./scoring";

const days = z.number().int().min(1).max(3650);
export const cadenceSchema = z.object({ 1: days, 2: days, 3: days, 4: days });

export function getCadence(db: DB): Cadence {
  const row = db.select().from(setting).where(eq(setting.key, "cadence")).get();
  const parsed = cadenceSchema.safeParse(row?.value);
  return parsed.success ? parsed.data : DEFAULT_CADENCE;
}

export function setCadence(db: DB, cadence: Cadence) {
  const value = cadenceSchema.parse(cadence);
  db.insert(setting).values({ key: "cadence", value }).onConflictDoUpdate({ target: setting.key, set: { value } }).run();
}
