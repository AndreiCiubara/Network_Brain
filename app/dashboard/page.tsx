import { Dashboard } from "@/components/dashboard";
import { getDb } from "@/lib/db";
import { listReviews } from "@/lib/review";

export default function DashboardPage() {
  return <Dashboard reviews={listReviews(getDb())} />;
}
