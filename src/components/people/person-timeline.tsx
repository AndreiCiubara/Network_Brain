"use client";

import * as React from "react";
import { deleteInteractionAction } from "@/app/actions";
import type { InteractionKind } from "@/core/constants";
import { daysBetween } from "@/core/scoring";
import { cn, tierLabel } from "@/lib/utils";
import type { PersonDetail } from "@/server/repositories/people";

const KIND_STYLES: Record<InteractionKind, { label: string; dot: string }> = {
  one_on_one: { label: "1:1", dot: "bg-emerald-400" },
  call: { label: "Call", dot: "bg-sky-400" },
  event: { label: "Event", dot: "bg-violet-400" },
  group: { label: "Group", dot: "bg-teal-400" },
  message: { label: "Message", dot: "bg-slate-400" },
  other: { label: "Other", dot: "bg-slate-500" },
};

type Entry =
  | { type: "interaction"; date: string; item: PersonDetail["interactions"][number] }
  | { type: "tier"; date: string; item: PersonDetail["tierLog"][number] }
  | { type: "added"; date: string };

const INITIAL = 12;

/** Interactions, tier changes and the date they were added, newest first, with gaps called out. */
export function PersonTimeline({ detail }: { detail: PersonDetail }) {
  const [showAll, setShowAll] = React.useState(false);

  const entries = React.useMemo(() => {
    const all: Entry[] = [
      ...detail.interactions.map((item) => ({ type: "interaction" as const, date: item.date, item })),
      ...detail.tierLog.map((item) => ({ type: "tier" as const, date: item.changedAt.slice(0, 10), item })),
      { type: "added" as const, date: detail.person.createdAt.slice(0, 10) },
    ];
    // Stable sort keeps same-day interactions above the tier change they may have prompted.
    const sorted = all.sort((a, b) => b.date.localeCompare(a.date));
    // Backdated history can predate the "added" date; only show it when it's genuinely the start.
    const addedIdx = sorted.findIndex((e) => e.type === "added");
    return addedIdx === sorted.length - 1 ? sorted : sorted.filter((_, i) => i !== addedIdx);
  }, [detail]);

  if (detail.interactions.length === 0 && entries.every((e) => e.type !== "tier")) {
    return (
      <p className="text-sm text-muted">
        No interactions yet. Press <kbd>L</kbd> or “+ Log”.
      </p>
    );
  }

  const shown = showAll ? entries : entries.slice(0, INITIAL);

  return (
    <div>
      <ol className="relative ml-1 border-l border-border">
        {shown.map((e, idx) => {
          const prev = shown[idx + 1];
          const gap = e.type === "interaction" && prev ? daysBetween(prev.date, toDate(e.date)) : 0;
          return (
            <React.Fragment key={`${e.type}-${idx}`}>
              <li className="group relative pb-3 pl-4">
                <span
                  className={cn(
                    "absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-surface",
                    e.type === "interaction"
                      ? KIND_STYLES[e.item.kind].dot
                      : e.type === "tier"
                        ? "bg-accent"
                        : "bg-border",
                  )}
                />
                <EntryBody entry={e} />
              </li>
              {gap >= 30 && (
                <li className="pb-3 pl-4 text-[11px] uppercase tracking-wider text-muted/60">{formatGap(gap)} gap</li>
              )}
            </React.Fragment>
          );
        })}
      </ol>
      {entries.length > INITIAL && (
        <button
          type="button"
          onClick={() => setShowAll((s) => !s)}
          className="ml-5 text-xs text-accent hover:underline"
        >
          {showAll ? "Show less" : `Show all ${entries.length}`}
        </button>
      )}
    </div>
  );
}

function EntryBody({ entry: e }: { entry: Entry }) {
  if (e.type === "added") {
    return <div className="text-xs text-muted">{e.date} · added to the network</div>;
  }
  if (e.type === "tier") {
    return (
      <div className="text-xs text-muted">
        {e.date} ·{" "}
        <span className="text-foreground">
          {tierLabel(e.item.fromTier)} → {tierLabel(e.item.toTier)}
        </span>
        {e.item.reason && <> · {e.item.reason}</>}
      </div>
    );
  }
  const i = e.item;
  return (
    <div className="text-sm">
      <div className="flex items-center gap-2">
        <span className="text-muted">{i.date}</span>
        <span>{KIND_STYLES[i.kind].label}</span>
        {i.with.length > 0 && <span className="truncate text-muted">with {i.with.join(", ")}</span>}
        <button
          type="button"
          onClick={() => confirm("Delete this interaction for everyone in it?") && deleteInteractionAction(i.id)}
          className="ml-auto shrink-0 text-xs text-muted opacity-0 hover:text-red-400 group-hover:opacity-100"
        >
          delete
        </button>
      </div>
      {i.note && <p className="mt-0.5 whitespace-pre-wrap text-muted">{i.note}</p>}
    </div>
  );
}

function toDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function formatGap(days: number) {
  if (days < 60) return `${Math.round(days / 7)} weeks`;
  if (days < 365) return `${Math.round(days / 30)} months`;
  return `${(days / 365).toFixed(1).replace(/\.0$/, "")} years`;
}
