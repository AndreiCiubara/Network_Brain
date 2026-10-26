"use client";

import { Command } from "cmdk";
import * as React from "react";
import { createPersonAction, logInteractionAction } from "@/app/actions";
import { INTERACTION_KINDS, type InteractionKind } from "@/lib/constants";
import { cn, todayIso, tierLabel } from "@/lib/utils";
import { useApp } from "./app-provider";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
import { Input, Textarea, inputClass } from "./ui/input";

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
  const matches = React.useMemo(() => {
    const s = q.toLowerCase();
    if (!s) return [];
    return people
      .filter((p) => `${p.displayName} ${p.fullName ?? ""} ${p.nickname ?? ""}`.toLowerCase().includes(s))
      .sort((a, b) => Number(!a.displayName.toLowerCase().startsWith(s)) - Number(!b.displayName.toLowerCase().startsWith(s)))
      .slice(0, 8);
  }, [people, q]);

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
          <Command.Group heading="People" className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-muted">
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
  const { people, peopleById } = useApp();
  const [ids, setIds] = React.useState<number[]>(initialIds);
  const [search, setSearch] = React.useState("");
  const [highlight, setHighlight] = React.useState(0);
  const [kind, setKind] = React.useState<InteractionKind>("one_on_one");
  const [date, setDate] = React.useState(todayIso());
  const [note, setNote] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const matches = React.useMemo(() => {
    const s = search.trim().toLowerCase();
    if (!s) return [];
    return people
      .filter((p) => !ids.includes(p.id) && `${p.displayName} ${p.fullName ?? ""} ${p.nickname ?? ""}`.toLowerCase().includes(s))
      .slice(0, 6);
  }, [people, ids, search]);

  const add = (id: number) => {
    setIds((x) => [...x, id]);
    setSearch("");
    setHighlight(0);
  };

  const submit = async () => {
    if (ids.length === 0) return setError("Pick at least one person.");
    setSaving(true);
    try {
      await logInteractionAction({ date, kind, note: note || null, personIds: ids });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
      setSaving(false);
    }
  };

  return (
    <form
      className="space-y-3 p-4"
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
      <h2 className="text-base font-semibold">Log interaction</h2>

      <div className={cn(inputClass, "flex flex-wrap items-center gap-1.5 focus-within:ring-2 focus-within:ring-accent/60")}>
        {ids.map((id) => (
          <span key={id} className="flex items-center gap-1 rounded-full bg-accent/20 px-2 py-0.5 text-xs text-accent">
            {peopleById.get(id)?.displayName ?? `#${id}`}
            <button type="button" onClick={() => setIds((x) => x.filter((y) => y !== id))}>
              ×
            </button>
          </span>
        ))}
        <input
          autoFocus={initialIds.length === 0}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setHighlight(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") (e.preventDefault(), setHighlight((h) => Math.min(h + 1, matches.length - 1)));
            else if (e.key === "ArrowUp") (e.preventDefault(), setHighlight((h) => Math.max(h - 1, 0)));
            else if (e.key === "Enter" && !e.metaKey && !e.ctrlKey && matches[highlight]) {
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
              onMouseDown={(e) => (e.preventDefault(), add(p.id))}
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
