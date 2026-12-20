"use client";

import { Plus, Sparkles, Trash2, X } from "lucide-react";
import * as React from "react";
import {
  claudeInviteesAction,
  completeEventAction,
  createEventAction,
  deleteEventAction,
  removeInviteeAction,
  setInviteeAction,
  updateEventAction,
} from "@/app/actions";
import { PingButton } from "@/components/interactions/ping-button";
import { Card } from "@/components/people/person-row";
import { useApp } from "@/components/shell/app-provider";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { INVITEE_STATUSES, type InviteeStatus } from "@/core/constants";
import { buildAdjacency } from "@/core/graph";
import { suggestInvitees } from "@/core/invitees";
import { fillTemplate } from "@/core/parsers/whatsapp";
import { cn, searchPeople, tierLabel, todayIso } from "@/lib/utils";
import type { Relationship } from "@/server/db/schema";
import type { EventWithInvitees } from "@/server/repositories/event-plans";
import type { PersonSummary } from "@/server/repositories/people";

const STATUS_LABEL: Record<InviteeStatus, string> = {
  suggested: "Shortlist",
  invited: "Invited",
  going: "Going",
  declined: "Declined",
};
const GROUP_ORDER: InviteeStatus[] = ["going", "invited", "suggested", "declined"];

export function EventsPlanner({ events, edges }: { events: EventWithInvitees[]; edges: Relationship[] }) {
  const [selectedId, setSelectedId] = React.useState<number | null>(events[0]?.id ?? null);
  const selected = events.find((e) => e.id === selectedId) ?? null;

  return (
    <div className="flex h-full">
      <aside className="flex w-72 shrink-0 flex-col border-r border-border">
        <NewEventForm onCreated={setSelectedId} />
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {events.length === 0 && (
            <p className="p-2 text-sm text-muted">No activities yet. Plan a dinner, a hike, a game night…</p>
          )}
          {events.map((e) => (
            <button
              type="button"
              key={e.id}
              onClick={() => setSelectedId(e.id)}
              className={cn(
                "block w-full rounded-md px-3 py-2 text-left hover:bg-surface-2",
                e.id === selectedId && "bg-surface-2",
                e.status === "done" && "opacity-60",
              )}
            >
              <div className="truncate text-sm">{e.title}</div>
              <div className="text-xs text-muted">
                {e.status === "done" ? "done" : e.status} · {e.date ?? "no date"} ·{" "}
                {e.invitees.filter((i) => i.status === "going").length} going
              </div>
            </button>
          ))}
        </div>
      </aside>
      <div className="min-w-0 flex-1 overflow-y-auto">
        {selected ? (
          <EventDetail key={selected.id} event={selected} edges={edges} onDeleted={() => setSelectedId(null)} />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-muted">Pick or create an activity.</div>
        )}
      </div>
    </div>
  );
}

function NewEventForm({ onCreated }: { onCreated: (id: number) => void }) {
  const [title, setTitle] = React.useState("");
  const [date, setDate] = React.useState("");
  return (
    <form
      className="space-y-2 border-b border-border p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!title.trim()) return;
        onCreated(await createEventAction({ title, date: date || null }));
        setTitle("");
        setDate("");
      }}
    >
      <Input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="New activity, e.g. Dinner at Crema"
      />
      <div className="flex gap-2">
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="py-1" />
        <Button type="submit" size="sm" className="h-[34px]" disabled={!title.trim()}>
          <Plus className="h-4 w-4" /> Add
        </Button>
      </div>
    </form>
  );
}

function EventDetail({
  event: e,
  edges,
  onDeleted,
}: {
  event: EventWithInvitees;
  edges: Relationship[];
  onDeleted: () => void;
}) {
  const { people, peopleById, cadence, integrations } = useApp();
  const today = React.useMemo(() => new Date(), []);
  const [search, setSearch] = React.useState("");
  const [notice, setNotice] = React.useState<string | null>(null);
  const done = e.status === "done";

  const inviteeIds = e.invitees.map((i) => i.personId);
  const adj = React.useMemo(
    () =>
      buildAdjacency(
        people.map((p) => p.id),
        edges.map((r) => ({ a: r.personAId, b: r.personBId, strength: r.strength })),
      ),
    [people, edges],
  );
  // Score against people who are actually coming (or might), not those who declined.
  const active = e.invitees.filter((i) => i.status !== "declined").map((i) => i.personId);
  const suggestions = React.useMemo(
    () => suggestInvitees(people, adj, active, today, 8, cadence, inviteeIds),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [people, adj, e.invitees, today, cadence],
  );
  const found = searchPeople(
    people.filter((p) => !inviteeIds.includes(p.id)),
    search,
    6,
  );

  const inviteText = (p: PersonSummary) => {
    const when = e.date
      ? ` on ${new Date(`${e.date}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" })}`
      : "";
    return fillTemplate(`Hey {name}! Up for ${e.title.toLowerCase()}${when}?`, p.displayName);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <div className="space-y-2">
        <Input
          defaultValue={e.title}
          onBlur={(ev) =>
            ev.target.value.trim() && ev.target.value !== e.title && updateEventAction(e.id, { title: ev.target.value })
          }
          className="border-transparent bg-transparent px-1 text-lg font-semibold hover:border-border"
        />
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Input
            type="date"
            defaultValue={e.date ?? ""}
            disabled={done}
            onBlur={(ev) =>
              ev.target.value !== (e.date ?? "") &&
              updateEventAction(e.id, { date: ev.target.value || null, status: ev.target.value ? "planned" : "idea" })
            }
            className="w-44 py-1"
          />
          <span
            className={cn(
              "rounded px-2 py-0.5 text-xs",
              done ? "bg-emerald-400/15 text-emerald-400" : "bg-surface-2 text-muted",
            )}
          >
            {e.status}
          </span>
          <div className="ml-auto flex gap-2">
            {!done && (
              <Button
                size="sm"
                onClick={async () => {
                  const going = e.invitees.filter((i) => i.status === "going").length;
                  if (
                    !confirm(
                      `Mark “${e.title}” done and log it as an event with ${going} ${going === 1 ? "person" : "people"}?`,
                    )
                  )
                    return;
                  const n = await completeEventAction(e.id, todayIso());
                  setNotice(`Logged for ${n} ${n === 1 ? "person" : "people"}.`);
                }}
              >
                Mark done
              </Button>
            )}
            <Button
              size="sm"
              variant="danger"
              onClick={async () => {
                if (!confirm(`Delete “${e.title}”? Logged interactions stay.`)) return;
                await deleteEventAction(e.id);
                onDeleted();
              }}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
        {notice && <p className="text-sm text-emerald-400">{notice}</p>}
        <Textarea
          defaultValue={e.note ?? ""}
          placeholder="Notes: place, budget, ideas…"
          rows={2}
          onBlur={(ev) =>
            ev.target.value !== (e.note ?? "") && updateEventAction(e.id, { note: ev.target.value || null })
          }
        />
      </div>

      <Card title="Guest list" count={e.invitees.length}>
        {e.invitees.length === 0 && (
          <p className="px-2 py-1 text-sm text-muted">Nobody yet. Add from the suggestions below or search.</p>
        )}
        {GROUP_ORDER.map((status) => {
          const group = e.invitees.filter((i) => i.status === status);
          if (!group.length) return null;
          return (
            <div key={status} className="mb-2">
              <div className="px-2 py-1 text-[11px] uppercase tracking-wider text-muted">
                {STATUS_LABEL[status]} ({group.length})
              </div>
              {group.map((i) => {
                const p = peopleById.get(i.personId);
                if (!p) return null;
                return (
                  <div
                    key={i.personId}
                    className="group flex items-center gap-2 rounded-md px-2 py-1 hover:bg-surface-2"
                  >
                    <span className="min-w-0 flex-1 truncate text-sm">{p.displayName}</span>
                    {!done && <PingButton person={p} text={inviteText(p)} label="Invite" />}
                    {!done &&
                      INVITEE_STATUSES.map((s) => (
                        <button
                          type="button"
                          key={s}
                          onClick={() => setInviteeAction(e.id, [p.id], s)}
                          className={cn(
                            "rounded px-1.5 py-0.5 text-xs",
                            s === i.status ? "bg-accent/20 text-accent" : "text-muted hover:text-foreground",
                          )}
                        >
                          {STATUS_LABEL[s]}
                        </button>
                      ))}
                    {!done && (
                      <button
                        type="button"
                        onClick={() => removeInviteeAction(e.id, p.id)}
                        className="text-muted opacity-0 hover:text-red-400 group-hover:opacity-100"
                        aria-label="Remove"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
        {!done && (
          <div className="px-2 pt-1">
            <Input
              value={search}
              onChange={(ev) => setSearch(ev.target.value)}
              placeholder="Add someone…"
              className="py-1"
            />
            {found.map((p) => (
              <button
                type="button"
                key={p.id}
                onClick={() => {
                  setInviteeAction(e.id, [p.id], "suggested");
                  setSearch("");
                }}
                className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-surface-2"
              >
                {p.displayName} <span className="text-xs text-muted">· {tierLabel(p.tier)}</span>
              </button>
            ))}
          </div>
        )}
      </Card>

      {!done && (
        <Card
          title="Suggested"
          count={suggestions.length}
          action={
            suggestions.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setInviteeAction(
                    e.id,
                    suggestions.map((s) => s.id),
                    "suggested",
                  )
                }
                className="text-xs text-accent hover:underline"
              >
                Shortlist all
              </button>
            )
          }
        >
          <p className="mb-1 px-2 text-xs text-muted">
            A mix of circles, people who know your guests, and people you're overdue to see.
          </p>
          {suggestions.length === 0 && (
            <p className="px-2 py-1 text-sm text-muted">Triage people into tiers to get suggestions.</p>
          )}
          {integrations.claude && <ClaudeIdeas eventId={e.id} />}
          {suggestions.map((s) => {
            const p = peopleById.get(s.id);
            if (!p) return null;
            return (
              <div key={s.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-surface-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm">
                    {p.displayName} <span className="text-xs text-muted">· {tierLabel(p.tier)}</span>
                  </div>
                  <div className="truncate text-xs text-muted">{s.reasons.join(" · ") || "good fit"}</div>
                </div>
                <Button size="sm" variant="secondary" onClick={() => setInviteeAction(e.id, [p.id], "suggested")}>
                  + Shortlist
                </Button>
              </div>
            );
          })}
        </Card>
      )}
    </div>
  );
}

/** Claude's picks for this activity. Candidates are sent as p1, p2… with tier/circles/interests only. */
function ClaudeIdeas({ eventId }: { eventId: number }) {
  const { peopleById } = useApp();
  const [ideas, setIdeas] = React.useState<{ personId: number; reason: string }[] | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  return (
    <div className="mt-2 border-t border-border px-2 pt-2">
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            const r = await claudeInviteesAction(eventId);
            setBusy(false);
            if (r.ok) setIdeas(r.value);
            else setError(r.error);
          }}
        >
          <Sparkles className="h-3.5 w-3.5" /> {busy ? "Thinking…" : ideas ? "Ask Claude again" : "Ask Claude"}
        </Button>
        <span className="text-xs text-muted">
          Sends the activity and anonymous profiles (tier, circles, interests), never names.
        </span>
      </div>
      {error && <p className="mt-1 text-sm text-red-400">{error}</p>}
      {ideas?.length === 0 && <p className="mt-1 text-sm text-muted">No ideas this time.</p>}
      {ideas?.map((idea) => {
        const p = peopleById.get(idea.personId);
        if (!p) return null;
        return (
          <div key={idea.personId} className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-surface-2">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm">{p.displayName}</div>
              <div className="truncate text-xs text-muted">{idea.reason}</div>
            </div>
            <Button size="sm" variant="secondary" onClick={() => setInviteeAction(eventId, [p.id], "suggested")}>
              + Shortlist
            </Button>
          </div>
        );
      })}
    </div>
  );
}
