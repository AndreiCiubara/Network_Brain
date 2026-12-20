"use client";

import Link from "next/link";
import * as React from "react";
import { completeReviewAction, logInteractionAction, updatePersonAction } from "@/app/actions";
import { Card, Empty, PersonRow } from "@/components/people/person-row";
import { useApp } from "@/components/shell/app-provider";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import type { Tier } from "@/core/constants";
import { isoWeek, pingPriority, pingSuggestions, promotionProgress, reviewStreak } from "@/core/health";
import { daysBetween } from "@/core/scoring";
import { cn, formatLastContact, isTyping, searchPeople, tierLabel, todayIso } from "@/lib/utils";
import type { WeeklyReview as Review } from "@/server/db/schema";
import type { PersonSummary } from "@/server/repositories/people";

const STEPS = ["At risk", "Pick 3 pings", "Pick a 1:1", "Promotion candidates", "Done"] as const;
const MAX_PINGS = 3;

export function WeeklyReview({ reviews }: { reviews: Review[] }) {
  const { people, peopleById, cadence } = useApp();
  const today = React.useMemo(() => new Date(), []);
  const [step, setStep] = React.useState(0);
  const [startedAt] = React.useState(() => Date.now());
  const [pingIds, setPingIds] = React.useState<number[]>(() =>
    pingSuggestions(people, today, MAX_PINGS, cadence).map((p) => p.id),
  );
  const [oneOnOneId, setOneOnOneId] = React.useState<number | null>(null);
  const [note, setNote] = React.useState("");
  const [completed, setCompleted] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  // Snapshot at-risk people so they stay listed (marked handled) after you act on them.
  const [atRiskIds] = React.useState(() =>
    people
      .filter((p) => p.status === "at_risk")
      .sort((a, b) => pingPriority(b, today, cadence) - pingPriority(a, today, cadence))
      .map((p) => p.id),
  );

  const thisWeek = isoWeek(today);
  const doneThisWeek = reviews.find((r) => r.week === thisWeek);
  const streak = reviewStreak(
    reviews.map((r) => r.week),
    today,
  );

  const next = React.useCallback(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), []);
  const back = React.useCallback(() => setStep((s) => Math.max(s - 1, 0)), []);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || e.metaKey || e.ctrlKey || document.querySelector("[role=dialog]") || completed) return;
      if (e.key === "ArrowRight" || e.key.toLowerCase() === "n") next();
      else if (e.key === "ArrowLeft" || e.key.toLowerCase() === "b") back();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, back, completed]);

  const finish = async () => {
    setSaving(true);
    try {
      await completeReviewAction({ pingIds, oneOnOneId, note: note || null });
      setCompleted(true);
    } finally {
      setSaving(false);
    }
  };

  if (completed) {
    return (
      <Shell>
        <div className="rounded-2xl border border-border bg-surface p-8 text-center">
          <div className="text-2xl font-semibold">Review done ✓</div>
          <p className="mt-2 text-muted">
            Streak: <span className="text-foreground">{weeks(streak + (doneThisWeek ? 0 : 1))}</span> · took{" "}
            {Math.max(1, Math.round((Date.now() - startedAt) / 60000))} min
          </p>
          <Link href="/dashboard" className="mt-6 inline-block text-accent hover:underline">
            See this week's plan on the dashboard →
          </Link>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      {doneThisWeek && step === 0 && (
        <div className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-4 py-2 text-sm text-emerald-300">
          You already reviewed this week ({doneThisWeek.completedAt.slice(0, 10)}). Going again is fine; it just adds
          another entry.
        </div>
      )}

      <Stepper step={step} startedAt={startedAt} streak={streak} onJump={setStep} />

      {step === 0 && <AtRiskStep ids={atRiskIds} peopleById={peopleById} />}
      {step === 1 && <PingStep selected={pingIds} onChange={setPingIds} />}
      {step === 2 && <OneOnOneStep selected={oneOnOneId} onChange={setOneOnOneId} />}
      {step === 3 && <PromotionStep />}
      {step === 4 && (
        <Card title="Wrap up">
          <div className="space-y-3 px-2 text-sm">
            <Summary label="Pings" names={pingIds.map((id) => peopleById.get(id)?.displayName ?? "?")} />
            <Summary label="1:1" names={oneOnOneId ? [peopleById.get(oneOnOneId)?.displayName ?? "?"] : []} />
            <Summary
              label="Promotion candidates"
              names={people.filter((p) => p.isPromotionCandidate).map((p) => p.displayName)}
            />
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Anything worth remembering about this week? (optional)"
              rows={3}
            />
          </div>
        </Card>
      )}

      <div className="flex items-center justify-between">
        <Button variant="ghost" onClick={back} disabled={step === 0}>
          ← Back
        </Button>
        <span className="text-xs text-muted">
          <kbd>N</kbd>/<kbd>→</kbd> next · <kbd>B</kbd>/<kbd>←</kbd> back
        </span>
        {step < STEPS.length - 1 ? (
          <Button onClick={next}>Next →</Button>
        ) : (
          <Button onClick={finish} disabled={saving}>
            Complete review
          </Button>
        )}
      </div>

      {reviews.length > 0 && <History reviews={reviews} peopleById={peopleById} />}
    </Shell>
  );
}

const weeks = (n: number) => `${n} week${n === 1 ? "" : "s"}`;

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl space-y-4 p-4 md:p-6">{children}</div>
    </div>
  );
}

function Stepper({
  step,
  startedAt,
  streak,
  onJump,
}: {
  step: number;
  startedAt: number;
  streak: number;
  onJump: (s: number) => void;
}) {
  const [now, setNow] = React.useState(Date.now());
  React.useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(t);
  }, []);
  const minutes = Math.floor((now - startedAt) / 60000);
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <h1 className="text-lg font-semibold">
          Weekly review <span className="text-sm font-normal text-muted">· {STEPS[step]}</span>
        </h1>
        <span className={cn("text-xs", minutes >= 10 ? "text-amber-400" : "text-muted")}>
          {minutes} / 10 min · streak {streak}
        </span>
      </div>
      <div className="flex gap-1">
        {STEPS.map((s, i) => (
          <button
            type="button"
            key={s}
            onClick={() => onJump(i)}
            title={s}
            className={cn("h-1.5 flex-1 rounded-full", i <= step ? "bg-accent" : "bg-surface-2")}
          />
        ))}
      </div>
    </div>
  );
}

function AtRiskStep({ ids, peopleById }: { ids: number[]; peopleById: Map<number, PersonSummary> }) {
  const { requestTierChange } = useApp();
  const [handled, setHandled] = React.useState<Record<number, string>>({});
  const mark = (id: number, label: string) => setHandled((h) => ({ ...h, [id]: label }));
  const people = ids.map((id) => peopleById.get(id)).filter((p): p is PersonSummary => !!p);

  return (
    <Card title="Who's slipping away?" count={people.length}>
      <p className="mb-2 px-2 text-xs text-muted">
        For each: reach out now, demote them if the tier no longer fits, or keep them as is.
      </p>
      {people.length === 0 ? (
        <Empty>No one is at risk. Move on.</Empty>
      ) : (
        people.map((p) => (
          <PersonRow
            key={p.id}
            person={p}
            actions={false}
            className={cn(handled[p.id] && "opacity-50")}
            right={
              handled[p.id] ? (
                <span className="text-xs text-emerald-400">{handled[p.id]}</span>
              ) : (
                <div className="flex shrink-0 gap-1" onClick={(e) => e.stopPropagation()}>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      await logInteractionAction({ date: todayIso(), kind: "message", personIds: [p.id] });
                      mark(p.id, "messaged");
                    }}
                  >
                    ✓ Messaged
                  </Button>
                  {p.tier != null && p.tier < 4 && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        const to = (p.tier! + 1) as Tier;
                        if (await requestTierChange(p.id, to)) mark(p.id, `→ ${tierLabel(to)}`);
                      }}
                    >
                      Demote
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => mark(p.id, "kept")}>
                    Keep
                  </Button>
                </div>
              )
            }
          />
        ))
      )}
    </Card>
  );
}

function PingStep({ selected, onChange }: { selected: number[]; onChange: (ids: number[]) => void }) {
  const { people, cadence } = useApp();
  const today = React.useMemo(() => new Date(), []);
  const [search, setSearch] = React.useState("");
  const [suggested] = React.useState(() => pingSuggestions(people, today, 10, cadence));
  const toggle = (id: number) =>
    onChange(
      selected.includes(id)
        ? selected.filter((x) => x !== id)
        : selected.length < MAX_PINGS
          ? [...selected, id]
          : selected,
    );

  const searchResults = useSearch(search, (p) => p.tier != null);
  const list = search
    ? searchResults
    : [...suggested, ...people.filter((p) => selected.includes(p.id) && !suggested.some((s) => s.id === p.id))];

  return (
    <Card
      title={`Pick ${MAX_PINGS} people to ping`}
      action={
        <span className="text-xs text-muted">
          {selected.length} / {MAX_PINGS}
        </span>
      }
    >
      <Input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search anyone else…"
        className="mb-2"
      />
      {list.length === 0 ? (
        <Empty>{search ? "No matches." : "Nobody overdue. Search to pick someone anyway."}</Empty>
      ) : (
        list.map((p) => (
          <SelectRow
            key={p.id}
            person={p}
            checked={selected.includes(p.id)}
            onToggle={() => toggle(p.id)}
            disabled={!selected.includes(p.id) && selected.length >= MAX_PINGS}
          />
        ))
      )}
    </Card>
  );
}

function OneOnOneStep({ selected, onChange }: { selected: number | null; onChange: (id: number | null) => void }) {
  const { people } = useApp();
  const today = React.useMemo(() => new Date(), []);
  const [search, setSearch] = React.useState("");
  // Close people and promotion candidates, longest since a real 1:1 first.
  const [candidates] = React.useState(() =>
    people
      .filter((p) => (p.tier != null && p.tier <= 2) || p.isPromotionCandidate)
      .sort((a, b) => (a.lastOneOnOne ?? "").localeCompare(b.lastOneOnOne ?? "") || (a.tier ?? 9) - (b.tier ?? 9))
      .slice(0, 12),
  );
  const searchResults = useSearch(search, () => true);
  const list = search ? searchResults : candidates;

  return (
    <Card
      title="Pick one person for a 1:1 this week"
      action={
        selected && (
          <button type="button" className="text-xs text-muted hover:text-foreground" onClick={() => onChange(null)}>
            clear
          </button>
        )
      }
    >
      <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search…" className="mb-2" />
      {list.length === 0 ? (
        <Empty>{search ? "No matches." : "Triage some people into tiers 1–2 first."}</Empty>
      ) : (
        list.map((p) => (
          <SelectRow
            key={p.id}
            person={p}
            radio
            checked={selected === p.id}
            onToggle={() => onChange(selected === p.id ? null : p.id)}
            detail={`${tierLabel(p.tier)} · last 1:1 ${p.lastOneOnOne ? `${daysBetween(p.lastOneOnOne, today)}d ago` : "never"}`}
          />
        ))
      )}
    </Card>
  );
}

function PromotionStep() {
  const { people } = useApp();
  const [search, setSearch] = React.useState("");
  // Optimistic ticks so the checkbox flips immediately; the server value wins once it agrees.
  const [pending, setPending] = React.useState<Record<number, boolean>>({});
  const isCandidate = (p: PersonSummary) => pending[p.id] ?? p.isPromotionCandidate;
  const [initial] = React.useState(() =>
    people
      .filter((p) => p.tier != null && p.tier >= 2)
      .sort((a, b) => Number(b.isPromotionCandidate) - Number(a.isPromotionCandidate) || b.score - a.score)
      .slice(0, 12)
      .map((p) => p.id),
  );
  const byId = new Map(people.map((p) => [p.id, p]));
  const searchResults = useSearch(search, (p) => p.tier != null && p.tier >= 2);
  const list = search ? searchResults : initial.map((id) => byId.get(id)).filter((p): p is PersonSummary => !!p);

  return (
    <Card title="Who are you investing in?">
      <p className="mb-2 px-2 text-xs text-muted">
        Tick people you want to move up a tier. Untick anyone who's no longer a priority.
      </p>
      <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search…" className="mb-2" />
      {list.length === 0 ? (
        <Empty>{search ? "No matches." : "No one in tiers 2–4 yet."}</Empty>
      ) : (
        list.map((p) => {
          const { target, progress } = promotionProgress(p);
          return (
            <SelectRow
              key={p.id}
              person={p}
              checked={isCandidate(p)}
              onToggle={() => {
                const next = !isCandidate(p);
                setPending((x) => ({ ...x, [p.id]: next }));
                updatePersonAction(p.id, { isPromotionCandidate: next });
              }}
              detail={
                target
                  ? `${tierLabel(p.tier)} → ${tierLabel(target)} · ${Math.round(progress * 100)}% there`
                  : tierLabel(p.tier)
              }
            />
          );
        })
      )}
    </Card>
  );
}

function SelectRow({
  person,
  checked,
  onToggle,
  disabled,
  radio,
  detail,
}: {
  person: PersonSummary;
  checked: boolean;
  onToggle: () => void;
  disabled?: boolean;
  radio?: boolean;
  detail?: string;
}) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-surface-2",
        disabled && "cursor-not-allowed opacity-40",
      )}
    >
      <input type={radio ? "radio" : "checkbox"} checked={checked} onChange={onToggle} disabled={disabled} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm">{person.displayName}</div>
        <div className="truncate text-xs text-muted">
          {detail ?? `${tierLabel(person.tier)} · last contact ${formatLastContact(person.lastContact)}`}
        </div>
      </div>
    </label>
  );
}

function Summary({ label, names }: { label: string; names: string[] }) {
  return (
    <div>
      <span className="text-muted">{label}: </span>
      {names.length ? names.join(", ") : <span className="text-muted">none</span>}
    </div>
  );
}

function History({ reviews, peopleById }: { reviews: Review[]; peopleById: Map<number, PersonSummary> }) {
  const name = (id: number) => peopleById.get(id)?.displayName ?? "(archived)";
  return (
    <Card title="Past reviews" count={reviews.length}>
      <ul className="space-y-1.5 px-2 text-xs text-muted">
        {reviews.slice(0, 8).map((r) => (
          <li key={r.id}>
            <span className="text-foreground">{r.week}</span> · {r.completedAt.slice(0, 10)}
            {r.pingIds.length > 0 && <> · pings: {r.pingIds.map(name).join(", ")}</>}
            {r.oneOnOneId && <> · 1:1: {name(r.oneOnOneId)}</>}
            {r.note && <div className="mt-0.5 italic">{r.note}</div>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function useSearch(query: string, include: (p: PersonSummary) => boolean) {
  const { people } = useApp();
  return React.useMemo(() => {
    return searchPeople(people.filter(include), query, 10);
    // `include` is an inline predicate; recompute on query/people changes only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [people, query]);
}
