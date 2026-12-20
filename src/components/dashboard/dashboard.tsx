"use client";

import Link from "next/link";
import * as React from "react";
import { Card, Empty, PersonRow } from "@/components/people/person-row";
import { useApp } from "@/components/shell/app-provider";
import {
  isoWeek,
  pingPriority,
  pingSuggestions,
  promotionProgress,
  reviewStreak,
  upcomingBirthdays,
} from "@/core/health";
import { cn, tierLabel } from "@/lib/utils";
import type { WeeklyReview } from "@/server/db/schema";
import type { PersonSummary } from "@/server/repositories/people";

const LIST_LIMIT = 8;

export function Dashboard({ reviews }: { reviews: WeeklyReview[] }) {
  const { people, peopleById, cadence } = useApp();
  const today = React.useMemo(() => new Date(), []);

  const byPriority = (a: PersonSummary, b: PersonSummary) =>
    pingPriority(b, today, cadence) - pingPriority(a, today, cadence) || a.displayName.localeCompare(b.displayName);
  const atRisk = people.filter((p) => p.status === "at_risk").sort(byPriority);
  const overdue = people.filter((p) => p.status === "overdue").sort(byPriority);
  const pings = pingSuggestions(people, today, 3, cadence);
  const birthdays = upcomingBirthdays(people, today, 14);
  const candidates = people
    .filter((p) => p.isPromotionCandidate)
    .map((p) => ({ p, ...promotionProgress(p) }))
    .sort((a, b) => b.progress - a.progress);

  const streak = reviewStreak(
    reviews.map((r) => r.week),
    today,
  );
  const thisWeek = isoWeek(today);
  const latest = reviews[0];
  const reviewDone = latest?.week === thisWeek;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="At risk" value={atRisk.length} tone={atRisk.length ? "red" : undefined} />
          <Stat label="Overdue" value={overdue.length} tone={overdue.length ? "amber" : undefined} />
          <Stat label="Review streak" value={`${streak} wk${streak === 1 ? "" : "s"}`} />
          <Link
            href="/review"
            className={cn(
              "rounded-xl border p-4 transition-colors",
              reviewDone
                ? "border-border bg-surface hover:bg-surface-2"
                : "border-accent/50 bg-accent/10 hover:bg-accent/15",
            )}
          >
            <div className="text-xs text-muted">Weekly review</div>
            <div className="mt-1 text-lg font-semibold">{reviewDone ? "Done ✓" : "Start →"}</div>
          </Link>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Card title="Ping this week" count={pings.length}>
            {pings.length === 0 ? (
              <Empty>Nobody is overdue. Nice.</Empty>
            ) : (
              pings.map((p) => <PersonRow key={p.id} person={p} />)
            )}
          </Card>

          <Card
            title="This week's plan"
            action={latest && <span className="text-xs text-muted">from review {latest.week}</span>}
          >
            {!latest ? (
              <Empty>
                Do a{" "}
                <Link href="/review" className="text-accent hover:underline">
                  weekly review
                </Link>{" "}
                to pick your pings and a 1:1.
              </Empty>
            ) : (
              <PlanList review={latest} peopleById={peopleById} />
            )}
          </Card>

          <Card title="At risk" count={atRisk.length}>
            <CappedList people={atRisk} empty="No one at risk." />
          </Card>

          <Card title="Overdue" count={overdue.length}>
            <CappedList people={overdue} empty="No one overdue." />
          </Card>

          <Card title="Birthdays in the next 14 days" count={birthdays.length}>
            {birthdays.length === 0 ? (
              <Empty>None coming up. Add birthdays in a person's panel.</Empty>
            ) : (
              birthdays.map((b) => (
                <PersonRow
                  key={b.id}
                  person={b}
                  detail={`${b.date.slice(5)}${b.turning ? ` · turns ${b.turning}` : ""}`}
                  right={
                    <span className={cn("text-xs", b.daysUntil <= 1 ? "text-amber-400" : "text-muted")}>
                      {b.daysUntil === 0 ? "today" : b.daysUntil === 1 ? "tomorrow" : `in ${b.daysUntil}d`}
                    </span>
                  }
                />
              ))
            )}
          </Card>

          <Card title="Promotion candidates" count={candidates.length}>
            {candidates.length === 0 ? (
              <Empty>Tick “Promotion candidate” on someone you want to get closer to.</Empty>
            ) : (
              candidates.map(({ p, target, progress }) => (
                <PersonRow
                  key={p.id}
                  person={p}
                  detail={
                    target ? `${tierLabel(p.tier)} → ${tierLabel(target)}` : `${tierLabel(p.tier)} · already top tier`
                  }
                  right={
                    target && (
                      <div className="flex w-24 items-center gap-2" title={`Strength ${Math.round(p.score)}`}>
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                          <div
                            className={cn("h-full", progress >= 1 ? "bg-emerald-400" : "bg-accent")}
                            style={{ width: `${progress * 100}%` }}
                          />
                        </div>
                        <span className="w-8 text-right text-xs tabular-nums text-muted">
                          {Math.round(progress * 100)}%
                        </span>
                      </div>
                    )
                  }
                />
              ))
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

function PlanList({ review, peopleById }: { review: WeeklyReview; peopleById: Map<number, PersonSummary> }) {
  const since = review.completedAt.slice(0, 10);
  const pings = review.pingIds.map((id) => peopleById.get(id)).filter((p): p is PersonSummary => !!p);
  const oneOnOne = review.oneOnOneId != null ? peopleById.get(review.oneOnOneId) : undefined;
  const check = (done: boolean) => (
    <span className={cn("text-sm", done ? "text-emerald-400" : "text-muted/40")}>{done ? "✓" : "○"}</span>
  );
  return (
    <div>
      {pings.map((p) => (
        <PersonRow key={p.id} person={p} detail="ping" right={check(!!p.lastContact && p.lastContact >= since)} />
      ))}
      {oneOnOne && (
        <PersonRow
          person={oneOnOne}
          detail="1:1 to schedule"
          right={check(!!oneOnOne.lastOneOnOne && oneOnOne.lastOneOnOne >= since)}
        />
      )}
      {pings.length === 0 && !oneOnOne && <Empty>No picks in the last review.</Empty>}
    </div>
  );
}

function CappedList({ people, empty }: { people: PersonSummary[]; empty: string }) {
  const [all, setAll] = React.useState(false);
  if (people.length === 0) return <Empty>{empty}</Empty>;
  return (
    <div>
      {(all ? people : people.slice(0, LIST_LIMIT)).map((p) => (
        <PersonRow key={p.id} person={p} />
      ))}
      {people.length > LIST_LIMIT && (
        <button
          type="button"
          onClick={() => setAll((a) => !a)}
          className="px-2 pt-1 text-xs text-accent hover:underline"
        >
          {all ? "Show less" : `Show all ${people.length}`}
        </button>
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "red" | "amber" }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="text-xs text-muted">{label}</div>
      <div
        className={cn(
          "mt-1 text-lg font-semibold tabular-nums",
          tone === "red" && "text-red-400",
          tone === "amber" && "text-amber-400",
        )}
      >
        {value}
      </div>
    </div>
  );
}
