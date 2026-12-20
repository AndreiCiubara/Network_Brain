"use client";

import * as React from "react";
import { bulkCircleAction, connectGroupAction } from "@/app/actions";
import { useApp } from "@/components/shell/app-provider";
import { CircleBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { MAX_GROUP_SIZE } from "@/core/constants";
import type { Status } from "@/core/scoring";
import { cn, formatLastContact, isTyping, tierLabel } from "@/lib/utils";
import type { PersonSummary } from "@/server/repositories/people";

type SortKey = "name" | "tier" | "circles" | "status" | "score" | "lastContact";

const STATUS_RANK: Record<Status, number> = { at_risk: 0, overdue: 1, healthy: 2 };

const comparators: Record<SortKey, (a: PersonSummary, b: PersonSummary) => number> = {
  name: (a, b) => a.displayName.localeCompare(b.displayName),
  tier: (a, b) => (a.tier ?? 9) - (b.tier ?? 9),
  circles: (a, b) => (a.circles[0]?.name ?? "~").localeCompare(b.circles[0]?.name ?? "~"),
  status: (a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status],
  score: (a, b) => a.score - b.score,
  lastContact: (a, b) => (a.lastContact ?? "").localeCompare(b.lastContact ?? ""),
};

export function PeopleTable() {
  const { people, circles, openPerson } = useApp();
  const [search, setSearch] = React.useState("");
  const [tier, setTier] = React.useState("all");
  const [circleId, setCircleId] = React.useState("all");
  const [status, setStatus] = React.useState("all");
  const [sort, setSort] = React.useState<{ key: SortKey; dir: 1 | -1 }>({ key: "name", dir: 1 });
  const [selected, setSelected] = React.useState<Set<number>>(new Set());
  const [bulkCircle, setBulkCircle] = React.useState("");
  const [notice, setNotice] = React.useState<string | null>(null);
  React.useEffect(() => setNotice(null), [selected]);
  const searchRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && !isTyping(e)) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const rows = React.useMemo(() => {
    const s = search.trim().toLowerCase();
    const filtered = people.filter(
      (p) =>
        (!s ||
          `${p.displayName} ${p.fullName ?? ""} ${p.nickname ?? ""} ${p.description ?? ""}`
            .toLowerCase()
            .includes(s)) &&
        (tier === "all" || (tier === "none" ? p.tier == null : p.tier === Number(tier))) &&
        (circleId === "all" ||
          (circleId === "none" ? p.circles.length === 0 : p.circles.some((c) => c.id === Number(circleId)))) &&
        (status === "all" || p.status === status),
    );
    const cmp = comparators[sort.key];
    return filtered.sort((a, b) => sort.dir * cmp(a, b) || a.displayName.localeCompare(b.displayName));
  }, [people, search, tier, circleId, status, sort]);

  // Drop selections that are no longer visible so bulk edits only touch what you can see.
  const visibleSelected = rows.filter((r) => selected.has(r.id)).map((r) => r.id);
  const allSelected = rows.length > 0 && visibleSelected.length === rows.length;

  const toggleSort = (key: SortKey) =>
    setSort((s) =>
      s.key === key
        ? { key, dir: s.dir === 1 ? -1 : 1 }
        : { key, dir: key === "score" || key === "lastContact" ? -1 : 1 },
    );

  const bulk = async (op: "add" | "remove") => {
    if (!bulkCircle.trim() || visibleSelected.length === 0) return;
    await bulkCircleAction(visibleSelected, bulkCircle.trim(), op);
    setBulkCircle("");
  };

  const Th = ({ k, children, className }: { k: SortKey; children: React.ReactNode; className?: string }) => (
    <th className={cn("px-3 py-2 text-left font-medium", className)}>
      <button type="button" onClick={() => toggleSort(k)} className="hover:text-foreground">
        {children}
        {sort.key === k && <span className="ml-1">{sort.dir === 1 ? "↑" : "↓"}</span>}
      </button>
    </th>
  );

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
        <Input
          ref={searchRef}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search…  ( / )"
          className="w-56"
        />
        <Select value={tier} onChange={(e) => setTier(e.target.value)} className="w-36">
          <option value="all">All tiers</option>
          {[1, 2, 3, 4].map((t) => (
            <option key={t} value={t}>
              {tierLabel(t as 1)}
            </option>
          ))}
          <option value="none">Untriaged</option>
        </Select>
        <Select value={circleId} onChange={(e) => setCircleId(e.target.value)} className="w-40">
          <option value="all">All circles</option>
          {circles.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
          <option value="none">No circle</option>
        </Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-32">
          <option value="all">Any status</option>
          <option value="healthy">Healthy</option>
          <option value="overdue">Overdue</option>
          <option value="at_risk">At risk</option>
        </Select>
        <span className="ml-auto text-sm text-muted">
          {rows.length} of {people.length}
        </span>
      </div>

      {visibleSelected.length > 0 && (
        <form
          className="flex items-center gap-2 border-b border-border bg-surface-2 px-4 py-2 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            bulk("add");
          }}
        >
          <span>{visibleSelected.length} selected</span>
          <Input
            list="bulk-circles"
            value={bulkCircle}
            onChange={(e) => setBulkCircle(e.target.value)}
            placeholder="Circle name"
            className="w-48 py-1"
          />
          <datalist id="bulk-circles">
            {circles.map((c) => (
              <option key={c.id} value={c.name} />
            ))}
          </datalist>
          <Button type="submit" size="sm">
            Add to circle
          </Button>
          <Button type="button" size="sm" variant="secondary" onClick={() => bulk("remove")}>
            Remove from circle
          </Button>
          <span className="mx-1 h-5 w-px bg-border" />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={visibleSelected.length < 2 || visibleSelected.length > MAX_GROUP_SIZE}
            title={
              visibleSelected.length > MAX_GROUP_SIZE
                ? `Select at most ${MAX_GROUP_SIZE}`
                : "Link every selected person to every other one"
            }
            onClick={async () => {
              const n = await connectGroupAction(visibleSelected, "friends");
              setNotice(`${n} new link${n === 1 ? "" : "s"}`);
            }}
          >
            They all know each other
          </Button>
          {notice && <span className="text-xs text-emerald-400">{notice}</span>}
          <Button type="button" size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            Clear
          </Button>
        </form>
      )}

      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-background text-xs text-muted">
            <tr className="border-b border-border">
              <th className="w-10 px-3 py-2">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)))}
                  aria-label="Select all"
                />
              </th>
              <Th k="name">Name</Th>
              <Th k="tier">Tier</Th>
              <Th k="circles">Circles</Th>
              <Th k="status">Status</Th>
              <Th k="score" className="text-right">
                Strength
              </Th>
              <Th k="lastContact">Last contact</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr
                key={p.id}
                onClick={() => openPerson(p.id)}
                className={cn(
                  "cursor-pointer border-b border-border/50 hover:bg-surface",
                  selected.has(p.id) && "bg-accent/5",
                )}
              >
                <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    checked={selected.has(p.id)}
                    onChange={() =>
                      setSelected((s) => {
                        const n = new Set(s);
                        if (n.has(p.id)) n.delete(p.id);
                        else n.add(p.id);
                        return n;
                      })
                    }
                    aria-label={`Select ${p.displayName}`}
                  />
                </td>
                <td className="px-3 py-2 font-medium">{p.displayName}</td>
                <td className={cn("px-3 py-2", p.tier == null && "text-muted")}>{tierLabel(p.tier)}</td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap gap-1">
                    {p.circles.map((c) => (
                      <CircleBadge key={c.id} name={c.name} color={c.color} />
                    ))}
                  </div>
                </td>
                <td className="px-3 py-2">
                  <StatusBadge status={p.status} />
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{Math.round(p.score)}</td>
                <td className="px-3 py-2 text-muted">{formatLastContact(p.lastContact)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
