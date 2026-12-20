import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { buildAdjacency } from "@/core/graph";
import { openDb } from "@/server/db";
import {
  type ClaudeClient,
  ClaudeError,
  draftCheckIn,
  parseNote,
  suggestInviteesWithClaude,
} from "@/server/integrations/claude";
import { checkInContext, closeness, pseudonymousCandidates } from "@/server/integrations/claude-context";
import { addHandle, createPerson, getPersonDetail, logInteraction, updatePerson } from "@/server/repositories/people";

/** Fake SDK client: records the request and returns `output` as parsed structured output. */
function fake(output: unknown, extra: Record<string, unknown> = {}) {
  const requests: Record<string, unknown>[] = [];
  const client = {
    beta: {
      messages: {
        parse: async (params: Record<string, unknown>) => {
          requests.push(params);
          return { stop_reason: "end_turn", parsed_output: output, ...extra };
        },
      },
    },
  } as unknown as ClaudeClient;
  return { client, requests };
}
const prompt = (r: Record<string, unknown>) => JSON.stringify(r);

const today = new Date("2026-10-26T12:00:00Z");

describe("checkInContext", () => {
  it("sends only first name, closeness, recency, real notes and interests", () => {
    const db = openDb(":memory:");
    const p = createPerson(db, "Tudor (cousin)", 1);
    updatePerson(db, p.id, { fullName: "Tudor Popescu", isFamily: true, interests: ["chess"] });
    addHandle(db, p.id, "phone", "+39 333 999 0000");
    logInteraction(db, { date: "2026-10-20", kind: "message", note: "WhatsApp · 3 messages", personIds: [p.id] });
    logInteraction(db, { date: "2026-10-10", kind: "one_on_one", note: "Stressed about exams", personIds: [p.id] });

    const ctx = checkInContext(getPersonDetail(db, p.id)!, today, "English");
    expect(ctx).toEqual({
      firstName: "Tudor",
      closeness: "close friend (family)",
      daysSinceContact: 6,
      recentNotes: [{ date: "2026-10-10", kind: "one on one", note: "Stressed about exams" }], // auto WhatsApp note dropped
      interests: ["chess"],
      language: "English",
    });
    const sent = JSON.stringify(ctx);
    expect(sent).not.toContain("Popescu");
    expect(sent).not.toContain("333");
    expect(closeness(null)).toBe("acquaintance");
  });
});

describe("draftCheckIn", () => {
  it("calls the default model with fallbacks and returns at most 3 drafts", async () => {
    const { client, requests } = fake({ drafts: ["a", " b ", "c", "d"] });
    const drafts = await draftCheckIn(client, {
      firstName: "Tudor",
      closeness: "friend",
      daysSinceContact: 40,
      recentNotes: [],
      interests: [],
      language: "Italiano",
    });
    expect(drafts).toEqual(["a", "b", "c"]);
    expect(requests[0]).toMatchObject({
      model: "claude-opus-5-5",
      fallbacks: "default",
      betas: ["server-side-fallback-2026-07-01"],
    });
    expect(prompt(requests[0])).toContain("40 days ago");
  });

  it("turns refusals and API errors into readable errors", async () => {
    await expect(
      draftCheckIn(fake(null, { stop_reason: "refusal" }).client, {
        firstName: "A",
        closeness: "",
        daysSinceContact: null,
        recentNotes: [],
        interests: [],
        language: "English",
      }),
    ).rejects.toThrow(ClaudeError);
    const broken = {
      beta: {
        messages: {
          parse: async () => {
            throw new Anthropic.RateLimitError(429, undefined, "slow down", new Headers());
          },
        },
      },
    } as unknown as ClaudeClient;
    await expect(
      draftCheckIn(broken, {
        firstName: "A",
        closeness: "",
        daysSinceContact: null,
        recentNotes: [],
        interests: [],
        language: "English",
      }),
    ).rejects.toThrow(/Rate limited/);
  });
});

describe("parseNote", () => {
  it("sends only the note and today's date, and fixes a malformed date", async () => {
    const { client, requests } = fake({
      people: ["Tudor", "Vlad"],
      kind: "group",
      date: "yesterday",
      note: "Coffee",
      location: null,
    });
    const out = await parseNote(client, "coffee with Tudor and Vlad, Tudor stressed about exams", today);
    expect(out.date).toBe("2026-10-26");
    expect(out.people).toEqual(["Tudor", "Vlad"]);
    const sent = prompt(requests[0]);
    expect(sent).toContain("Monday 2026-10-26");
    expect(sent).toContain("coffee with Tudor and Vlad");
  });
});

describe("invitee suggestions", () => {
  const people = [
    {
      id: 1,
      displayName: "Ana Rossi",
      tier: 1 as const,
      lastContact: "2026-10-01",
      circles: [{ id: 1, name: "Chess" }],
      interests: ["chess"],
    },
    { id: 2, displayName: "Bo Bianchi", tier: 2 as const, lastContact: null, circles: [], interests: ["hiking"] },
    { id: 3, displayName: "Cy Verdi", tier: null, lastContact: null, circles: [], interests: [] },
  ];

  it("pseudonymises candidates so no names reach the prompt", async () => {
    const adj = buildAdjacency([1, 2, 3], [{ a: 1, b: 2 }]);
    const { candidates, refToId } = pseudonymousCandidates(people, adj, [2], [2], today);
    expect(candidates).toEqual([
      {
        ref: "p1",
        closeness: "close friend",
        circles: ["Chess"],
        interests: ["chess"],
        daysSinceContact: 25,
        knowsGuests: 1,
      },
    ]);
    expect(refToId.get("p1")).toBe(1);

    const { client, requests } = fake({
      suggestions: [
        { ref: "p1", reason: "plays chess" },
        { ref: "p99", reason: "made up" },
      ],
    });
    const out = await suggestInviteesWithClaude(
      client,
      { title: "Chess night", date: "2026-11-01", note: null, guestCount: 1 },
      candidates,
    );
    expect(out).toEqual([{ ref: "p1", reason: "plays chess" }]); // unknown refs dropped
    const sent = prompt(requests[0]);
    for (const name of ["Ana", "Rossi", "Bo", "Bianchi", "Cy"]) expect(sent).not.toContain(name);
  });
});
