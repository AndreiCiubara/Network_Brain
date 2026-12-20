"use client";

import * as React from "react";
import { addCircleAction, removeCircleAction, setTierAction, undoTierAction, updatePersonAction } from "@/app/actions";
import { AddCircleInput } from "@/components/people/person-panel";
import { useApp } from "@/components/shell/app-provider";
import { CircleBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GENDERS, type Gender, type Tier } from "@/core/constants";
import { cn, isTyping, TIER_LABELS } from "@/lib/utils";

type UndoEntry =
  | { kind: "tier"; id: number }
  | { kind: "skip"; id: number }
  | { kind: "gender"; id: number; prev: Gender | null }
  | { kind: "circle"; id: number; name: string };

const GENDER_CYCLE: (Gender | null)[] = [null, ...GENDERS];

export function Triage() {
  const { people, peopleById, circles, openPerson } = useApp();

  // Snapshot the queue on mount so server refreshes never reshuffle cards mid-session.
  const [queue, setQueue] = React.useState<number[]>(() => people.filter((p) => p.tier == null).map((p) => p.id));
  const [total] = React.useState(queue.length);
  const [done, setDone] = React.useState(0);
  const [undo, setUndo] = React.useState<UndoEntry[]>([]);
  const [addingCircle, setAddingCircle] = React.useState(false);
  const [flash, setFlash] = React.useState<string | null>(null);
  // Optimistic per-card edits, so rapid keypresses read their own writes.
  const [genders, setGenders] = React.useState<Record<number, Gender | null>>({});
  const [added, setAdded] = React.useState<Record<number, string[]>>({});

  // Serialize server writes so an undo can never overtake the change it reverts.
  const chain = React.useRef<Promise<unknown>>(Promise.resolve());
  const run = React.useCallback((fn: () => Promise<unknown>) => {
    chain.current = chain.current.then(fn).catch((e) => setFlash(`Save failed: ${e instanceof Error ? e.message : e}`));
  }, []);

  const currentId = queue[0];
  const current = currentId != null ? peopleById.get(currentId) : undefined;
  const gender = current ? (current.id in genders ? genders[current.id] : current.gender) : null;
  const shownCircles = current
    ? [
        ...current.circles,
        ...(added[current.id] ?? [])
          .filter((n) => !current.circles.some((c) => c.name.toLowerCase() === n.toLowerCase()))
          .map((n) => ({
            id: -1,
            name: n,
            color: circles.find((c) => c.name.toLowerCase() === n.toLowerCase())?.color ?? "#94a3b8",
          })),
      ]
    : [];

  const say = (msg: string) => {
    setFlash(msg);
    window.setTimeout(() => setFlash((f) => (f === msg ? null : f)), 1200);
  };

  const setTier = React.useCallback(
    (tier: Tier) => {
      if (!current) return;
      const id = current.id;
      run(() => setTierAction(id, tier, "triage"));
      setUndo((u) => [...u, { kind: "tier", id }]);
      setQueue((q) => q.slice(1));
      setDone((d) => d + 1);
      say(`${current.displayName} → T${tier} · ${TIER_LABELS[tier]}`);
    },
    [current, run],
  );

  const skip = React.useCallback(() => {
    if (!current) return;
    setUndo((u) => [...u, { kind: "skip", id: current.id }]);
    setQueue((q) => [...q.slice(1), q[0]]);
  }, [current]);

  const cycleGender = React.useCallback(() => {
    if (!current) return;
    const id = current.id;
    const next = GENDER_CYCLE[(GENDER_CYCLE.indexOf(gender) + 1) % GENDER_CYCLE.length];
    setGenders((g) => ({ ...g, [id]: next }));
    setUndo((u) => [...u, { kind: "gender", id, prev: gender }]);
    run(() => updatePersonAction(id, { gender: next }));
  }, [current, gender, run]);

  const addCircle = (name: string) => {
    if (!current) return;
    const id = current.id;
    if (shownCircles.some((c) => c.name.toLowerCase() === name.toLowerCase())) return;
    setAdded((a) => ({ ...a, [id]: [...(a[id] ?? []), name] }));
    setUndo((u) => [...u, { kind: "circle", id, name }]);
    run(() => addCircleAction(id, name));
  };

  const undoLast = React.useCallback(() => {
    const last = undo[undo.length - 1];
    if (!last) return;
    setUndo((u) => u.slice(0, -1));
    switch (last.kind) {
      case "tier":
        setQueue((q) => [last.id, ...q]);
        setDone((d) => d - 1);
        run(() => undoTierAction(last.id));
        break;
      case "skip":
        setQueue((q) => [q[q.length - 1], ...q.slice(0, -1)]);
        break;
      case "gender":
        setGenders((g) => ({ ...g, [last.id]: last.prev }));
        run(() => updatePersonAction(last.id, { gender: last.prev }));
        break;
      case "circle":
        setAdded((a) => ({ ...a, [last.id]: (a[last.id] ?? []).filter((n) => n !== last.name) }));
        run(() => removeCircleAction(last.id, last.name));
        break;
    }
    say("Undone");
  }, [undo, run]);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey || document.querySelector("[role=dialog]")) return;
      const k = e.key.toLowerCase();
      if (["1", "2", "3", "4"].includes(k)) setTier(Number(k) as Tier);
      else if (k === "g") cycleGender();
      else if (k === "c" && current) setAddingCircle(true);
      else if (k === "s") skip();
      else if (k === "z") undoLast();
      else if (k === "e" && current) openPerson(current.id);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setTier, cycleGender, skip, undoLast, current, openPerson]);

  const pct = total ? Math.round((done / total) * 100) : 100;

  return (
    <div className="mx-auto flex h-full max-w-xl flex-col gap-6 px-4 py-8">
      <div>
        <div className="mb-1 flex justify-between text-xs text-muted">
          <span>
            {done} / {total} triaged
          </span>
          <span>{queue.length} left</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
          <div className="h-full bg-accent transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {current ? (
        <div className="rounded-2xl border border-border bg-surface p-8">
          <div className="text-3xl font-semibold">{current.displayName}</div>
          {current.description && <p className="mt-2 whitespace-pre-wrap text-sm text-muted">{current.description}</p>}

          <div className="mt-6 flex flex-wrap items-center gap-2">
            {shownCircles.map((c) => (
              <CircleBadge key={c.name} name={c.name} color={c.color} />
            ))}
            {addingCircle ? (
              <AddCircleInput
                autoFocus
                options={circles.map((c) => c.name)}
                onAdd={addCircle}
                onDone={() => setAddingCircle(false)}
              />
            ) : (
              shownCircles.length === 0 && <span className="text-sm text-muted">No circles</span>
            )}
          </div>

          <div className="mt-4 text-sm text-muted">
            Gender: <span className="text-foreground">{gender ?? "–"}</span>
          </div>

          <div className="mt-8 grid grid-cols-4 gap-2">
            {([1, 2, 3, 4] as const).map((t) => (
              <Button key={t} variant="secondary" className="h-14 flex-col gap-0" onClick={() => setTier(t)}>
                <span className="text-base">{t}</span>
                <span className="text-xs text-muted">{TIER_LABELS[t]}</span>
              </Button>
            ))}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-surface p-8 text-center">
          <div className="text-xl font-semibold">All triaged 🎉</div>
          <p className="mt-2 text-sm text-muted">Everyone has a tier. New people you add will show up here.</p>
          {undo.length > 0 && (
            <Button variant="ghost" className="mt-4" onClick={undoLast}>
              Undo last (<kbd>Z</kbd>)
            </Button>
          )}
        </div>
      )}

      <div className="h-5 text-center text-sm text-accent">{flash}</div>

      <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-muted">
        <span>
          <kbd>1</kbd>–<kbd>4</kbd> tier
        </span>
        <span>
          <kbd>G</kbd> gender
        </span>
        <span>
          <kbd>C</kbd> add circle
        </span>
        <span>
          <kbd>S</kbd> skip
        </span>
        <span>
          <kbd>Z</kbd> undo
        </span>
        <span>
          <kbd>E</kbd> edit details
        </span>
      </div>
      <p className={cn("text-center text-xs text-muted", !current && "hidden")}>
        1 Close · 2 Friend · 3 Known for years · 4 Interesting / potential
      </p>
    </div>
  );
}
