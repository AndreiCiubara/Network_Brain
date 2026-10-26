// LinkedIn data export: Connections.csv parsing. Client-safe.
import Papa from "papaparse";

export interface LinkedInConnection {
  firstName: string;
  lastName: string;
  fullName: string;
  url: string | null;
  email: string | null;
  company: string | null;
  position: string | null;
  connectedOn: string | null;
}

const blank = (v: string | undefined) => (v && v.trim() ? v.trim() : null);

/**
 * Parses LinkedIn's Connections.csv. The export starts with a "Notes:" preamble before
 * the real header row, so we look for the line that starts with "First Name".
 */
export function parseLinkedInConnections(text: string): LinkedInConnection[] {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  const header = lines.findIndex((l) => /^"?first name"?\s*,/i.test(l.trim()));
  if (header < 0) throw new Error("This doesn't look like LinkedIn's Connections.csv (no “First Name” header).");
  const parsed = Papa.parse<Record<string, string>>(lines.slice(header).join("\n"), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim().toLowerCase(),
  });
  return parsed.data
    .map((r) => {
      const firstName = blank(r["first name"]) ?? "";
      const lastName = blank(r["last name"]) ?? "";
      return {
        firstName,
        lastName,
        fullName: `${firstName} ${lastName}`.trim(),
        url: blank(r["url"]),
        email: blank(r["email address"]),
        company: blank(r["company"]),
        position: blank(r["position"]),
        connectedOn: blank(r["connected on"]),
      };
    })
    .filter((c) => c.fullName);
}
