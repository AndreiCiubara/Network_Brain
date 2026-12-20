// Google OAuth + Calendar + People (Contacts) REST client. Server-only.
// Opt-in: does nothing unless GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are set in .env.local.
// Tokens live in the local SQLite `setting` table (data/ is gitignored).
import { eq } from "drizzle-orm";
import type { DB } from "@/server/db";
import { setting } from "@/server/db/schema";

export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/calendar.events", // read past events, create 1:1s
  "https://www.googleapis.com/auth/contacts.readonly", // phone numbers / emails
];

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const CALENDAR_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const PEOPLE_URL = "https://people.googleapis.com/v1/people/me/connections";

export type Fetch = typeof fetch;
export type GoogleStatus = "unconfigured" | "disconnected" | "connected";

interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // ms epoch
}

export function googleConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;
  return {
    clientId,
    clientSecret,
    redirectUri: process.env.GOOGLE_REDIRECT_URI ?? "http://localhost:3000/api/google/callback",
  };
}

function readTokens(db: DB): Tokens | null {
  const row = db.select().from(setting).where(eq(setting.key, "google_tokens")).get();
  return (row?.value as Tokens | undefined) ?? null;
}

function writeTokens(db: DB, tokens: Tokens) {
  db.insert(setting)
    .values({ key: "google_tokens", value: tokens })
    .onConflictDoUpdate({ target: setting.key, set: { value: tokens } })
    .run();
}

export function googleStatus(db: DB): GoogleStatus {
  if (!googleConfig()) return "unconfigured";
  return readTokens(db) ? "connected" : "disconnected";
}

export function authUrl(state: string): string {
  const cfg = googleConfig();
  if (!cfg) throw new Error("Google isn't configured");
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: "code",
    scope: GOOGLE_SCOPES.join(" "),
    access_type: "offline", // get a refresh token
    prompt: "consent",
    state,
  });
  return `${AUTH_URL}?${params}`;
}

async function tokenRequest(body: Record<string, string>, fetchImpl: Fetch) {
  const res = await fetchImpl(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  });
  const json = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !json.access_token)
    throw new Error(`Google token error: ${json.error_description ?? json.error ?? res.status}`);
  return json as { access_token: string; refresh_token?: string; expires_in: number };
}

export async function exchangeCode(db: DB, code: string, fetchImpl: Fetch = fetch) {
  const cfg = googleConfig();
  if (!cfg) throw new Error("Google isn't configured");
  const t = await tokenRequest(
    {
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: cfg.redirectUri,
      grant_type: "authorization_code",
    },
    fetchImpl,
  );
  if (!t.refresh_token)
    throw new Error(
      "Google didn't return a refresh token. Remove the app's access in your Google account and connect again.",
    );
  writeTokens(db, {
    accessToken: t.access_token,
    refreshToken: t.refresh_token,
    expiresAt: Date.now() + t.expires_in * 1000,
  });
}

/** A valid access token, refreshed if it's about to expire. */
export async function accessToken(db: DB, fetchImpl: Fetch = fetch): Promise<string> {
  const cfg = googleConfig();
  const tokens = readTokens(db);
  if (!cfg || !tokens) throw new Error("Google isn't connected");
  if (tokens.expiresAt - 60_000 > Date.now()) return tokens.accessToken;
  const t = await tokenRequest(
    {
      refresh_token: tokens.refreshToken,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      grant_type: "refresh_token",
    },
    fetchImpl,
  );
  const next = {
    accessToken: t.access_token,
    refreshToken: t.refresh_token ?? tokens.refreshToken,
    expiresAt: Date.now() + t.expires_in * 1000,
  };
  writeTokens(db, next);
  return next.accessToken;
}

export async function disconnect(db: DB, fetchImpl: Fetch = fetch) {
  const tokens = readTokens(db);
  db.delete(setting).where(eq(setting.key, "google_tokens")).run();
  if (tokens)
    await fetchImpl(`${REVOKE_URL}?token=${encodeURIComponent(tokens.refreshToken)}`, { method: "POST" }).catch(
      () => {},
    );
}

async function getJson<T>(db: DB, url: string, fetchImpl: Fetch): Promise<T> {
  const res = await fetchImpl(url, { headers: { Authorization: `Bearer ${await accessToken(db, fetchImpl)}` } });
  if (!res.ok) throw new Error(`Google API ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as T;
}

export type { GCalEvent } from "@/core/matching/google-types";

import type { GCalEvent } from "@/core/matching/google-types";

/** Events on the primary calendar between two instants (all pages, recurring events expanded). */
export async function listCalendarEvents(
  db: DB,
  timeMin: Date,
  timeMax: Date,
  fetchImpl: Fetch = fetch,
): Promise<GCalEvent[]> {
  const out: GCalEvent[] = [];
  let pageToken: string | undefined;
  do {
    const params = new URLSearchParams({
      timeMin: timeMin.toISOString(),
      timeMax: timeMax.toISOString(),
      singleEvents: "true",
      orderBy: "startTime",
      maxResults: "250",
      ...(pageToken ? { pageToken } : {}),
    });
    const page = await getJson<{ items?: GCalEvent[]; nextPageToken?: string }>(
      db,
      `${CALENDAR_URL}?${params}`,
      fetchImpl,
    );
    out.push(...(page.items ?? []));
    pageToken = page.nextPageToken;
  } while (pageToken);
  return out;
}

/** Creates an event on the primary calendar. Attendees get an email only if `invite` is true. */
export async function createCalendarEvent(
  db: DB,
  input: {
    summary: string;
    start: string;
    end: string;
    timeZone: string;
    attendeeEmail?: string | null;
    invite?: boolean;
  },
  fetchImpl: Fetch = fetch,
): Promise<{ id: string; htmlLink?: string }> {
  const res = await fetchImpl(`${CALENDAR_URL}?sendUpdates=${input.invite ? "all" : "none"}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken(db, fetchImpl)}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      summary: input.summary,
      start: { dateTime: input.start, timeZone: input.timeZone },
      end: { dateTime: input.end, timeZone: input.timeZone },
      ...(input.attendeeEmail && input.invite ? { attendees: [{ email: input.attendeeEmail }] } : {}),
    }),
  });
  if (!res.ok) throw new Error(`Google Calendar ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as { id: string; htmlLink?: string };
}

export interface GContact {
  resourceName: string;
  names?: { displayName?: string }[];
  phoneNumbers?: { value?: string }[];
  emailAddresses?: { value?: string }[];
}

export async function listContacts(db: DB, fetchImpl: Fetch = fetch): Promise<GContact[]> {
  const out: GContact[] = [];
  let pageToken: string | undefined;
  do {
    const params = new URLSearchParams({
      personFields: "names,phoneNumbers,emailAddresses",
      pageSize: "1000",
      ...(pageToken ? { pageToken } : {}),
    });
    const page = await getJson<{ connections?: GContact[]; nextPageToken?: string }>(
      db,
      `${PEOPLE_URL}?${params}`,
      fetchImpl,
    );
    out.push(...(page.connections ?? []));
    pageToken = page.nextPageToken;
  } while (pageToken);
  return out;
}
