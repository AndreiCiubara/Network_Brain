import { WifeyView } from "@/components/wifey-view";
import { getDb } from "@/lib/db";
import { buildAdjacency } from "@/lib/graph";
import { lastWeeks } from "@/lib/metrics";
import { loadMetricsData } from "@/lib/metrics-data";
import { listPeople } from "@/lib/people";
import { listRelationships } from "@/lib/relationships";
import { connectors, genderMixByCircle, overallMix, periodExposure, weeklyExposure } from "@/lib/social";
import { getExposureTargets, listConversations, listOpportunities, listReflections } from "@/lib/social-data";
import { todayIso } from "@/lib/utils";

export default function WifeyPage() {
  const db = getDb();
  const today = new Date();
  const people = listPeople(db);
  const { interactions } = loadMetricsData(db);
  const conversations = listConversations(db);
  const conversationDates = conversations.map((c) => c.date);

  // My interactions per person over the last 90 days, for "time spent per circle".
  const since = new Date(today.getTime() - 90 * 86_400_000).toISOString().slice(0, 10);
  const recent = new Map<number, number>();
  for (const i of interactions) if (i.date >= since) for (const pid of i.personIds) recent.set(pid, (recent.get(pid) ?? 0) + 1);

  const adj = buildAdjacency(
    people.map((p) => p.id),
    listRelationships(db).map((r) => ({ a: r.personAId, b: r.personBId, strength: r.strength })),
  );
  const monthStart = `${todayIso().slice(0, 7)}-01`;

  return (
    <WifeyView
      weeks={weeklyExposure(interactions, conversationDates, lastWeeks(today, 12))}
      month={periodExposure(interactions, conversationDates, monthStart, todayIso())}
      targets={getExposureTargets(db)}
      conversations={conversations.slice(0, 10)}
      mix={genderMixByCircle(people, recent)}
      overall={overallMix(people)}
      // Connectors are ranked on reach only: pass id, name and circles, never gender.
      connectors={connectors(
        people.map(({ id, displayName, circles }) => ({ id, displayName, circles })),
        adj,
      )}
      opportunities={listOpportunities(db)}
      reflections={listReflections(db)}
    />
  );
}
