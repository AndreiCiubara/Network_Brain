import { Dashboard } from "@/components/dashboard/dashboard";
import { getDb } from "@/server/db";
import { listReviews } from "@/server/repositories/review";

export default function DashboardPage() {
  return <Dashboard reviews={listReviews(getDb())} />;
}
