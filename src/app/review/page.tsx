import { WeeklyReview } from "@/components/review/weekly-review";
import { getDb } from "@/server/db";
import { listReviews } from "@/server/repositories/review";

export default function ReviewPage() {
  return <WeeklyReview reviews={listReviews(getDb())} />;
}
