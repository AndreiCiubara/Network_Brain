"use client";

import { Command } from "cmdk";
import { Sparkles } from "lucide-react";
import * as React from "react";
import { createPersonAction, logInteractionAction, parseNoteAction } from "@/app/actions";
import { useApp } from "@/components/shell/app-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input, inputClass, Textarea } from "@/components/ui/input";
import { INTERACTION_KINDS, type InteractionKind } from "@/core/constants";
import { cn, searchPeople, tierLabel, todayIso } from "@/lib/utils";

export type QuickAddMode = "root" | "log";

export function QuickAdd({
  state,
  onClose,
  onChangeMode,
}: {
  state: { mode: QuickAddMode; participantIds: number[] } | null;
  onClose: () => void;
  onChangeMode: (mode: QuickAddMode) => void;
}) {
  return (
    <Dialog open={!!state} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="p-0">
        <DialogTitle className="sr-only">Quick add</DialogTitle>
        {state?.mode === "log" ? (
          <LogInteractionForm initialIds={state.participantIds} onDone={onClose} />
        ) : (
          state && <RootMenu onClose={onClose} onLog={() => onChangeMode("log")} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function RootMenu({ onClose, onLog }: { onClose: () => void; onLog: () => void }) {
  const { people, openPerson } = useApp();
  const [query, setQuery] = React.useState("");
  const q = query.trim();
  const exactMatch = people.some((p) => p.displayName.toLowerCase() === q.toLowerCase());
  // Filter ourselves so "Add person" always stays first and Enter adds instantly.
  const matches = React.useMemo(() => searchPeople(people, q, 8), [people, q]);

  return (
    <Command loop shouldFilter={false} className="text-sm" label="Quick add">
      <Command.Input
        autoFocus
        value={query}
        onValueChange={setQuery}
        placeholder="Type a name to add or find someone…"
        className="w-full border-b border-border bg-transparent px-4 py-3 text-base outline-none placeholder:text-muted"
      />
      <Command.List className="max-h-80 overflow-y-auto p-2">
        {q && !exactMatch && (
          <Item
            value={`__add ${q}`}
            onSelect={async () => {
              const id = await createPersonAction(q);
              onClose();
              openPerson(id);
            }}
          >
            Add person <span className="font-medium">“{q}”</span>
            <Hint>Enter</Hint>
          </Item>
        )}
        {matches.length > 0 && (
          <Command.Group
            heading="People"
            className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-muted"
          >
            {matches.map((p) => (
              <Item
                key={p.id}
                value={`person-${p.id}`}
                onSelect={() => {
                  onClose();
                  openPerson(p.id);
                }}
              >
                {p.displayName}
                <Hint>{tierLabel(p.tier)}</Hint>
              </Item>
            ))}
          </Command.Group>
        )}
        <Item value="__log interaction" onSelect={onLog}>
          Log interaction…
          <Hint>{q ? "" : "Enter"}</Hint>
        </Item>
      </Command.List>
    </Command>
  );
}

function Item({ className, ...props }: React.ComponentProps<typeof Command.Item>) {
  return (
    <Command.Item
      className={cn(
        "flex cursor-pointer items-center gap-1 rounded-md px-3 py-2 data-[selected=true]:bg-surface-2",
        className,
      )}
      {...props}
    />
  );
}

function Hint({ children }: { children: React.ReactNode }) {
  return <span className="ml-auto text-xs text-muted">{children}</span>;
}

const KIND_LABELS: Record<InteractionKind, string> = {
  one_on_one: "1:1",
  group: "Group",
  call: "Call",
  message: "Message",
  event: "Event",
  other: "Other",
};

function LogInteractionForm({ initialIds, onDone }: { initialIds: number[]; onDone: () => void }) {
  const { people, peopleById, integrations } = useApp();
  const [ids, setIds] = React.useState<number[]>(initialIds);
  const [location, setLocation] = React.useState<string | null>(null);
  const [unresolved, setUnresolved] = React.useState<{ name: string; candidates: { id: number; name: string }[] }[]>(
    [],
  );
  const [search, setSearch] = React.useState("");
  const [highlight, setHighlight] = React.useState(0);
  const [kind, setKind] = React.useState<InteractionKind>("one_on_one");
  const [date, setDate] = React.useState(todayIso());
  const [note, setNote] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const matches = React.useMemo(
    () =>
      searchPeople(
        people.filter((p) => !ids.includes(p.id)),
        search,
        6,
      ),
    [people, ids, search],
  );

  const add = (id: number) => {
    setIds((x) => [...x, id]);
    setSearch("");
    setHighlight(0);
  };

  const submit = async () => {
    if (ids.length === 0) return setError("Pick at least one person.");
    setSaving(true);
    try {
      await logInteractionAction({ date, kind, note: note || null, location, personIds: ids });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
      setSaving(false);
    }
  };

  return (
    <form
      className="relative space-y-3 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          submit();
        }
      }}
    >
      <div className="flex items-center">
        <h2 className="text-base font-semibold">Log interaction</h2>
        {integrations.claude && (
          <FromNote
            onParsed={(r) => {
              setIds((x) => [...new Set([...x, ...r.names.flatMap((n) => (n.personId ? [n.personId] : []))])]);
              setUnresolved(r.names.filter((n) => !n.personId));
              setKind(r.kind);
              setDate(r.date);
              setNote(r.note);
              setLocation(r.location);
            }}
          />
        )}
      </div>
      {unresolved.length > 0 && (
        <div className="space-y-1 rounded-md border border-amber-400/30 bg-amber-400/5 p-2 text-xs">
          {unresolved.map((u) => (
            <div key={u.name} className="flex flex-wrap items-center gap-1.5">
              <span className="text-amber-400">Who is “{u.name}”?</span>
              {u.candidates.map((c) => (
                <button
                  type="button"
                  key={c.id}
                  onClick={(ev) => {
                    add(c.id);
                    setUnresolved((x) => x.filter((y) => y.name !== u.name));
                    // This chip disappears; keep focus in the form so ⌘Enter still saves.
                    ev.currentTarget.form?.querySelector("textarea")?.focus();
                  }}
                  className="rounded-full bg-surface-2 px-2 py-0.5 hover:bg-border"
                >
                  {c.name}
                </button>
              ))}
              <span className="text-muted">
                {u.candidates.length ? "or search below" : "search below or add them first"}
              </span>
              <button
                type="button"
                onClick={() => setUnresolved((x) => x.filter((y) => y.name !== u.name))}
                className="ml-auto text-muted"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      <div
        className={cn(
          inputClass,
          "flex flex-wrap items-center gap-1.5 focus-within:ring-2 focus-within:ring-accent/60",
        )}
      >
        {ids.map((id) => (
          <span key={id} className="flex items-center gap-1 rounded-full bg-accent/20 px-2 py-0.5 text-xs text-accent">
            {peopleById.get(id)?.displayName ?? `#${id}`}
            <button type="button" onClick={() => setIds((x) => x.filter((y) => y !== id))}>
              ×
            </button>
          </span>
        ))}
        <input
          // biome-ignore lint/a11y/noAutofocus: the quick-add dialog exists to start typing a name at once
          autoFocus={initialIds.length === 0}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setHighlight(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setHighlight((h) => Math.min(h + 1, matches.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setHighlight((h) => Math.max(h - 1, 0));
            } else if (e.key === "Enter" && !e.metaKey && !e.ctrlKey && matches[highlight]) {
              e.preventDefault();
              add(matches[highlight].id);
            } else if (e.key === "Backspace" && !search && ids.length) setIds((x) => x.slice(0, -1));
          }}
          placeholder={ids.length ? "Add more…" : "Who? Type a name, Enter to add"}
          className="min-w-32 flex-1 bg-transparent outline-none"
        />
      </div>
      {matches.length > 0 && (
        <ul className="-mt-2 rounded-md border border-border bg-surface-2 py-1 text-sm">
          {matches.map((p, i) => (
            <li
              key={p.id}
              onMouseDown={(e) => {
                e.preventDefault();
                add(p.id);
              }}
              className={cn("cursor-pointer px-3 py-1.5", i === highlight && "bg-border")}
            >
              {p.displayName}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-1">
        {INTERACTION_KINDS.map((k) => (
          <button
            type="button"
            key={k}
            onClick={() => setKind(k)}
            className={cn(
              "rounded-md border border-border px-2.5 py-1 text-xs",
              kind === k ? "border-accent bg-accent/15" : "text-muted hover:text-foreground",
            )}
          >
            {KIND_LABELS[k]}
          </button>
        ))}
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="ml-auto w-40 py-1" />
      </div>

      <Textarea
        autoFocus={initialIds.length > 0}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Note (optional)"
        rows={3}
      />

      {location && (
        <p className="text-xs text-muted">
          Location: {location}{" "}
          <button type="button" onClick={() => setLocation(null)} className="hover:text-foreground">
            ×
          </button>
        </p>
      )}
      {error && <p className="text-sm text-red-400">{error}</p>}
      <div className="flex items-center justify-end gap-2">
        <span className="mr-auto text-xs text-muted">
          <kbd>⌘</kbd>+<kbd>Enter</kbd> to save
        </span>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          Save
        </Button>
      </div>
    </form>
  );
}

type Parsed = Extract<Awaited<ReturnType<typeof parseNoteAction>>, { ok: true }>["value"];

/** "✨ From a note": Claude turns free text into the fields below; you still review and save. */
function FromNote({ onParsed }: { onParsed: (r: Parsed) => void }) {
  const [open, setOpen] = React.useState(false);
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="ml-auto inline-flex items-center gap-1 text-xs text-accent hover:underline"
      >
        <Sparkles className="h-3.5 w-3.5" /> From a note
      </button>
    );
  return (
    <div className="absolute inset-x-4 top-12 z-10 space-y-2 rounded-lg border border-border bg-surface p-3 shadow-xl">
      <Textarea
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        placeholder="coffee with Tudor and Vlad yesterday, Tudor stressed about exams"
      />
      <p className="text-[11px] text-muted">
        Only this text and today's date go to Claude. Names are matched to people on your machine.
      </p>
      {error && <p className="text-xs text-red-400">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={busy || text.trim().length < 3}
          onClick={async () => {
            setBusy(true);
            setError(null);
            const r = await parseNoteAction(text);
            setBusy(false);
            if (!r.ok) return setError(r.error);
            onParsed(r.value);
            setOpen(false);
            setText("");
          }}
        >
          {busy ? "Reading…" : "Fill in"}
        </Button>
      </div>
    </div>
  );
}
