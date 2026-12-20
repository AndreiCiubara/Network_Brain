import { EventsPlanner } from "@/components/events/events-planner";
import { getDb } from "@/server/db";
import { listEvents } from "@/server/repositories/event-plans";
import { listRelationships } from "@/server/repositories/relationships";

export default function EventsPage() {
  const db = getDb();
  return <EventsPlanner events={listEvents(db)} edges={listRelationships(db)} />;
}
