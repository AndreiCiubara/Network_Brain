"use client";

import type * as React from "react";
import { logInteractionAction } from "@/app/actions";
import { PingButton } from "@/components/interactions/ping-button";
import { useApp } from "@/components/shell/app-provider";
import { NO_CIRCLE_COLOR } from "@/core/constants";
import { cn, formatLastContact, tierLabel, todayIso } from "@/lib/utils";
import type { PersonSummary } from "@/server/repositories/people";

/** Compact clickable person line with one-click "messaged today" and full log actions. */
export function PersonRow({
  person: p,
  detail,
  right,
  actions = true,
  className,
}: {
  person: PersonSummary;
  detail?: React.ReactNode;
  right?: React.ReactNode;
  actions?: boolean;
  className?: string;
}) {
  const { openPerson, openQuickAdd } = useApp();
  return (
    <div
      onClick={() => openPerson(p.id)}
      className={cn(
        "group flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-surface-2",
        className,
      )}
    >
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: p.circles[0]?.color ?? NO_CIRCLE_COLOR }} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm">{p.displayName}</div>
        <div className="truncate text-xs text-muted">
          {detail ?? (
            <>
              {tierLabel(p.tier)} · last contact {formatLastContact(p.lastContact)}
            </>
          )}
        </div>
      </div>
      {right}
      {actions && (
        <div className="hidden shrink-0 gap-1 group-hover:flex" onClick={(e) => e.stopPropagation()}>
          <PingButton person={p} />
          <button
            type="button"
            title="Log a message today"
            onClick={() => logInteractionAction({ date: todayIso(), kind: "message", personIds: [p.id] })}
            className="rounded px-1.5 py-0.5 text-xs text-muted hover:bg-border hover:text-foreground"
          >
            ✓ Messaged
          </button>
          <button
            type="button"
            onClick={() => openQuickAdd("log", [p.id])}
            className="rounded px-1.5 py-0.5 text-xs text-muted hover:bg-border hover:text-foreground"
          >
            Log…
          </button>
        </div>
      )}
    </div>
  );
}

export function Card({
  title,
  count,
  action,
  children,
  className,
}: {
  title: string;
  count?: number;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-xl border border-border bg-surface p-4", className)}>
      <div className="mb-2 flex items-center gap-2">
        <h2 className="text-sm font-medium">{title}</h2>
        {count != null && <span className="rounded-full bg-surface-2 px-1.5 text-xs text-muted">{count}</span>}
        <div className="ml-auto">{action}</div>
      </div>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="px-2 py-1.5 text-sm text-muted">{children}</p>;
}
