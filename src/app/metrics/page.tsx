import { MetricsView } from "@/components/metrics/metrics-view";
import {
  circleDiversity,
  circleShare,
  interactionsPerWeek,
  lastMonths,
  lastQuarters,
  lastWeeks,
  newPeoplePerMonth,
  promotionsAndDemotions,
  tierCountsOverTime,
} from "@/core/metrics";
import { getDb } from "@/server/db";
import { loadMetricsData } from "@/server/repositories/metrics";

const isoDaysAgo = (today: Date, days: number) =>
  new Date(today.getTime() - days * 86_400_000).toISOString().slice(0, 10);

export default function MetricsPage() {
  const today = new Date();
  const { people, log, interactions, primaryCircle } = loadMetricsData(getDb());
  const months = lastMonths(today, 12);
  const tiers = tierCountsOverTime(people, log, months);
  const diversity = circleDiversity(interactions, primaryCircle, months);
  const d30 = isoDaysAgo(today, 30);
  const d60 = isoDaysAgo(today, 60);

  return (
    <MetricsView
      tiers={tiers}
      promotions={promotionsAndDemotions(log, lastQuarters(today, 6))}
      newPeople={newPeoplePerMonth(people, months)}
      perWeek={interactionsPerWeek(interactions, lastWeeks(today, 16))}
      diversity={diversity}
      share={circleShare(interactions, primaryCircle, isoDaysAgo(today, 90))}
      stats={{
        tier1: tiers.at(-1)!.t1,
        tier1Before: tiers.at(-4)!.t1,
        people: people.filter((p) => !p.archivedAt).length,
        interactions30: interactions.filter((i) => i.date > d30).length,
        interactionsPrev30: interactions.filter((i) => i.date > d60 && i.date <= d30).length,
        effectiveCircles: diversity.at(-1)!.effectiveCircles,
      }}
    />
  );
}
