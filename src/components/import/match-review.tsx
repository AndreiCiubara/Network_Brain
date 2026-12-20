"use client";

import * as React from "react";
import { applyMatchesAction } from "@/app/actions";
import { PersonPicker, type PickerValue } from "@/components/import/person-picker";
import { useApp } from "@/components/shell/app-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { HandleKind } from "@/core/constants";
import { matchName } from "@/core/matching/name-match";
import { cn } from "@/lib/utils";

export interface ImportRow {
  key: string;
  name: string;
  detail?: string | null;
  handles: { kind: HandleKind; value: string }[];
  company?: string | null;
  position?: string | null;
}

type Filter = "all" | "matched" | "review" | "none";
const PAGE = 50;

/**
 * Review fuzzy matches between imported rows and people. Confident, unambiguous matches are
 * preselected; everything else is skipped until you choose. Nothing is saved until Apply.
 */
export function MatchReview({ rows, source }: { rows: ImportRow[]; source: string }) {
  const { people, whatsapp } = useApp();
  const [filter, setFilter] = React.useState<Filter>("all");
  const [search, setSearch] = React.useState("");
  const [shown, setShown] = React.useState(PAGE);
  const [result, setResult] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const matches = React.useMemo(
    () => new Map(rows.map((r) => [r.key, matchName(r.name, people, { defaultCountryCode: whatsapp.countryCode })])),
    [rows, people, whatsapp.countryCode],
  );
  const [choice, setChoice] = React.useState<Record<string, PickerValue>>({});
  React.useEffect(() => {
    const next: Record<string, PickerValue> = {};
    for (const r of rows) {
      const m = matches.get(r.key)!;
      next[r.key] =
        m.matches[0] && m.matches[0].score >= 0.9 && !m.ambiguous
          ? { type: "person", id: m.matches[0].person.id }
          : { type: "skip" };
    }
    setChoice(next);
    setResult(null);
    // Only when a new file is loaded: re-running after Apply refreshes `people` would wipe your choices.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);

  const status = (r: ImportRow): Exclude<Filter, "all"> => {
    if (choice[r.key]?.type === "person" || choice[r.key]?.type === "create") return "matched";
    return matches.get(r.key)!.matches.length ? "review" : "none";
  };
  const counts = { all: rows.length, matched: 0, review: 0, none: 0 };
  for (const r of rows) counts[status(r)]++;

  const s = search.trim().toLowerCase();
  const visible = rows.filter(
    (r) =>
      (filter === "all" || status(r) === filter) && (!s || `${r.name} ${r.detail ?? ""}`.toLowerCase().includes(s)),
  );

  const apply = async () => {
    setBusy(true);
    try {
      const items = rows.flatMap((r): Parameters<typeof applyMatchesAction>[0] => {
        const c = choice[r.key];
        const base = { handles: r.handles, company: r.company ?? null, position: r.position ?? null };
        if (c?.type === "person") return [{ ...base, personId: c.id }];
        if (c?.type === "create") return [{ ...base, createName: r.name, howMet: source }];
        return [];
      });
      const res = await applyMatchesAction(items);
      setResult(
        `Updated ${res.updated}, created ${res.created}, added ${res.handlesAdded} contact handle${res.handlesAdded === 1 ? "" : "s"}.`,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ["all", "All"],
            ["matched", "Will update"],
            ["review", "Needs review"],
            ["none", "No match"],
          ] as const
        ).map(([f, label]) => (
          <button
            type="button"
            key={f}
            onClick={() => {
              setFilter(f);
              setShown(PAGE);
            }}
            className={cn(
              "rounded-md px-2.5 py-1 text-xs",
              filter === f ? "bg-accent/20 text-accent" : "text-muted hover:text-foreground",
            )}
          >
            {label} ({counts[f]})
          </button>
        ))}
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter…"
          className="ml-auto w-48 py-1"
        />
      </div>

      <div className="divide-y divide-border/50">
        {visible.slice(0, shown).map((r) => (
          <div key={r.key} className="flex items-center gap-3 py-1.5 text-sm">
            <div className="min-w-0 flex-1">
              <div className="truncate">{r.name}</div>
              {r.detail && <div className="truncate text-xs text-muted">{r.detail}</div>}
            </div>
            {matches.get(r.key)!.ambiguous && choice[r.key]?.type === "skip" && (
              <span className="text-xs text-amber-400">several matches</span>
            )}
            <PersonPicker
              value={choice[r.key] ?? { type: "skip" }}
              onChange={(v) => setChoice((c) => ({ ...c, [r.key]: v }))}
              candidates={matches.get(r.key)!.matches}
              allowCreate
            />
          </div>
        ))}
        {visible.length === 0 && <p className="py-2 text-sm text-muted">Nothing here.</p>}
      </div>
      {visible.length > shown && (
        <button type="button" onClick={() => setShown((n) => n + PAGE)} className="text-xs text-accent hover:underline">
          Show {Math.min(PAGE, visible.length - shown)} more
        </button>
      )}

      <div className="flex items-center gap-3 border-t border-border pt-3">
        <span className="text-sm text-muted">{counts.matched} to apply</span>
        <Button className="ml-auto" onClick={apply} disabled={busy || counts.matched === 0}>
          Apply
        </Button>
      </div>
      {result && <p className="text-sm text-emerald-400">{result}</p>}
    </div>
  );
}
