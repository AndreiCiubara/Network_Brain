// Claude (Anthropic API) features. Server-only and opt-in: nothing is sent unless
// ANTHROPIC_API_KEY is set in .env.local. Each feature sends the minimum context:
//  - check-in drafts: first name, closeness, days since contact, recent notes, interests
//  - note parsing: the note text and today's date only (names are matched locally)
//  - invitee ideas: pseudonymous candidates ("p1", "p2"…) described by tier/circles/interests; no names
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { INTERACTION_KINDS } from "@/core/constants";

export const CLAUDE_MODEL = "claude-opus-5-5";

/** The slice of the SDK we use, so tests can pass a fake. */
export type ClaudeClient = Pick<Anthropic, "beta">;

export function claudeClient(): ClaudeClient | null {
  return process.env.ANTHROPIC_API_KEY ? new Anthropic() : null;
}

export class ClaudeError extends Error {}

/** One structured-output call. Refusals fall back server-side; a final refusal becomes a ClaudeError. */
async function structured<T extends z.ZodType>(
  client: ClaudeClient,
  schema: T,
  system: string,
  user: string,
): Promise<z.infer<T>> {
  try {
    const response = await client.beta.messages.parse({
      model: CLAUDE_MODEL,
      max_tokens: 16000,
      // Short, well-specified tasks: low effort keeps them fast and cheap.
      output_config: { effort: "low", format: betaZodOutputFormat(schema) },
      // On a safety decline, retry on Anthropic's recommended fallback model instead of failing.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system,
      messages: [{ role: "user", content: user }],
    });
    if (response.stop_reason === "refusal") throw new ClaudeError("Claude declined this request.");
    if (response.stop_reason === "max_tokens") throw new ClaudeError("Claude's answer was cut off. Try again.");
    if (!response.parsed_output) throw new ClaudeError("Claude returned an answer that couldn't be read.");
    return response.parsed_output;
  } catch (e) {
    if (e instanceof ClaudeError) throw e;
    if (e instanceof Anthropic.AuthenticationError)
      throw new ClaudeError("ANTHROPIC_API_KEY was rejected. Check .env.local.");
    if (e instanceof Anthropic.RateLimitError)
      throw new ClaudeError("Rate limited by the Anthropic API. Try again in a minute.");
    if (e instanceof Anthropic.APIConnectionError) throw new ClaudeError("Couldn't reach the Anthropic API.");
    if (e instanceof Anthropic.APIError) throw new ClaudeError(`Anthropic API error ${e.status}: ${e.message}`);
    throw e;
  }
}

// ---------- 1. check-in drafts ----------

export interface CheckInContext {
  firstName: string;
  closeness: string; // e.g. "close friend"
  daysSinceContact: number | null;
  recentNotes: { date: string; kind: string; note: string }[];
  interests: string[];
  language: string;
}

const draftsSchema = z.object({
  drafts: z.array(z.string()).describe("2–3 alternative messages, each 1–3 short sentences"),
});

export async function draftCheckIn(client: ClaudeClient, ctx: CheckInContext): Promise<string[]> {
  const lines = [
    `Friend's first name: ${ctx.firstName}`,
    `How close we are: ${ctx.closeness}`,
    `Last contact: ${ctx.daysSinceContact == null ? "no record" : `${ctx.daysSinceContact} days ago`}`,
    ctx.interests.length ? `Their interests: ${ctx.interests.join(", ")}` : null,
    ctx.recentNotes.length
      ? `My notes from recent interactions (newest first):\n${ctx.recentNotes.map((n) => `- ${n.date} (${n.kind}): ${n.note}`).join("\n")}`
      : "No notes from recent interactions.",
    `Write in: ${ctx.language}`,
  ].filter(Boolean);
  const out = await structured(
    client,
    draftsSchema,
    "You draft short, casual WhatsApp check-in messages a university student sends to friends. Sound like a real person " +
      "texting: warm, specific when the notes allow it (follow up on something they mentioned), no clichés, no emoji spam, " +
      "no sign-off. Never invent facts that aren't in the notes. If it's been a long time, acknowledge it lightly.",
    lines.join("\n"),
  );
  return out.drafts
    .map((d) => d.trim())
    .filter(Boolean)
    .slice(0, 3);
}

// ---------- 2. free-text note → interaction ----------

const parsedNoteSchema = z.object({
  people: z
    .array(z.string())
    .describe("Names of the people I met or talked to, exactly as written in the note. Exclude me."),
  kind: z
    .enum(INTERACTION_KINDS)
    .describe(
      "one_on_one = just me and one person in person; group = several people; call; message; event = an organised event; other",
    ),
  date: z.string().describe("YYYY-MM-DD, resolved against today's date; today if not stated"),
  note: z
    .string()
    .describe("A short, factual log note in my voice, keeping useful details (topics, plans, how they're doing)"),
  location: z.string().nullable().describe("Place if mentioned, else null"),
});
export type ParsedNote = z.infer<typeof parsedNoteSchema>;

export async function parseNote(client: ClaudeClient, text: string, today: Date): Promise<ParsedNote> {
  const iso = today.toISOString().slice(0, 10);
  const weekday = today.toLocaleDateString("en-GB", { weekday: "long" });
  const out = await structured(
    client,
    parsedNoteSchema,
    "You turn a quick note about meeting friends into a structured log entry. Only extract what the note says.",
    `Today is ${weekday} ${iso}.\n\nNote:\n${text}`,
  );
  return { ...out, date: /^\d{4}-\d{2}-\d{2}$/.test(out.date) ? out.date : iso };
}

// ---------- 3. event invitee ideas ----------

export interface PseudonymousCandidate {
  ref: string; // "p1", "p2"… — never a name
  closeness: string;
  circles: string[];
  interests: string[];
  daysSinceContact: number | null;
  knowsGuests: number;
}

const inviteeSchema = z.object({
  suggestions: z.array(z.object({ ref: z.string(), reason: z.string().describe("One short sentence") })),
});

export async function suggestInviteesWithClaude(
  client: ClaudeClient,
  event: { title: string; date: string | null; note: string | null; guestCount: number },
  candidates: PseudonymousCandidate[],
  limit = 6,
): Promise<{ ref: string; reason: string }[]> {
  const list = candidates
    .map(
      (c) =>
        `${c.ref}: ${c.closeness}; circles: ${c.circles.join(", ") || "none"}; interests: ${c.interests.join(", ") || "unknown"}; ` +
        `last contact: ${c.daysSinceContact == null ? "never" : `${c.daysSinceContact} days ago`}; knows ${c.knowsGuests} of the current guests`,
    )
    .join("\n");
  const out = await structured(
    client,
    inviteeSchema,
    "You help plan a small social activity. Pick people from the candidate list who fit the activity and would make a good, " +
      "mixed group: shared interests with the activity, a mix of circles, some people who know the guests, and people it's been " +
      "a while since I saw. Refer to people only by their ref.",
    `Activity: ${event.title}${event.date ? ` on ${event.date}` : ""}${event.note ? `\nDetails: ${event.note}` : ""}\n` +
      `Already on the guest list: ${event.guestCount}\n\nCandidates:\n${list}\n\nSuggest up to ${limit}.`,
  );
  const valid = new Set(candidates.map((c) => c.ref));
  return out.suggestions.filter((s) => valid.has(s.ref)).slice(0, limit);
}
