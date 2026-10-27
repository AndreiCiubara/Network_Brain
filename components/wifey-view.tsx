"use client";

import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  createOpportunityAction,
  createReflectionAction,
  deleteConversationAction,
  deleteOpportunityAction,
  deleteReflectionAction,
  logConversationAction,
  setExposureTargetsAction,
  updateOpportunityAction,
} from "@/app/actions";
import { OPPORTUNITY_STATUSES, type OpportunityStatus } from "@/lib/constants";
import type { Opportunity, Reflection } from "@/lib/db/schema";
import type { CircleMix, Connector, ExposureTargets, ExposureWeek } from "@/lib/social";
import { cn, todayIso } from "@/lib/utils";
import { useApp } from "./app-provider";
import { axisProps, barProps, C, ChartCard, gridProps, ROUND_RIGHT, ROUND_TOP, TooltipBox, weekLabel, type Series } from "./charts/chart-kit";
import { Card } from "./person-row";
import { PingButton } from "./ping-button";
import { Button } from "./ui/button";
import { Input, Textarea } from "./ui/input";

export interface WifeyProps {
  weeks: ExposureWeek[];
  month: { events: number; newPeople: number; conversations: number };
  targets: ExposureTargets;
  conversations: { id: number; date: string; note: string | null }[];
  mix: CircleMix[];
  overall: { m: number; f: number; other: number; unknown: number };
  connectors: Connector[];
  opportunities: Opportunity[];
  reflections: Reflection[];
}

const GENDER_SERIES: Series[] = [
  { key: "m", label: "Men", color: C.s1 },
  { key: "f", label: "Women", color: C.s2 },
  { key: "other", label: "Other", color: C.s3 },
  { key: "unknown", label: "Not set", color: C.neutral },
];

export function WifeyView(p: WifeyProps) {
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
        <div>
          <h1 className="text-lg font-semibold">Find wifey</h1>
          <p className="text-sm text-muted">
            About your inputs: where you spend time, how often you put yourself out there, what you try, and what works. People you
            meet go into the main network like anyone else. Nothing here rates or ranks anyone.
          </p>
        </div>
        <Exposure {...p} />
        <div className="grid gap-4 lg:grid-cols-2">
          <GenderMix mix={p.mix} overall={p.overall} />
          <Connectors connectors={p.connectors} />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Opportunities items={p.opportunities} />
          <Reflections items={p.reflections} />
        </div>
      </div>
    </div>
  );
}

// ---------- exposure tracker ----------

const METRICS = [
  { key: "events", label: "Events attended", hint: "interactions logged as Event" },
  { key: "newPeople", label: "New people met", hint: "first interaction with someone" },
  { key: "conversations", label: "Conversations started", hint: "log them with +1" },
] as const;

function Exposure({ weeks, month, targets, conversations }: WifeyProps) {
  const thisWeek = weeks.at(-1)!;
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(targets);
  const [note, setNote] = React.useState("");
  React.useEffect(() => setDraft(targets), [targets]);

  return (
    <section className="viz-root space-y-4 rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-medium">Exposure this week</h2>
        <span className="text-xs text-muted">targets per week</span>
        <button onClick={() => setEditing((e) => !e)} className="ml-auto text-xs text-accent hover:underline">
          {editing ? "Cancel" : "Edit targets"}
        </button>
      </div>

      {editing && (
        <form
          className="flex flex-wrap items-end gap-3 text-sm"
          onSubmit={async (e) => {
            e.preventDefault();
            await setExposureTargetsAction(draft);
            setEditing(false);
          }}
        >
          {METRICS.map((m) => (
            <label key={m.key} className="space-y-1">
              <span className="block text-xs text-muted">{m.label}</span>
              <Input
                type="number"
                min={0}
                max={100}
                value={draft[m.key]}
                onChange={(e) => setDraft((d) => ({ ...d, [m.key]: Math.max(0, Number(e.target.value) || 0) }))}
                className="w-24"
              />
            </label>
          ))}
          <Button type="submit">Save targets</Button>
        </form>
      )}

      <div className="grid gap-3 md:grid-cols-3">
        {METRICS.map((m) => {
          const value = thisWeek[m.key];
          const target = targets[m.key];
          const pct = target ? Math.min(1, value / target) : 1;
          return (
            <div key={m.key} className="rounded-lg border border-border p-3">
              <div className="text-xs text-muted">{m.label}</div>
              <div className="mt-1 flex items-baseline gap-1">
                <span className="text-2xl font-semibold">{value}</span>
                <span className="text-sm text-muted">/ {target}</span>
                {value >= target && target > 0 && <span className="ml-1 text-xs text-emerald-400">✓ hit</span>}
              </div>
              {/* meter: track is a lighter step of the same hue */}
              <div className="mt-2 h-1.5 overflow-hidden rounded-full" style={{ background: "rgba(57,135,229,0.18)" }}>
                <div className="h-full rounded-full" style={{ width: `${pct * 100}%`, background: C.s1 }} />
              </div>
              <div className="mt-1 text-[11px] text-muted">
                {month[m.key]} this month · {m.hint}
              </div>
            </div>
          );
        })}
      </div>

      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          await logConversationAction(todayIso(), note || null);
          setNote("");
        }}
      >
        <Button type="submit" size="sm">
          <Plus className="h-4 w-4" /> Conversation started
        </Button>
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Where? (optional, e.g. BAINSA meetup)" className="max-w-xs py-1" />
        {conversations[0] && (
          <span className="text-xs text-muted">
            Last: {conversations[0].date}
            {conversations[0].note && ` · ${conversations[0].note}`} ·{" "}
            <button type="button" onClick={() => deleteConversationAction(conversations[0].id)} className="hover:text-red-400" title="Undo">
              undo
            </button>
          </span>
        )}
      </form>

      <div className="grid gap-3 md:grid-cols-3">
        {METRICS.map((m) => (
          <WeeklyChart key={m.key} metric={m.key} label={m.label} weeks={weeks} target={targets[m.key]} />
        ))}
      </div>
    </section>
  );
}

function WeeklyChart({ metric, label, weeks, target }: { metric: keyof ExposureTargets; label: string; weeks: ExposureWeek[]; target: number }) {
  const series: Series[] = [{ key: metric, label, color: C.s1 }];
  return (
    <ChartCard
      title={label}
      subtitle={`Last ${weeks.length} weeks · line = target`}
      table={{ columns: ["Week", label], rows: weeks.map((w) => [w.week, w[metric]]) }}
      className="border-border/60 bg-transparent p-3"
    >
      <ResponsiveContainer>
        <BarChart data={weeks} margin={{ top: 8, right: 4, left: -24, bottom: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="week" tickFormatter={weekLabel} {...axisProps} interval="preserveStartEnd" />
          <YAxis allowDecimals={false} domain={[0, (max: number) => Math.max(max, target)]} {...axisProps} />
          <Tooltip cursor={{ fill: "rgba(255,255,255,0.04)" }} content={(t) => <TooltipBox {...t} series={series} />} />
          {target > 0 && (
            <ReferenceLine
              y={target}
              stroke="var(--viz-ink-2)"
              strokeWidth={1}
              label={{ value: "target", position: "insideTopRight", fill: "var(--viz-muted)", fontSize: 10 }}
            />
          )}
          <Bar dataKey={metric} fill={C.s1} {...barProps} radius={ROUND_TOP} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

// ---------- gender mix per circle ----------

function GenderMix({ mix, overall }: { mix: CircleMix[]; overall: WifeyProps["overall"] }) {
  const highlights = mix.filter((m) => m.highlight);
  const rows = mix.slice(0, 10);
  const total = overall.m + overall.f + overall.other + overall.unknown;
  return (
    <div className="space-y-3">
      <ChartCard
        title="Gender mix per circle"
        subtitle={`Counts only · whole network: ${overall.m} men, ${overall.f} women${overall.other ? `, ${overall.other} other` : ""}${overall.unknown ? `, ${overall.unknown} not set` : ""}`}
        series={GENDER_SERIES}
        table={{
          columns: ["Circle", "Men", "Women", "Other", "Not set", "Your time / member (90d)"],
          rows: mix.map((r) => [r.name, r.m, r.f, r.other, r.unknown, r.recentPerMember.toFixed(1)]),
        }}
      >
        {rows.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-muted">Add people to circles to see this.</div>
        ) : (
          <ResponsiveContainer>
            <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 8, left: 8, bottom: 0 }}>
              <CartesianGrid {...gridProps} vertical horizontal={false} />
              <XAxis type="number" allowDecimals={false} {...axisProps} />
              <YAxis type="category" dataKey="name" width={90} {...axisProps} />
              <Tooltip cursor={{ fill: "rgba(255,255,255,0.04)" }} content={(t) => <TooltipBox {...t} series={GENDER_SERIES} />} />
              {GENDER_SERIES.map((s, i) => (
                <Bar key={s.key} dataKey={s.key} stackId="g" fill={s.color} {...barProps} radius={i === GENDER_SERIES.length - 1 ? ROUND_RIGHT : 0} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        )}
      </ChartCard>
      <Card title="Circles to invest more time in" count={highlights.length}>
        {highlights.length === 0 ? (
          <p className="px-2 text-sm text-muted">
            {overall.unknown > total / 2
              ? `Gender isn't set for ${overall.unknown} of ${total} people yet. Set it in Triage with G to get suggestions here.`
              : "Nothing stands out: you already spend time in your mixed circles."}
          </p>
        ) : (
          <ul className="space-y-1.5 px-2 text-sm">
            {highlights.map((h) => (
              <li key={h.circleId}>
                <span className="font-medium">{h.name}</span> <span className="text-muted">· {h.highlight}</span>
              </li>
            ))}
            <li className="pt-1 text-xs text-muted">
              Ideas: plan something with them in <Link href="/events" className="text-accent hover:underline">Events</Link>.
            </li>
          </ul>
        )}
      </Card>
    </div>
  );
}

// ---------- connectors ----------

function Connectors({ connectors }: { connectors: Connector[] }) {
  const { peopleById, openPerson } = useApp();
  return (
    <Card title="Connectors: invite them out more" count={connectors.length}>
      <p className="mb-2 px-2 text-xs text-muted">
        Friends with big, varied networks across circles. Time with them means meeting their friends.
      </p>
      {connectors.length === 0 && (
        <p className="px-2 text-sm text-muted">Add “Knows…” links and circles so connectors can show up here.</p>
      )}
      {connectors.map((c) => {
        const p = peopleById.get(c.id);
        if (!p) return null;
        return (
          <div key={c.id} onClick={() => openPerson(p.id)} className="group flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-surface-2">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm">{p.displayName}</div>
              <div className="truncate text-xs text-muted">{c.reasons.join(" · ")}</div>
            </div>
            <PingButton person={p} />
          </div>
        );
      })}
    </Card>
  );
}

// ---------- opportunities ----------

const STATUS_LABEL: Record<OpportunityStatus, string> = { idea: "Idea", tried: "Tried", keep: "Keep doing", drop: "Drop" };

function Opportunities({ items }: { items: Opportunity[] }) {
  const [title, setTitle] = React.useState("");
  return (
    <Card title="Opportunities to try" count={items.length}>
      <p className="mb-2 px-2 text-xs text-muted">Mixed-group activities and associations: classes, clubs, volunteering, trips.</p>
      <form
        className="mb-2 flex gap-2 px-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!title.trim()) return;
          await createOpportunityAction(title);
          setTitle("");
        }}
      >
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Salsa class at Bocconi Sport" className="py-1" />
        <Button type="submit" size="sm" className="h-[30px]" disabled={!title.trim()}>
          Add
        </Button>
      </form>
      {items.length === 0 && <p className="px-2 text-sm text-muted">Nothing yet.</p>}
      {items.map((o) => (
        <div key={o.id} className={cn("group rounded-md px-2 py-1.5 hover:bg-surface-2", o.status === "drop" && "opacity-50")}>
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-sm">{o.title}</span>
            <div className="flex shrink-0 gap-0.5">
              {OPPORTUNITY_STATUSES.map((s) => (
                <button
                  key={s}
                  onClick={() => updateOpportunityAction(o.id, { status: s })}
                  className={cn("rounded px-1.5 py-0.5 text-xs", o.status === s ? "bg-accent/20 text-accent" : "text-muted hover:text-foreground")}
                >
                  {STATUS_LABEL[s]}
                </button>
              ))}
            </div>
            <button
              onClick={() => confirm(`Delete “${o.title}”?`) && deleteOpportunityAction(o.id)}
              className="text-muted opacity-0 hover:text-red-400 group-hover:opacity-100"
              aria-label="Delete"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
          <input
            defaultValue={o.note ?? ""}
            placeholder="Notes: when, where, cost…"
            onBlur={(e) => e.target.value !== (o.note ?? "") && updateOpportunityAction(o.id, { note: e.target.value || null })}
            className="mt-0.5 w-full bg-transparent text-xs text-muted outline-none placeholder:text-muted/50 focus:text-foreground"
          />
        </div>
      ))}
    </Card>
  );
}

// ---------- reflections ----------

const RATINGS = [
  { v: 1, label: "Meh" },
  { v: 2, label: "Fine" },
  { v: 3, label: "Great" },
];

function Reflections({ items }: { items: Reflection[] }) {
  const [date, setDate] = React.useState(todayIso());
  const [setting, setSetting] = React.useState("");
  const [rating, setRating] = React.useState(3);
  const [note, setNote] = React.useState("");
  return (
    <Card title="Reflection log" count={items.length}>
      <p className="mb-2 px-2 text-xs text-muted">Which settings went well, and why? Patterns show up after a few entries.</p>
      <form
        className="mb-3 space-y-2 px-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!setting.trim()) return;
          await createReflectionAction({ date, setting, rating, note: note || null });
          setSetting("");
          setNote("");
        }}
      >
        <div className="flex gap-2">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-40 py-1" />
          <Input value={setting} onChange={(e) => setSetting(e.target.value)} placeholder="Setting, e.g. board-game night at Crema" className="py-1" />
        </div>
        <div className="flex items-center gap-1">
          {RATINGS.map((r) => (
            <button
              type="button"
              key={r.v}
              onClick={() => setRating(r.v)}
              className={cn("rounded-md border border-border px-2 py-0.5 text-xs", rating === r.v ? "border-accent bg-accent/15" : "text-muted")}
            >
              {r.label}
            </button>
          ))}
        </div>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why did it work (or not)?" rows={2} />
        <Button type="submit" size="sm" disabled={!setting.trim()}>
          Save reflection
        </Button>
      </form>
      {items.map((r) => (
        <div key={r.id} className="group border-t border-border/50 px-2 py-2 text-sm">
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted">{r.date}</span>
            <span className="font-medium">{r.setting}</span>
            <span
              className={cn(
                "rounded px-1.5 text-[11px]",
                r.rating === 3 ? "bg-emerald-400/15 text-emerald-300" : r.rating === 1 ? "bg-surface-2 text-muted" : "bg-accent/15 text-accent",
              )}
            >
              {RATINGS.find((x) => x.v === r.rating)?.label}
            </span>
            <button
              onClick={() => deleteReflectionAction(r.id)}
              className="ml-auto text-muted opacity-0 hover:text-red-400 group-hover:opacity-100"
              aria-label="Delete"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
          {r.note && <p className="mt-0.5 whitespace-pre-wrap text-muted">{r.note}</p>}
        </div>
      ))}
    </Card>
  );
}
