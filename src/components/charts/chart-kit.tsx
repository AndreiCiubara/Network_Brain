"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export const C = {
  surface: "var(--viz-surface)",
  grid: "var(--viz-grid)",
  axis: "var(--viz-axis)",
  muted: "var(--viz-muted)",
  neutral: "var(--viz-neutral)",
  s1: "var(--viz-s1)",
  s2: "var(--viz-s2)",
  s3: "var(--viz-s3)",
  t1: "var(--viz-t1)",
  t2: "var(--viz-t2)",
  t3: "var(--viz-t3)",
  t4: "var(--viz-t4)",
  pos: "var(--viz-pos)",
  neg: "var(--viz-neg)",
};

/** Shared axis/grid props: hairline, solid, recessive; muted tick text. */
export const axisProps = {
  tick: { fill: C.muted, fontSize: 11 },
  tickLine: false,
  axisLine: { stroke: C.axis },
} as const;
export const gridProps = { stroke: C.grid, vertical: false, strokeDasharray: undefined } as const;
/** Bars: capped thickness, 2px surface gap between touching fills. */
export const barProps = { maxBarSize: 24, stroke: C.surface, strokeWidth: 1 } as const;
export const ROUND_TOP: [number, number, number, number] = [4, 4, 0, 0];
export const ROUND_RIGHT: [number, number, number, number] = [0, 4, 4, 0];

export interface Series {
  key: string;
  label: string;
  color: string;
}

export function Legend({ series }: { series: Series[] }) {
  if (series.length < 2) return null;
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--viz-ink-2)]">
      {series.map((s) => (
        <span key={s.key} className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />
          {s.label}
        </span>
      ))}
    </div>
  );
}

/** Tooltip body: label in primary ink, a swatch beside each value (text never wears the series color). */
export function TooltipBox({
  active,
  payload,
  label,
  series,
  format = (v) => String(v),
  labelFormat = (l) => String(l),
}: {
  active?: boolean;
  payload?: readonly { dataKey?: unknown; value?: unknown }[];
  label?: unknown;
  series: Series[];
  format?: (v: number) => string;
  labelFormat?: (l: unknown) => string;
}) {
  if (!active || !payload?.length) return null;
  const byKey = new Map(payload.map((p) => [String(p.dataKey), p.value as number]));
  return (
    <div className="rounded-md border border-border bg-surface-2 px-3 py-2 text-xs shadow-xl">
      <div className="mb-1 font-medium text-foreground">{labelFormat(label)}</div>
      {series
        .filter((s) => byKey.has(s.key))
        .map((s) => (
          <div key={s.key} className="flex items-center gap-2 text-[var(--viz-ink-2)]">
            <span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />
            <span>{s.label}</span>
            <span className="ml-auto pl-4 tabular-nums text-foreground">{format(Math.abs(byKey.get(s.key)!))}</span>
          </div>
        ))}
    </div>
  );
}

/** A chart with a title, optional legend, and a Chart/Table toggle so nothing depends on color alone. */
export function ChartCard({
  title,
  subtitle,
  series = [],
  table,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  series?: Series[];
  table: { columns: string[]; rows: (string | number)[][] };
  children: React.ReactNode;
  className?: string;
}) {
  const [view, setView] = React.useState<"chart" | "table">("chart");
  return (
    <section className={cn("viz-root rounded-xl border border-border bg-surface p-4", className)}>
      <div className="mb-3 flex items-start gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-medium">{title}</h2>
          {subtitle && <p className="text-xs text-muted">{subtitle}</p>}
        </div>
        <div className="ml-auto flex shrink-0 rounded-md border border-border text-xs">
          {(["chart", "table"] as const).map((v) => (
            <button
              type="button"
              key={v}
              onClick={() => setView(v)}
              className={cn(
                "px-2 py-0.5 capitalize",
                view === v ? "bg-surface-2 text-foreground" : "text-muted hover:text-foreground",
              )}
            >
              {v}
            </button>
          ))}
        </div>
      </div>
      {view === "chart" ? (
        <>
          <div className="h-56 w-full">{children}</div>
          <div className="mt-2">
            <Legend series={series} />
          </div>
        </>
      ) : (
        <div className="max-h-64 overflow-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-surface text-muted">
              <tr>
                {table.columns.map((c, i) => (
                  <th key={c} className={cn("py-1 font-medium", i ? "text-right" : "text-left")}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((r, ri) => (
                <tr key={ri} className="border-t border-border/50">
                  {r.map((v, i) => (
                    <td key={i} className={cn("py-1", i ? "text-right tabular-nums" : "")}>
                      {v}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-10" → "Oct" on axes ("Jan ’27" at a year change); "Oct 2026" in tooltips and tables. */
export function monthLabel(m: string, withYear = false): string {
  const [y, mo] = m.split("-").map(Number);
  if (withYear) return `${MONTHS[mo - 1]} ${y}`;
  return mo === 1 ? `${MONTHS[0]} ’${String(y).slice(2)}` : MONTHS[mo - 1];
}
/** "2026-W44" → "W44". */
export const weekLabel = (w: string) => w.slice(5);
