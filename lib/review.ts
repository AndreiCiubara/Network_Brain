import { desc } from "drizzle-orm";
import type { DB } from "./db";
import { weeklyReview, type WeeklyReview } from "./db/schema";
import { isoWeek } from "./health";

export function listReviews(db: DB, limit = 52): WeeklyReview[] {
  return db.select().from(weeklyReview).orderBy(desc(weeklyReview.id)).limit(limit).all();
}

export function completeReview(
  db: DB,
  input: { pingIds: number[]; oneOnOneId: number | null; note?: string | null },
  now: Date = new Date(),
): WeeklyReview {
  return db
    .insert(weeklyReview)
    .values({
      completedAt: now.toISOString(),
      week: isoWeek(now),
      pingIds: [...new Set(input.pingIds)],
      oneOnOneId: input.oneOnOneId,
      note: input.note || null,
    })
    .returning()
    .get();
}
