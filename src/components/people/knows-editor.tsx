"use client";

import * as React from "react";
import { connectAction, deleteRelationshipAction, updateRelationshipAction } from "@/app/actions";
import { useApp } from "@/components/shell/app-provider";
import { Button } from "@/components/ui/button";
import { inputClass, Select } from "@/components/ui/input";
import { RELATIONSHIP_KINDS, type RelationshipKind } from "@/core/constants";
import { cn, searchPeople } from "@/lib/utils";
import type { PersonDetail } from "@/server/repositories/people";

/** Edges from this person to people they know (Phase 3). Me is never part of these. */
export function KnowsEditor({ detail }: { detail: PersonDetail }) {
  const { people, openPerson } = useApp();
  const me = detail.person.id;
  const [ids, setIds] = React.useState<number[]>([]);
  const [search, setSearch] = React.useState("");
  const [highlight, setHighlight] = React.useState(0);
  const [kind, setKind] = React.useState<RelationshipKind>("friends");
  const connected = React.useMemo(() => new Set(detail.relationships.map((r) => r.otherId)), [detail.relationships]);

  const matches = React.useMemo(
    () =>
      searchPeople(
        people.filter((p) => p.id !== me && !connected.has(p.id) && !ids.includes(p.id)),
        search,
        6,
      ),
    [people, me, connected, ids, search],
  );

  // "Knows everyone in BEMACS (12)" shortcuts for circles with people not yet linked.
  const circleShortcuts = detail.circles
    .map((c) => ({
      c,
      others: people.filter((p) => p.id !== me && !connected.has(p.id) && p.circles.some((x) => x.id === c.id)),
    }))
    .filter((x) => x.others.length > 0);

  const add = (id: number) => {
    setIds((x) => [...x, id]);
    setSearch("");
    setHighlight(0);
  };
  const submit = async () => {
    if (ids.length === 0) return;
    await connectAction(me, ids, kind);
    setIds([]);
  };

  return (
    <div className="space-y-2">
      {detail.relationships.length === 0 && <p className="text-sm text-muted">No connections yet.</p>}
      {detail.relationships.map((r) => (
        <div key={r.id} className="group flex items-center gap-2 text-sm">
          <button
            type="button"
            onClick={() => openPerson(r.otherId)}
            className="min-w-0 flex-1 truncate text-left hover:text-accent"
          >
            {r.otherName}
          </button>
          <Select
            value={r.kind}
            onChange={(e) => updateRelationshipAction(r.id, { kind: e.target.value as RelationshipKind })}
            className="w-32 py-0.5 text-xs"
          >
            {RELATIONSHIP_KINDS.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </Select>
          <Strength value={r.strength} onChange={(strength) => updateRelationshipAction(r.id, { strength })} />
          <button
            type="button"
            onClick={() => deleteRelationshipAction(r.id)}
            className="text-xs text-muted opacity-0 hover:text-red-400 group-hover:opacity-100"
            aria-label={`Remove link to ${r.otherName}`}
          >
            ✕
          </button>
        </div>
      ))}

      <form
        className="space-y-1.5 pt-1"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="flex gap-2">
          <div
            className={cn(
              inputClass,
              "flex w-auto min-w-0 flex-1 flex-wrap items-center gap-1.5 py-1 focus-within:ring-2 focus-within:ring-accent/60",
            )}
          >
            {ids.map((id) => (
              <span
                key={id}
                className="flex items-center gap-1 rounded-full bg-accent/20 px-2 py-0.5 text-xs text-accent"
              >
                {people.find((p) => p.id === id)?.displayName}
                <button type="button" onClick={() => setIds((x) => x.filter((y) => y !== id))}>
                  ×
                </button>
              </span>
            ))}
            <input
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
                } else if (e.key === "Enter" && matches[highlight]) {
                  e.preventDefault();
                  add(matches[highlight].id);
                } else if (e.key === "Backspace" && !search && ids.length) setIds((x) => x.slice(0, -1));
              }}
              placeholder={ids.length ? "More… (Enter on empty saves)" : "Knows…"}
              className="w-full min-w-16 flex-1 bg-transparent text-sm outline-none"
            />
          </div>
          <Select
            value={kind}
            onChange={(e) => setKind(e.target.value as RelationshipKind)}
            className="w-24 shrink-0 text-xs"
          >
            {RELATIONSHIP_KINDS.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </Select>
          <Button type="submit" size="sm" variant="secondary" className="h-[34px]" disabled={ids.length === 0}>
            Add
          </Button>
        </div>
        {matches.length > 0 && (
          <ul className="rounded-md border border-border bg-surface-2 py-1 text-sm">
            {matches.map((p, i) => (
              <li
                key={p.id}
                onMouseDown={(e) => {
                  e.preventDefault();
                  add(p.id);
                }}
                className={cn("cursor-pointer px-3 py-1", i === highlight && "bg-border")}
              >
                {p.displayName}
              </li>
            ))}
          </ul>
        )}
      </form>

      {circleShortcuts.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {circleShortcuts.map(({ c, others }) => (
            <button
              type="button"
              key={c.id}
              onClick={() =>
                connectAction(
                  me,
                  others.map((o) => o.id),
                  c.name.toLowerCase() === "family" ? "family" : "classmates",
                )
              }
              className="rounded-full border border-dashed border-border px-2 py-0.5 text-xs text-muted hover:text-foreground"
              title={others.map((o) => o.displayName).join(", ")}
            >
              + knows everyone in {c.name} ({others.length})
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Strength({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex shrink-0 gap-0.5" title={["", "weak", "medium", "strong"][value]}>
      {[1, 2, 3].map((v) => (
        <button
          type="button"
          key={v}
          onClick={() => onChange(v)}
          aria-label={`Strength ${v}`}
          className={cn("h-2.5 w-2.5 rounded-full", v <= value ? "bg-accent" : "bg-border hover:bg-muted")}
        />
      ))}
    </div>
  );
}
