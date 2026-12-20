"use client";

import * as React from "react";
import {
  acceptCandidateAction,
  disconnectGoogleAction,
  googleContactsAction,
  rejectCandidatesAction,
  syncCalendarAction,
} from "@/app/actions";
import { type ImportRow, MatchReview } from "@/components/import/match-review";
import { Card } from "@/components/people/person-row";
import { useApp } from "@/components/shell/app-provider";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { INTERACTION_KINDS, type InteractionKind } from "@/core/constants";
import { suggestedKind } from "@/core/matching/calendar-match";
import { cn } from "@/lib/utils";
import type { CalendarCandidate } from "@/server/db/schema";

const KIND_LABEL: Record<InteractionKind, string> = {
  one_on_one: "1:1",
  group: "Group",
  call: "Call",
  message: "Message",
  event: "Event",
  other: "Other",
};

const OAUTH_ERRORS: Record<string, string> = {
  "state-mismatch": "the sign-in link expired or was opened in another browser. Try again.",
  access_denied: "access was declined on Google's consent screen.",
  "no-code": "Google didn't send an authorisation code. Try again.",
};

export function GooglePanel({
  candidates,
  lastSync,
  message,
}: {
  candidates: CalendarCandidate[];
  lastSync: string | null;
  message: string | null;
}) {
  const { integrations } = useApp();
  const status = integrations.google;

  return (
    <div className="space-y-4">
      {message === "connected" && status === "connected" && (
        <p className="rounded-md border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-sm text-emerald-300">
          Google connected.
        </p>
      )}
      {message && !["connected", "unconfigured"].includes(message) && (
        <p className="rounded-md border border-red-400/30 bg-red-400/10 px-3 py-2 text-sm text-red-300">
          Couldn't connect Google: {OAUTH_ERRORS[message] ?? message}
        </p>
      )}
      {status === "unconfigured" && <SetupCard />}
      {status === "disconnected" && (
        <Card title="Google Calendar & Contacts">
          <div className="space-y-3 px-2 text-sm">
            <p className="text-muted">
              Credentials found. Connect your Google account to read past calendar events (into a confirmation queue),
              create 1:1 events, and import phone numbers from Contacts.
            </p>
            <Button asChild>
              <a href="/api/google/auth">Connect Google</a>
            </Button>
          </div>
        </Card>
      )}
      {status === "connected" && <ConnectedCards lastSync={lastSync} />}
      {candidates.length > 0 && <CalendarQueue candidates={candidates} />}
    </div>
  );
}

function SetupCard() {
  return (
    <Card title="Set up Google (optional)">
      <ol className="list-decimal space-y-1.5 px-6 text-sm text-muted">
        <li>
          In <span className="text-foreground">console.cloud.google.com</span> create a project, enable the{" "}
          <span className="text-foreground">Google Calendar API</span> and{" "}
          <span className="text-foreground">People API</span>.
        </li>
        <li>OAuth consent screen: External, add yourself as a test user.</li>
        <li>
          Credentials → Create OAuth client ID → Web application. Authorised redirect URI:{" "}
          <code className="text-foreground">http://localhost:3000/api/google/callback</code>
        </li>
        <li>
          Put the ID and secret in <code className="text-foreground">.env.local</code> at the project root, then restart{" "}
          <code>npm run dev</code>:
          <pre className="mt-1 rounded bg-surface-2 p-2 text-xs text-foreground">{`GOOGLE_CLIENT_ID=...apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=...`}</pre>
        </li>
      </ol>
      <p className="mt-2 px-2 text-xs text-muted">
        Until then nothing is sent to Google. Afterwards: event titles and attendee emails are read from your calendar;
        “Schedule 1:1” sends the event title (with the person's name) to Google.
      </p>
    </Card>
  );
}

function ConnectedCards({ lastSync }: { lastSync: string | null }) {
  const [syncing, setSyncing] = React.useState(false);
  const [syncResult, setSyncResult] = React.useState<string | null>(null);
  const [rows, setRows] = React.useState<ImportRow[] | null>(null);
  const [loadingContacts, setLoadingContacts] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  return (
    <>
      <Card
        title="Google Calendar"
        action={
          <button
            type="button"
            onClick={async () =>
              confirm("Disconnect Google? Stored tokens are deleted and access is revoked.") && disconnectGoogleAction()
            }
            className="text-xs text-muted hover:text-red-400"
          >
            Disconnect
          </button>
        }
      >
        <div className="flex flex-wrap items-center gap-3 px-2 text-sm">
          <span className="text-muted">
            Last sync: {lastSync ? new Date(lastSync).toLocaleString() : "never (first sync reads the last 60 days)"}
          </span>
          <Button
            className="ml-auto"
            disabled={syncing}
            onClick={async () => {
              setSyncing(true);
              setError(null);
              try {
                const r = await syncCalendarAction();
                if (r.ok) setSyncResult(`Scanned ${r.value.scanned} events, ${r.value.added} new to review.`);
                else setError(r.error);
              } catch (e) {
                setError(e instanceof Error ? e.message : String(e));
              } finally {
                setSyncing(false);
              }
            }}
          >
            {syncing ? "Syncing…" : "Sync calendar"}
          </Button>
        </div>
        {syncResult && <p className="mt-2 px-2 text-sm text-emerald-400">{syncResult}</p>}
      </Card>

      <Card title="Google Contacts">
        <div className="space-y-3 px-2 text-sm">
          {!rows && (
            <div className="flex items-center gap-3">
              <span className="text-muted">Match your contacts to people and add their phone numbers and emails.</span>
              <Button
                variant="secondary"
                className="ml-auto"
                disabled={loadingContacts}
                onClick={async () => {
                  setLoadingContacts(true);
                  setError(null);
                  try {
                    const r = await googleContactsAction();
                    if (r.ok) setRows(r.value);
                    else setError(r.error);
                  } catch (e) {
                    setError(e instanceof Error ? e.message : String(e));
                  } finally {
                    setLoadingContacts(false);
                  }
                }}
              >
                {loadingContacts ? "Loading…" : "Load contacts"}
              </Button>
            </div>
          )}
          {rows && <MatchReview rows={rows} source="Google Contacts" />}
        </div>
      </Card>
      {error && <p className="text-sm text-red-400">{error}</p>}
    </>
  );
}

function CalendarQueue({ candidates }: { candidates: CalendarCandidate[] }) {
  return (
    <Card
      title="From your calendar: confirm"
      count={candidates.length}
      action={
        <button
          type="button"
          onClick={() => rejectCandidatesAction(candidates.map((c) => c.id))}
          className="text-xs text-muted hover:text-red-400"
        >
          Dismiss all
        </button>
      }
    >
      <p className="mb-2 px-2 text-xs text-muted">
        Nothing is logged until you confirm. Untick anyone who wasn't actually there.
      </p>
      <div className="divide-y divide-border/50">
        {candidates.map((c) => (
          <CandidateRow key={c.id} candidate={c} />
        ))}
      </div>
    </Card>
  );
}

function CandidateRow({ candidate: c }: { candidate: CalendarCandidate }) {
  const { peopleById } = useApp();
  const [ids, setIds] = React.useState<number[]>(c.personIds.filter((id) => peopleById.has(id)));
  const [kind, setKind] = React.useState<InteractionKind>(suggestedKind(c.personIds));
  return (
    <div className="flex flex-wrap items-center gap-2 px-2 py-2 text-sm">
      <div className="min-w-0 flex-1">
        <div className="truncate">{c.title}</div>
        <div className="flex flex-wrap gap-1.5 pt-1 text-xs">
          <span className="text-muted">{c.date}</span>
          {c.personIds.map((id) => {
            const p = peopleById.get(id);
            if (!p) return null;
            const on = ids.includes(id);
            return (
              <button
                type="button"
                key={id}
                onClick={() => setIds((x) => (on ? x.filter((y) => y !== id) : [...x, id]))}
                className={cn(
                  "rounded-full px-2",
                  on ? "bg-accent/20 text-accent" : "bg-surface-2 text-muted line-through",
                )}
              >
                {p.displayName}
              </button>
            );
          })}
        </div>
      </div>
      <Select value={kind} onChange={(e) => setKind(e.target.value as InteractionKind)} className="w-24 py-1 text-xs">
        {INTERACTION_KINDS.map((k) => (
          <option key={k} value={k}>
            {KIND_LABEL[k]}
          </option>
        ))}
      </Select>
      <Button size="sm" disabled={!ids.length} onClick={() => acceptCandidateAction(c.id, kind, ids)}>
        Log it
      </Button>
      <Button size="sm" variant="ghost" onClick={() => rejectCandidatesAction([c.id])}>
        Not a meetup
      </Button>
    </div>
  );
}
