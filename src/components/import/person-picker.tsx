"use client";

import * as Popover from "@radix-ui/react-popover";
import { ChevronDown } from "lucide-react";
import * as React from "react";
import { useApp } from "@/components/shell/app-provider";
import { Input } from "@/components/ui/input";
import type { Match } from "@/core/matching/name-match";
import { cn, searchPeople } from "@/lib/utils";
import type { PersonSummary } from "@/server/repositories/people";

/** What an outside name (chat sender, LinkedIn connection, contact) maps to. */
export type PickerValue = { type: "person"; id: number } | { type: "me" } | { type: "create" } | { type: "skip" };

export function PersonPicker({
  value,
  onChange,
  candidates,
  allowMe,
  allowCreate,
  skipLabel = "Skip",
}: {
  value: PickerValue;
  onChange: (v: PickerValue) => void;
  candidates: Match<PersonSummary>[];
  allowMe?: boolean;
  allowCreate?: boolean;
  skipLabel?: string;
}) {
  const { peopleById, people } = useApp();
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const results = searchPeople(people, search, 6);

  const label =
    value.type === "person"
      ? (peopleById.get(value.id)?.displayName ?? "?")
      : value.type === "me"
        ? "Me"
        : value.type === "create"
          ? "Create new person"
          : skipLabel;

  const choose = (v: PickerValue) => {
    onChange(v);
    setOpen(false);
    setSearch("");
  };

  const Option = ({ v, children, hint }: { v: PickerValue; children: React.ReactNode; hint?: string }) => (
    <button
      type="button"
      onClick={() => choose(v)}
      className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-surface-2"
    >
      <span className="truncate">{children}</span>
      {hint && <span className="ml-auto shrink-0 text-xs text-muted">{hint}</span>}
    </button>
  );

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className={cn(
            "flex w-48 items-center gap-1 rounded-md border px-2 py-1 text-left text-sm",
            value.type === "person" && "border-emerald-400/40 bg-emerald-400/10",
            value.type === "me" && "border-accent/40 bg-accent/10",
            value.type === "create" && "border-amber-400/40 bg-amber-400/10",
            value.type === "skip" && "border-border text-muted",
          )}
        >
          <span className="truncate">{label}</span>
          <ChevronDown className="ml-auto h-3.5 w-3.5 shrink-0 opacity-60" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={4}
          className="z-50 w-72 space-y-1 rounded-lg border border-border bg-surface p-2 shadow-2xl"
        >
          {candidates.length > 0 && (
            <div>
              <div className="px-2 py-1 text-[11px] uppercase tracking-wider text-muted">Suggested</div>
              {candidates.map((m) => (
                <Option
                  key={m.person.id}
                  v={{ type: "person", id: m.person.id }}
                  hint={`${Math.round(m.score * 100)}%`}
                >
                  {m.person.displayName}
                </Option>
              ))}
            </div>
          )}
          <Input
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search people…"
            className="py-1"
          />
          {results.map((p) => (
            <Option key={p.id} v={{ type: "person", id: p.id }}>
              {p.displayName}
            </Option>
          ))}
          <div className="border-t border-border pt-1">
            {allowMe && <Option v={{ type: "me" }}>This is me</Option>}
            {allowCreate && <Option v={{ type: "create" }}>Create new person</Option>}
            <Option v={{ type: "skip" }}>{skipLabel}</Option>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
