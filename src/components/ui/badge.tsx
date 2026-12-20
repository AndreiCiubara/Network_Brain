import * as React from "react";
import { cn } from "@/lib/utils";

export function CircleBadge({
  name,
  color,
  onRemove,
  className,
}: {
  name: string;
  color: string;
  onRemove?: () => void;
  className?: string;
}) {
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs", className)}
      style={{ borderColor: `${color}66`, background: `${color}1a`, color }}
    >
      {name}
      {onRemove && (
        <button type="button" onClick={onRemove} className="opacity-60 hover:opacity-100" aria-label={`Remove ${name}`}>
          ×
        </button>
      )}
    </span>
  );
}

const STATUS_STYLES = {
  healthy: "text-emerald-400 bg-emerald-400/10",
  overdue: "text-amber-400 bg-amber-400/10",
  at_risk: "text-red-400 bg-red-400/10",
} as const;

export function StatusBadge({ status }: { status: keyof typeof STATUS_STYLES }) {
  return (
    <span className={cn("rounded px-1.5 py-0.5 text-xs", STATUS_STYLES[status])}>{status.replace("_", " ")}</span>
  );
}
