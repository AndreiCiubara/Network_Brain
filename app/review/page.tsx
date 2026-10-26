import { WeeklyReview } from "@/components/weekly-review";
import { getDb } from "@/lib/db";
import { listReviews } from "@/lib/review";

export default function ReviewPage() {
  return <WeeklyReview reviews={listReviews(getDb())} />;
}
