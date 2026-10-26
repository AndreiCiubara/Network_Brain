"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { useApp } from "./app-provider";

const LINKS = [
  { href: "/", label: "Brain" },
  { href: "/triage", label: "Triage" },
  { href: "/people", label: "People" },
];

export function Nav() {
  const pathname = usePathname();
  const { people, openQuickAdd } = useApp();
  const untriaged = people.filter((p) => p.tier == null).length;

  return (
    <header className="flex h-12 shrink-0 items-center gap-1 border-b border-border px-4">
      <span className="mr-4 text-sm font-semibold tracking-tight">Network Brain</span>
      {LINKS.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className={cn(
            "rounded-md px-3 py-1.5 text-sm text-muted hover:text-foreground",
            pathname === l.href && "bg-surface-2 text-foreground",
          )}
        >
          {l.label}
          {l.href === "/triage" && untriaged > 0 && (
            <span className="ml-1.5 rounded-full bg-accent/20 px-1.5 text-xs text-accent">{untriaged}</span>
          )}
        </Link>
      ))}
      <button
        onClick={() => openQuickAdd()}
        className="ml-auto flex items-center gap-2 rounded-md border border-border px-3 py-1 text-sm text-muted hover:text-foreground"
      >
        Add / log <kbd>⌘K</kbd>
      </button>
    </header>
  );
}
