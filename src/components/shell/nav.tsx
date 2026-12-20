"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useApp } from "@/components/shell/app-provider";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/", label: "Brain" },
  { href: "/graph", label: "Graph" },
  { href: "/dashboard", label: "Dashboard" },
  { href: "/review", label: "Review" },
  { href: "/events", label: "Events" },
  { href: "/metrics", label: "Metrics" },
  { href: "/triage", label: "Triage" },
  { href: "/people", label: "People" },
  { href: "/import", label: "Import" },
  { href: "/settings", label: "Settings" },
];

export function Nav({ reviewDue }: { reviewDue: boolean }) {
  const pathname = usePathname();
  const { people, openQuickAdd } = useApp();
  const untriaged = people.filter((p) => p.tier == null).length;

  return (
    <header className="flex h-12 shrink-0 items-center gap-1 border-b border-border px-4">
      <span className="mr-3 shrink-0 text-sm font-semibold tracking-tight">Network Brain</span>
      <nav className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]">
        {LINKS.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className={cn(
              "shrink-0 whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm text-muted hover:text-foreground",
              pathname === l.href && "bg-surface-2 text-foreground",
            )}
          >
            {l.label}
            {l.href === "/review" && reviewDue && (
              <span
                className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-amber-400 align-middle"
                title="This week's review isn't done yet"
              />
            )}
            {l.href === "/triage" && untriaged > 0 && (
              <span className="ml-1.5 rounded-full bg-accent/20 px-1.5 text-xs text-accent">{untriaged}</span>
            )}
          </Link>
        ))}
      </nav>
      <button
        type="button"
        onClick={() => openQuickAdd("log")}
        className="flex shrink-0 items-center gap-2 rounded-md border border-border px-3 py-1 text-sm text-muted hover:text-foreground"
      >
        Log <kbd>L</kbd>
      </button>
      <button
        type="button"
        onClick={() => openQuickAdd()}
        className="flex shrink-0 items-center gap-2 rounded-md border border-border px-3 py-1 text-sm text-muted hover:text-foreground"
      >
        Add / log <kbd>⌘K</kbd>
      </button>
    </header>
  );
}
