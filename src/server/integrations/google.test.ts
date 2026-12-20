import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openDb } from "@/server/db";
import { interaction, setting } from "@/server/db/schema";
import {
  acceptCandidate,
  matchCalendarEvents,
  pendingCandidates,
  queueCandidates,
  rejectCandidates,
  suggestedKind,
  syncCalendar,
} from "@/server/integrations/calendar";
import {
  accessToken,
  authUrl,
  createCalendarEvent,
  exchangeCode,
  googleStatus,
  listContacts,
} from "@/server/integrations/google";
import { addHandle, createPerson, getPersonDetail } from "@/server/repositories/people";

/** Minimal fetch double: routes by URL prefix, records calls. */
function fakeFetch(routes: Record<string, (url: string, init?: RequestInit) => unknown>) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    const key = Object.keys(routes).find((k) => url.startsWith(k));
    if (!key) return new Response("not found", { status: 404 });
    return new Response(JSON.stringify(routes[key](url, init)), { status: 200 });
  }) as typeof fetch;
  return { impl, calls };
}

const TOKEN = "https://oauth2.googleapis.com/token";
const EVENTS = "https://www.googleapis.com/calendar/v3/calendars/primary/events";

describe("matchCalendarEvents", () => {
  const people = [
    { id: 1, names: ["Tudor", "Tudor varu"], emails: ["tudor@x.com"] },
    { id: 2, names: ["Vlad Iliescu"], emails: [] },
    { id: 3, names: ["Al"], emails: [] }, // too short to match titles
    { id: 4, names: ["Renzo Bellì"], emails: [] },
  ];

  it("matches attendees by email and names in titles, on whole words", () => {
    const out = matchCalendarEvents(
      [
        { id: "a", summary: "Coffee with Tudor", start: { dateTime: "2026-10-20T09:00:00+02:00" } },
        {
          id: "b",
          summary: "Study session",
          start: { date: "2026-10-21" },
          attendees: [{ email: "TUDOR@x.com" }, { email: "me@x.com", self: true }],
        },
        { id: "c", summary: "Dinner w/ vlad iliescu & renzo belli", start: { date: "2026-10-22" } },
        { id: "d", summary: "Tudorial on React", start: { date: "2026-10-23" } }, // not a whole word
        { id: "e", summary: "Coffee with Tudor", start: { date: "2026-10-24" }, status: "cancelled" },
        { id: "f", summary: "Alarm", start: { date: "2026-10-25" } },
        {
          id: "g",
          summary: "Lunch",
          start: { date: "2026-10-26" },
          attendees: [{ email: "tudor@x.com", responseStatus: "declined" }],
        },
      ],
      people,
    );
    expect(out).toEqual([
      { googleEventId: "a", date: "2026-10-20", title: "Coffee with Tudor", personIds: [1] },
      { googleEventId: "b", date: "2026-10-21", title: "Study session", personIds: [1] },
      { googleEventId: "c", date: "2026-10-22", title: "Dinner w/ vlad iliescu & renzo belli", personIds: [2, 4] },
    ]);
    expect(suggestedKind([1])).toBe("one_on_one");
    expect(suggestedKind([2, 4])).toBe("group");
  });
});

describe("Google client", () => {
  beforeEach(() => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "cid");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "secret");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("reports status and builds an offline-access auth URL", () => {
    const db = openDb(":memory:");
    expect(googleStatus(db)).toBe("disconnected");
    const url = new URL(authUrl("xyz"));
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("state")).toBe("xyz");
    expect(url.searchParams.get("redirect_uri")).toBe("http://localhost:3000/api/google/callback");
    vi.unstubAllEnvs();
    vi.stubEnv("GOOGLE_CLIENT_ID", "");
    expect(googleStatus(db)).toBe("unconfigured");
  });

  it("exchanges a code, then refreshes the token when it expires", async () => {
    const db = openDb(":memory:");
    let n = 0;
    const { impl, calls } = fakeFetch({
      [TOKEN]: () => ({
        access_token: `at${++n}`,
        refresh_token: n === 1 ? "rt" : undefined,
        expires_in: n === 1 ? 0 : 3600,
      }),
    });
    await exchangeCode(db, "code123", impl);
    expect(googleStatus(db)).toBe("connected");
    expect(String(calls[0].init?.body)).toContain("grant_type=authorization_code");

    expect(await accessToken(db, impl)).toBe("at2"); // first token already expired → refreshed
    expect(String(calls[1].init?.body)).toContain("grant_type=refresh_token");
    expect(String(calls[1].init?.body)).toContain("refresh_token=rt");
    expect(await accessToken(db, impl)).toBe("at2"); // still valid → no new call
    expect(calls).toHaveLength(2);
  });

  it("follows pagination, creates events without invites by default, and lists contacts", async () => {
    const db = openDb(":memory:");
    db.insert(setting)
      .values({
        key: "google_tokens",
        value: { accessToken: "at", refreshToken: "rt", expiresAt: Date.now() + 3600_000 },
      })
      .run();
    const { impl, calls } = fakeFetch({
      [`${EVENTS}?sendUpdates`]: (_u, init) => ({ id: "new", body: JSON.parse(String(init?.body)) }),
      [EVENTS]: (url) =>
        url.includes("pageToken=p2")
          ? { items: [{ id: "2", summary: "Coffee with Tudor", start: { date: "2026-10-20" } }] }
          : { items: [{ id: "1", summary: "Gym", start: { date: "2026-10-19" } }], nextPageToken: "p2" },
      "https://people.googleapis.com": () => ({
        connections: [{ resourceName: "people/1", names: [{ displayName: "Tudor Varu" }] }],
      }),
    });

    const tudor = createPerson(db, "Tudor").id;
    expect(await syncCalendar(db, impl, new Date("2026-10-26T12:00:00Z"))).toEqual({ scanned: 2, added: 1 });
    expect(await syncCalendar(db, impl, new Date("2026-10-26T13:00:00Z"))).toEqual({ scanned: 2, added: 0 }); // deduped
    expect(calls[0].init?.headers).toMatchObject({ Authorization: "Bearer at" });

    await createCalendarEvent(
      db,
      {
        summary: "1:1 with Tudor",
        start: "2026-11-01T18:00:00",
        end: "2026-11-01T19:00:00",
        timeZone: "Europe/Rome",
        attendeeEmail: "t@x.com",
      },
      impl,
    );
    const create = calls.find((c) => c.init?.method === "POST")!;
    expect(create.url).toContain("sendUpdates=none");
    expect(JSON.parse(String(create.init!.body)).attendees).toBeUndefined();

    expect((await listContacts(db, impl))[0].names?.[0].displayName).toBe("Tudor Varu");

    // queue → accept logs an interaction; reject just hides it
    const [c] = pendingCandidates(db);
    expect(c).toMatchObject({ title: "Coffee with Tudor", personIds: [tudor] });
    acceptCandidate(db, c.id, "one_on_one", [tudor]);
    expect(pendingCandidates(db)).toHaveLength(0);
    expect(getPersonDetail(db, tudor)!.interactions[0]).toMatchObject({
      date: "2026-10-20",
      kind: "one_on_one",
      note: "Coffee with Tudor",
    });
    expect(db.select().from(interaction).all()[0].source).toBe("calendar");
  });

  it("queues email matches and lets you reject", () => {
    const db = openDb(":memory:");
    const a = createPerson(db, "Ana").id;
    addHandle(db, a, "email", "ana@x.com");
    queueCandidates(db, [{ googleEventId: "z", date: "2026-10-01", title: "Sync", personIds: [a] }]);
    rejectCandidates(
      db,
      pendingCandidates(db).map((c) => c.id),
    );
    expect(pendingCandidates(db)).toHaveLength(0);
  });
});
