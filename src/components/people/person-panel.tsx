"use client";

import { CalendarPlus, ExternalLink } from "lucide-react";
import * as React from "react";
import {
  addCircleAction,
  addHandleAction,
  archivePersonAction,
  deleteHandleAction,
  getPersonDetailAction,
  logInteractionAction,
  removeCircleAction,
  setPrimaryHandleAction,
  updateHandleAction,
  updatePersonAction,
} from "@/app/actions";
import { CheckInDialog } from "@/components/interactions/checkin-dialog";
import { PingButton } from "@/components/interactions/ping-button";
import { ScheduleDialog } from "@/components/interactions/schedule-dialog";
import { KnowsEditor } from "@/components/people/knows-editor";
import { PersonTimeline } from "@/components/people/person-timeline";
import { useApp } from "@/components/shell/app-provider";
import { CircleBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, inputClass, Select, Textarea } from "@/components/ui/input";
import { GENDERS, HANDLE_KINDS, type HandleKind, TIERS, type Tier } from "@/core/constants";
import { handleUrl } from "@/core/handles";
import { cn, formatLastContact, isTyping, tierLabel, todayIso } from "@/lib/utils";
import type { PersonDetail } from "@/server/repositories/people";

type Patch = Parameters<typeof updatePersonAction>[1];

export function PersonPanel({ personId, onClose }: { personId: number | null; onClose: () => void }) {
  const { people, revision } = useApp();
  const [detail, setDetail] = React.useState<PersonDetail | null>(null);

  // Refetch whenever the person changes or any mutation refreshes the shared people list.
  React.useEffect(() => {
    if (personId == null) return setDetail(null);
    let live = true;
    getPersonDetailAction(personId).then((d) => live && setDetail(d));
    return () => {
      live = false;
    };
  }, [personId, people, revision]);

  React.useEffect(() => {
    if (personId == null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isTyping(e) && !document.querySelector("[role=dialog]")) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [personId, onClose]);

  if (personId == null) return null;

  return (
    <aside className="fixed bottom-0 right-0 top-12 z-40 w-full max-w-[420px] overflow-y-auto border-l border-border bg-surface shadow-2xl">
      {!detail || detail.person.id !== personId ? (
        <div className="p-4 text-sm text-muted">Loading…</div>
      ) : (
        <PanelBody key={detail.person.id} detail={detail} onClose={onClose} />
      )}
    </aside>
  );
}

function PanelBody({ detail, onClose }: { detail: PersonDetail; onClose: () => void }) {
  const { circles, requestTierChange, openQuickAdd, peopleById, integrations } = useApp();
  const [scheduling, setScheduling] = React.useState(false);
  const p = detail.person;
  const summary = peopleById.get(p.id);
  const save = (patch: Patch) => updatePersonAction(p.id, patch);

  return (
    <div className="space-y-5 p-4">
      <div className="flex items-start gap-2">
        <EditableText
          value={p.displayName}
          onSave={(v) => v && save({ displayName: v })}
          className="border-transparent bg-transparent px-1 text-lg font-semibold hover:border-border"
        />
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
          ✕
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
        <StatusBadge status={detail.status} />
        <span>Strength {Math.round(detail.score)}</span>
        <span>Last contact {formatLastContact(detail.lastContact)}</span>
      </div>

      {summary && (
        <div className="flex flex-wrap items-center gap-2">
          <PingButton person={summary} label="Ping on WhatsApp" className="border border-border px-2 py-1" />
          {integrations.claude && <CheckInDialog person={summary} />}
          {integrations.google === "connected" && (
            <>
              <Button size="sm" variant="secondary" onClick={() => setScheduling(true)}>
                <CalendarPlus className="h-3.5 w-3.5" /> Schedule 1:1
              </Button>
              <ScheduleDialog person={summary} open={scheduling} onOpenChange={setScheduling} />
            </>
          )}
        </div>
      )}

      <Section title="Tier">
        <div className="flex gap-1">
          {[...TIERS, null].map((t) => (
            <button
              type="button"
              key={String(t)}
              onClick={() => requestTierChange(p.id, t as Tier | null)}
              className={cn(
                "flex-1 rounded-md border border-border px-2 py-1.5 text-xs",
                p.tier === t ? "border-accent bg-accent/15 text-foreground" : "text-muted hover:text-foreground",
              )}
            >
              {t == null ? "Untriaged" : tierLabel(t)}
            </button>
          ))}
        </div>
      </Section>

      <Section title="Circles">
        <div className="flex flex-wrap items-center gap-1.5">
          {detail.circles.map((c) => (
            <CircleBadge key={c.id} name={c.name} color={c.color} onRemove={() => removeCircleAction(p.id, c.name)} />
          ))}
          <AddCircleInput
            options={circles.map((c) => c.name).filter((n) => !detail.circles.some((c) => c.name === n))}
            onAdd={(name) => addCircleAction(p.id, name)}
          />
        </div>
      </Section>

      <Section
        title="Timeline"
        action={
          <div className="flex gap-1">
            <Button
              size="sm"
              variant="ghost"
              title="Log a message today"
              onClick={() => logInteractionAction({ date: todayIso(), kind: "message", personIds: [p.id] })}
            >
              ✓ Messaged today
            </Button>
            <Button size="sm" variant="secondary" onClick={() => openQuickAdd("log", [p.id])}>
              + Log
            </Button>
          </div>
        }
      >
        <PersonTimeline detail={detail} />
      </Section>

      <Section title={`Knows (${detail.relationships.length})`}>
        <KnowsEditor detail={detail} />
      </Section>

      <Section title="Details">
        <div className="grid grid-cols-[96px_1fr] items-center gap-x-3 gap-y-2 text-sm">
          <Label>Full name</Label>
          <EditableText value={p.fullName} onSave={(v) => save({ fullName: v })} />
          <Label>Nickname</Label>
          <EditableText value={p.nickname} onSave={(v) => save({ nickname: v })} />
          <Label>Gender</Label>
          <div className="flex gap-1">
            {[...GENDERS, null].map((g) => (
              <button
                type="button"
                key={String(g)}
                onClick={() => save({ gender: g })}
                className={cn(
                  "rounded-md border border-border px-2 py-1 text-xs",
                  p.gender === g ? "border-accent bg-accent/15" : "text-muted hover:text-foreground",
                )}
              >
                {g ?? "–"}
              </button>
            ))}
          </div>
          <Label>Birthday</Label>
          <Input
            type="date"
            defaultValue={p.birthday ?? ""}
            onBlur={(e) => e.target.value !== (p.birthday ?? "") && save({ birthday: e.target.value || null })}
          />
          <Label>City</Label>
          <EditableText value={p.city} onSave={(v) => save({ city: v })} />
          <Label>Company</Label>
          <EditableText value={p.company} onSave={(v) => save({ company: v })} />
          <Label>Position</Label>
          <EditableText value={p.position} onSave={(v) => save({ position: v })} />
          <Label>How met</Label>
          <EditableText value={p.howMet} onSave={(v) => save({ howMet: v })} />
          <Label>Interests</Label>
          <EditableText
            value={p.interests.join(", ")}
            placeholder="chess, climbing, …"
            onSave={(v) =>
              save({
                interests: (v ?? "")
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
          />
        </div>
        <div className="mt-3 flex gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={p.isFamily} onChange={(e) => save({ isFamily: e.target.checked })} />
            Family
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={p.isPromotionCandidate}
              onChange={(e) => save({ isPromotionCandidate: e.target.checked })}
            />
            Promotion candidate
          </label>
        </div>
      </Section>

      <Section title="Notes">
        <EditableText
          multiline
          value={p.description}
          onSave={(v) => save({ description: v })}
          placeholder="Markdown…"
        />
      </Section>

      <Section title="Contact">
        <Handles detail={detail} />
      </Section>

      <div className="border-t border-border pt-4">
        <Button
          variant="danger"
          size="sm"
          onClick={async () => {
            if (!confirm(`Archive ${p.displayName}? They'll be hidden everywhere.`)) return;
            await archivePersonAction(p.id, true);
            onClose();
          }}
        >
          Archive person
        </Button>
      </div>
    </div>
  );
}

function HandleLink({ kind, value }: { kind: HandleKind; value: string }) {
  const { whatsapp } = useApp();
  const url = handleUrl(kind, value, whatsapp.countryCode);
  if (!url) return <span className="w-4" />;
  return (
    <a href={url} target="_blank" rel="noreferrer" title={`Open ${kind}`} className="text-muted hover:text-accent">
      <ExternalLink className="h-3.5 w-3.5" />
    </a>
  );
}

function Handles({ detail }: { detail: PersonDetail }) {
  const [kind, setKind] = React.useState<string>("phone");
  const [value, setValue] = React.useState("");
  return (
    <div className="space-y-2">
      {detail.handles.map((h) => (
        <div key={h.id} className="flex items-center gap-2">
          <Select
            className="w-28 shrink-0"
            value={h.kind}
            onChange={(e) => updateHandleAction(h.id, { kind: e.target.value })}
          >
            {HANDLE_KINDS.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </Select>
          <EditableText value={h.value} onSave={(v) => v && updateHandleAction(h.id, { value: v })} />
          <HandleLink kind={h.kind} value={h.value} />
          <button
            type="button"
            title={h.isPrimary ? "Primary" : "Make primary"}
            onClick={() => setPrimaryHandleAction(h.id)}
            className={cn("text-sm", h.isPrimary ? "text-amber-400" : "text-muted hover:text-amber-400")}
          >
            ★
          </button>
          <button
            type="button"
            onClick={() => deleteHandleAction(h.id)}
            className="text-sm text-muted hover:text-red-400"
          >
            ✕
          </button>
        </div>
      ))}
      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!value.trim()) return;
          await addHandleAction(detail.person.id, kind, value);
          setValue("");
        }}
      >
        <Select className="w-28 shrink-0" value={kind} onChange={(e) => setKind(e.target.value)}>
          {HANDLE_KINDS.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </Select>
        <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder="Add handle…" />
        <Button type="submit" size="sm" variant="secondary" className="h-[34px]">
          Add
        </Button>
      </form>
    </div>
  );
}

export function AddCircleInput({
  options,
  onAdd,
  autoFocus,
  onDone,
}: {
  options: string[];
  onAdd: (name: string) => unknown;
  autoFocus?: boolean;
  onDone?: () => void;
}) {
  const [value, setValue] = React.useState("");
  const listId = React.useId();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) onAdd(value.trim());
        setValue("");
        onDone?.();
      }}
    >
      <input
        // biome-ignore lint/a11y/noAutofocus: opt-in prop, set only when the field was opened by a click
        autoFocus={autoFocus}
        list={listId}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onDone?.()}
        onBlur={() => onDone?.()}
        placeholder="+ circle"
        className={cn(inputClass, "h-6 w-28 rounded-full px-2 py-0 text-xs")}
      />
      <datalist id={listId}>
        {options.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
    </form>
  );
}

/** Text input that saves on blur (or Enter for single-line). Saves `null` for empty. */
function EditableText({
  value,
  onSave,
  multiline,
  placeholder,
  className,
}: {
  value: string | null;
  onSave: (v: string | null) => unknown;
  multiline?: boolean;
  placeholder?: string;
  className?: string;
}) {
  const [draft, setDraft] = React.useState(value ?? "");
  const focused = React.useRef(false);
  React.useEffect(() => {
    if (!focused.current) setDraft(value ?? "");
  }, [value]);

  const commit = () => {
    focused.current = false;
    const next = draft.trim() || null;
    if (next !== (value ?? null)) onSave(next);
  };
  const props = {
    value: draft,
    placeholder,
    onFocus: () => (focused.current = true),
    onChange: (e: React.ChangeEvent<HTMLInputElement & HTMLTextAreaElement>) => setDraft(e.target.value),
    onBlur: commit,
    className,
  };
  return multiline ? (
    <Textarea {...props} rows={5} />
  ) : (
    <Input {...props} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
  );
}

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-xs font-medium uppercase tracking-wider text-muted">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <span className="text-muted">{children}</span>;
}
