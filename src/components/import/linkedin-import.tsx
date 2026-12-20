"use client";

import * as React from "react";
import { type ImportRow, MatchReview } from "@/components/import/match-review";
import { Card } from "@/components/people/person-row";
import { parseLinkedInConnections } from "@/core/parsers/linkedin";

export function LinkedInImport() {
  const [rows, setRows] = React.useState<ImportRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const onFile = async (file: File | undefined) => {
    setError(null);
    if (!file) return;
    try {
      const connections = parseLinkedInConnections(await file.text());
      setRows(
        connections.map((c, i) => ({
          key: c.url ?? `${c.fullName}-${i}`,
          name: c.fullName,
          detail: [c.position, c.company].filter(Boolean).join(" @ ") || null,
          handles: [
            ...(c.url ? [{ kind: "linkedin" as const, value: c.url }] : []),
            ...(c.email ? [{ kind: "email" as const, value: c.email }] : []),
          ],
          company: c.company,
          position: c.position,
        })),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setRows(null);
    }
  };

  return (
    <Card title="Import LinkedIn connections">
      <div className="space-y-3 px-2">
        <p className="text-xs text-muted">
          LinkedIn → Settings → Data privacy →{" "}
          <span className="text-foreground">Get a copy of your data → Connections</span>. Unzip and choose{" "}
          <code>Connections.csv</code>. It's read in your browser. Matches fill in the LinkedIn profile, email, company
          and position; nobody is added unless you pick “Create new person”.
        </p>
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => onFile(e.target.files?.[0])}
          className="block text-sm text-muted file:mr-3 file:rounded-md file:border-0 file:bg-surface-2 file:px-3 file:py-1.5 file:text-foreground"
        />
        {error && <p className="text-sm text-red-400">{error}</p>}
        {rows && <MatchReview rows={rows} source="LinkedIn" />}
      </div>
    </Card>
  );
}
