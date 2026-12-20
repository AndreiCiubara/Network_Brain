import { sql } from "drizzle-orm";
import Papa from "papaparse";
import { z } from "zod";
import type { DB } from "@/server/db";
import { person, personCircle, tierChangeLog } from "@/server/db/schema";
import { ensureCircle } from "@/server/repositories/people";

const blankToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);

export const csvRowSchema = z.object({
  display_name: z.string().trim().min(1, "display_name is required"),
  original_label: z.preprocess(blankToNull, z.string().trim().nullable()).default(null),
  circles: z
    .preprocess(blankToNull, z.string().nullable())
    .default(null)
    .transform((v) =>
      v
        ? v
            .split(";")
            .map((c) => c.trim())
            .filter(Boolean)
        : [],
    ),
  tier: z.preprocess(
    (v) => (blankToNull(v) == null ? null : Number(v)),
    z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).nullable(),
  ),
  gender: z.preprocess(
    (v) => (typeof v === "string" ? blankToNull(v.trim().toLowerCase()) : v),
    z.enum(["m", "f", "other"]).nullable(),
  ),
  notes: z.preprocess(blankToNull, z.string().trim().nullable()).default(null),
});

export type CsvRow = z.infer<typeof csvRowSchema>;

export interface ParseResult {
  rows: CsvRow[];
  errors: { line: number; message: string }[];
}

export function parsePeopleCsv(text: string): ParseResult {
  const parsed = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });
  const rows: CsvRow[] = [];
  const errors: ParseResult["errors"] = [];
  for (const e of parsed.errors) errors.push({ line: (e.row ?? 0) + 2, message: e.message });
  parsed.data.forEach((raw, i) => {
    const r = csvRowSchema.safeParse(raw);
    if (r.success) rows.push(r.data);
    else
      errors.push({ line: i + 2, message: r.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; ") });
  });
  return { rows, errors };
}

/** Description built from the CSV: notes, plus the original label when it carries extra info. */
export function descriptionFor(row: CsvRow): string | null {
  const parts: string[] = [];
  if (row.notes) parts.push(row.notes);
  if (row.original_label && row.original_label !== row.display_name) parts.push(`Imported as: ${row.original_label}`);
  return parts.length ? parts.join("\n\n") : null;
}

export interface ImportResult {
  created: number;
  skipped: string[]; // display names already present
  circlesCreated: string[];
}

/**
 * Idempotent: people whose display_name already exists (case-insensitive) are skipped,
 * so re-running the seed never duplicates anyone.
 */
export function importPeople(db: DB, rows: CsvRow[]): ImportResult {
  const result: ImportResult = { created: 0, skipped: [], circlesCreated: [] };
  db.transaction((tx) => {
    const t = tx as unknown as DB;
    for (const row of rows) {
      const exists = t
        .select({ id: person.id })
        .from(person)
        .where(sql`lower(${person.displayName}) = lower(${row.display_name})`)
        .get();
      if (exists) {
        result.skipped.push(row.display_name);
        continue;
      }
      const isFamily = row.circles.some((c) => c.toLowerCase() === "family");
      const p = t
        .insert(person)
        .values({
          displayName: row.display_name,
          tier: row.tier,
          gender: row.gender,
          description: descriptionFor(row),
          isFamily,
        })
        .returning()
        .get();
      if (row.tier != null) {
        t.insert(tierChangeLog)
          .values({ personId: p.id, fromTier: null, toTier: row.tier, reason: "seed import" })
          .run();
      }
      for (const name of row.circles) {
        const c = ensureCircleTracked(t, name, result);
        t.insert(personCircle).values({ personId: p.id, circleId: c.id }).onConflictDoNothing().run();
      }
      result.created++;
    }
  });
  return result;
}

function ensureCircleTracked(db: DB, name: string, result: ImportResult) {
  const exists = db.all<{ id: number }>(sql`select id from circle where lower(name) = lower(${name.trim()})`);
  const c = ensureCircle(db, name);
  if (exists.length === 0) result.circlesCreated.push(c.name);
  return c;
}
