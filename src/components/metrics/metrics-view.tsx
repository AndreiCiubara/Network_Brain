"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  axisProps,
  barProps,
  C,
  ChartCard,
  gridProps,
  monthLabel,
  ROUND_RIGHT,
  ROUND_TOP,
  type Series,
  TooltipBox,
  weekLabel,
} from "@/components/charts/chart-kit";
import type { TierCounts } from "@/core/metrics";
import { cn } from "@/lib/utils";

export interface MetricsProps {
  tiers: TierCounts[];
  promotions: { quarter: string; promotions: number; demotions: number }[];
  newPeople: { month: string; people: number }[];
  perWeek: { week: string; inPerson: number; groups: number; messages: number }[];
  diversity: { month: string; effectiveCircles: number; circlesTouched: number }[];
  share: { circle: string; count: number; share: number }[];
  stats: {
    tier1: number;
    tier1Before: number;
    people: number;
    interactions30: number;
    interactionsPrev30: number;
    effectiveCircles: number;
  };
}

const TIER_SERIES: Series[] = [
  { key: "t1", label: "T1 · Close", color: C.t1 },
  { key: "t2", label: "T2 · Friend", color: C.t2 },
  { key: "t3", label: "T3 · Known", color: C.t3 },
  { key: "t4", label: "T4 · Potential", color: C.t4 },
  { key: "untriaged", label: "Untriaged", color: C.neutral },
];
const KIND_SERIES: Series[] = [
  { key: "inPerson", label: "1:1s & calls", color: C.s1 },
  { key: "groups", label: "Groups & events", color: C.s2 },
  { key: "messages", label: "Messages & other", color: C.s3 },
];
const PROMO_SERIES: Series[] = [
  { key: "promotions", label: "Promotions", color: C.pos },
  { key: "demotions", label: "Demotions", color: C.neg },
];

export function MetricsView(p: MetricsProps) {
  const lastTier = p.tiers.at(-1)!;
  const topTierKey = [...TIER_SERIES]
    .reverse()
    .find((s) => p.tiers.some((r) => r[s.key as keyof TierCounts] as number))?.key;
  const topKindKey = [...KIND_SERIES].reverse().find((s) => p.perWeek.some((r) => r[s.key as "groups"]))?.key;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat
            label="Tier 1 people"
            value={p.stats.tier1}
            delta={p.stats.tier1 - p.stats.tier1Before}
            deltaLabel="vs 3 months ago"
          />
          <Stat label="People in the network" value={p.stats.people} />
          <Stat
            label="Interactions, last 30 days"
            value={p.stats.interactions30}
            delta={p.stats.interactions30 - p.stats.interactionsPrev30}
            deltaLabel="vs previous 30"
          />
          <Stat label="Circles this month" value={p.stats.effectiveCircles} hint="effective number" />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <ChartCard
            title="People per tier"
            subtitle={`End of each month · now ${lastTier.t1} close, ${lastTier.t2} friends`}
            series={TIER_SERIES}
            table={{
              columns: ["Month", ...TIER_SERIES.map((s) => s.label)],
              rows: p.tiers.map((r) => [monthLabel(r.month, true), r.t1, r.t2, r.t3, r.t4, r.untriaged]),
            }}
          >
            <ResponsiveContainer>
              <BarChart data={p.tiers} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="month" tickFormatter={(m) => monthLabel(m)} {...axisProps} />
                <YAxis allowDecimals={false} {...axisProps} />
                <Tooltip
                  cursor={{ fill: "rgba(255,255,255,0.04)" }}
                  content={(t) => (
                    <TooltipBox {...t} series={TIER_SERIES} labelFormat={(l) => monthLabel(String(l), true)} />
                  )}
                />
                {TIER_SERIES.map((s) => (
                  <Bar
                    key={s.key}
                    dataKey={s.key}
                    stackId="tiers"
                    fill={s.color}
                    {...barProps}
                    radius={s.key === topTierKey ? ROUND_TOP : 0}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard
            title="Promotions vs demotions"
            subtitle="Moves between tiers per quarter (triage not counted)"
            series={PROMO_SERIES}
            table={{
              columns: ["Quarter", "Promotions", "Demotions"],
              rows: p.promotions.map((r) => [r.quarter, r.promotions, -r.demotions]),
            }}
          >
            <ResponsiveContainer>
              <BarChart data={p.promotions} stackOffset="sign" margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="quarter" tickFormatter={(q) => q.replace("-", " ")} {...axisProps} />
                <YAxis allowDecimals={false} tickFormatter={(v) => String(Math.abs(v))} {...axisProps} />
                <ReferenceLine y={0} stroke={C.axis} />
                <Tooltip
                  cursor={{ fill: "rgba(255,255,255,0.04)" }}
                  content={(t) => <TooltipBox {...t} series={PROMO_SERIES} />}
                />
                <Bar dataKey="promotions" stackId="d" fill={C.pos} {...barProps} radius={ROUND_TOP} />
                <Bar dataKey="demotions" stackId="d" fill={C.neg} {...barProps} radius={[0, 0, 4, 4]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard
            title="Interactions per week"
            subtitle="Last 16 weeks"
            series={KIND_SERIES}
            table={{
              columns: ["Week", ...KIND_SERIES.map((s) => s.label)],
              rows: p.perWeek.map((r) => [r.week, r.inPerson, r.groups, r.messages]),
            }}
          >
            <ResponsiveContainer>
              <BarChart data={p.perWeek} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="week" tickFormatter={weekLabel} {...axisProps} interval="preserveStartEnd" />
                <YAxis allowDecimals={false} {...axisProps} />
                <Tooltip
                  cursor={{ fill: "rgba(255,255,255,0.04)" }}
                  content={(t) => <TooltipBox {...t} series={KIND_SERIES} />}
                />
                {KIND_SERIES.map((s) => (
                  <Bar
                    key={s.key}
                    dataKey={s.key}
                    stackId="k"
                    fill={s.color}
                    {...barProps}
                    radius={s.key === topKindKey ? ROUND_TOP : 0}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard
            title="New people per month"
            subtitle="By the date they were added"
            table={{
              columns: ["Month", "New people"],
              rows: p.newPeople.map((r) => [monthLabel(r.month, true), r.people]),
            }}
          >
            <ResponsiveContainer>
              <BarChart data={p.newPeople} margin={{ top: 16, right: 4, left: -16, bottom: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="month" tickFormatter={(m) => monthLabel(m)} {...axisProps} />
                <YAxis allowDecimals={false} {...axisProps} />
                <Tooltip
                  cursor={{ fill: "rgba(255,255,255,0.04)" }}
                  content={(t) => (
                    <TooltipBox
                      {...t}
                      series={[{ key: "people", label: "New people", color: C.s1 }]}
                      labelFormat={(l) => monthLabel(String(l), true)}
                    />
                  )}
                />
                <Bar dataKey="people" fill={C.s1} {...barProps} radius={ROUND_TOP} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard
            title="Circle diversity"
            subtitle="Effective number of circles you spent time with each month (1 = all in one circle)"
            table={{
              columns: ["Month", "Effective circles", "Circles touched"],
              rows: p.diversity.map((r) => [monthLabel(r.month, true), r.effectiveCircles, r.circlesTouched]),
            }}
          >
            <ResponsiveContainer>
              <LineChart data={p.diversity} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="month" tickFormatter={(m) => monthLabel(m)} {...axisProps} />
                <YAxis allowDecimals={false} {...axisProps} />
                <Tooltip
                  cursor={{ stroke: C.axis }}
                  content={(t) => (
                    <TooltipBox
                      {...t}
                      series={[{ key: "effectiveCircles", label: "Effective circles", color: C.s1 }]}
                      format={(v) => v.toFixed(1)}
                      labelFormat={(l) => monthLabel(String(l), true)}
                    />
                  )}
                />
                <Line
                  dataKey="effectiveCircles"
                  stroke={C.s1}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  dot={false}
                  activeDot={{ r: 5, fill: C.s1, stroke: C.surface, strokeWidth: 2 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard
            title="Where your time went"
            subtitle="Share of interactions by circle, last 90 days"
            table={{
              columns: ["Circle", "Interactions", "Share"],
              rows: p.share.map((r) => [r.circle, r.count, `${Math.round(r.share * 100)}%`]),
            }}
          >
            {p.share.length === 0 ? (
              <Empty>No interactions in the last 90 days.</Empty>
            ) : (
              <ResponsiveContainer>
                <BarChart
                  data={p.share.slice(0, 8)}
                  layout="vertical"
                  margin={{ top: 0, right: 36, left: 8, bottom: 0 }}
                >
                  <CartesianGrid {...gridProps} vertical horizontal={false} />
                  <XAxis type="number" tickFormatter={(v) => `${Math.round(v * 100)}%`} {...axisProps} />
                  <YAxis type="category" dataKey="circle" width={90} {...axisProps} />
                  <Tooltip
                    cursor={{ fill: "rgba(255,255,255,0.04)" }}
                    content={(t) => (
                      <TooltipBox
                        {...t}
                        series={[{ key: "share", label: "Share", color: C.s1 }]}
                        format={(v) => `${Math.round(v * 100)}%`}
                      />
                    )}
                  />
                  <Bar
                    dataKey="share"
                    fill={C.s1}
                    {...barProps}
                    radius={ROUND_RIGHT}
                    label={{
                      position: "right",
                      fill: "var(--viz-ink-2)",
                      fontSize: 11,
                      formatter: (v: unknown) => `${Math.round(Number(v) * 100)}%`,
                    }}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </ChartCard>
        </div>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  delta,
  deltaLabel,
  hint,
}: {
  label: string;
  value: number;
  delta?: number;
  deltaLabel?: string;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
      {delta != null && (
        <div className={cn("text-xs", delta > 0 ? "text-emerald-400" : delta < 0 ? "text-red-400" : "text-muted")}>
          {delta > 0 ? "▲" : delta < 0 ? "▼" : "–"} {Math.abs(delta)} {deltaLabel}
        </div>
      )}
      {hint && <div className="text-xs text-muted">{hint}</div>}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full items-center justify-center text-sm text-muted">{children}</div>;
}
