import { EventsPlanner } from "@/components/events-planner";
import { getDb } from "@/lib/db";
import { listEvents } from "@/lib/event-plans";
import { listRelationships } from "@/lib/relationships";

export default function EventsPage() {
  const db = getDb();
  return <EventsPlanner events={listEvents(db)} edges={listRelationships(db)} />;
}
