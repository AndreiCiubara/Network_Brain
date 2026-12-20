// WhatsApp helpers: wa.me ping links and the exported-chat parser.
// Pure and client-safe. The parser keeps dates and sender names only — never message text.

// ---------- ping links ----------

/**
 * Digits-only international number for wa.me, or null if it can't be one.
 * "+39 333 123 4567" / "0039…" keep their country code; bare numbers get `defaultCountryCode`.
 * Italy (39) keeps a leading 0 (landlines are dialled with it); elsewhere a trunk 0 is dropped.
 */
export function waNumber(raw: string, defaultCountryCode = "39"): string | null {
  const trimmed = raw.trim();
  let digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;
  if (trimmed.startsWith("+")) {
    // already international
  } else if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else {
    const cc = defaultCountryCode.replace(/\D/g, "");
    if (cc !== "39" && digits.startsWith("0")) digits = digits.slice(1);
    digits = cc + digits;
  }
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

export function waLink(number: string, text?: string): string {
  return `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

/** First word of the display name, without anything in brackets: "Stefan (Bainsa)" → "Stefan". */
export function firstName(displayName: string): string {
  return (
    displayName
      .replace(/\(.*?\)/g, "")
      .trim()
      .split(/\s+/)[0] ?? displayName
  );
}

/** Fills `{name}` in a message template with the person's first name. */
export function fillTemplate(template: string, displayName: string): string {
  return template.replaceAll("{name}", firstName(displayName));
}

// ---------- chat export parser ----------

export type DateOrder = "dmy" | "mdy";

export interface ParsedChat {
  /** date (YYYY-MM-DD) → sender → number of messages that day */
  days: Record<string, Record<string, number>>;
  senders: { name: string; count: number }[];
  messageCount: number;
  firstDate: string | null;
  lastDate: string | null;
  dateOrder: DateOrder;
}

// Optional "[", date, ",", time with optional seconds and AM/PM, then "] " (iOS) or " - " (Android).
const LINE =
  /^\[?(\d{1,4})[./-](\d{1,2})[./-](\d{1,4}),?\s+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*([AaPp]\.?\s?[Mm]\.?)?\]?\s*(?:-|–)?\s*(.*)$/;

const clean = (s: string) => s.replace(/[‎‏‪-‮⁦-⁩﻿]/g, "").replace(/[  ]/g, " ");

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Parses an exported WhatsApp chat (.txt, "without media") from iOS or Android, in any
 * of the common date formats. Continuation lines of multi-line messages and system
 * messages ("Messages are end-to-end encrypted", "X added Y") are skipped.
 * Day/month order is detected from the file; ambiguous files fall back to `fallbackOrder`.
 */
export function parseWhatsAppChat(text: string, fallbackOrder: DateOrder = "dmy"): ParsedChat {
  const raw: { a: number; b: number; c: number; aLen: number; sender: string }[] = [];
  for (const line of clean(text).split(/\r?\n/)) {
    const m = LINE.exec(line);
    if (!m) continue;
    const rest = m[8];
    const colon = rest.indexOf(": ");
    if (colon <= 0) continue; // system message: no "Sender: "
    const sender = rest.slice(0, colon).trim();
    if (!sender || sender.length > 60) continue;
    raw.push({ a: Number(m[1]), b: Number(m[2]), c: Number(m[3]), aLen: m[1].length, sender });
  }

  let dateOrder: DateOrder = fallbackOrder;
  if (raw.some((r) => r.aLen < 4 && r.a > 12)) dateOrder = "dmy";
  else if (raw.some((r) => r.aLen < 4 && r.b > 12)) dateOrder = "mdy";

  const days: ParsedChat["days"] = {};
  const counts = new Map<string, number>();
  let messageCount = 0;
  for (const r of raw) {
    let y: number, mo: number, d: number;
    if (r.aLen === 4)
      [y, mo, d] = [r.a, r.b, r.c]; // 2026-10-26
    else {
      [d, mo] = dateOrder === "dmy" ? [r.a, r.b] : [r.b, r.a];
      y = r.c < 100 ? 2000 + r.c : r.c;
    }
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2009) continue; // WhatsApp launched 2009
    const date = `${y}-${pad(mo)}-${pad(d)}`;
    days[date] ??= {};
    days[date][r.sender] = (days[date][r.sender] ?? 0) + 1;
    counts.set(r.sender, (counts.get(r.sender) ?? 0) + 1);
    messageCount++;
  }
  const dates = Object.keys(days).sort();
  return {
    days,
    senders: [...counts].map(([name, count]) => ({ name, count })).sort((x, y) => y.count - x.count),
    messageCount,
    firstDate: dates[0] ?? null,
    lastDate: dates.at(-1) ?? null,
    dateOrder,
  };
}

export type SenderMapping = Record<string, number | "me" | null>;

export interface MessageDay {
  date: string;
  personIds: number[];
  messages: number;
}

/**
 * Turns a parsed chat into one entry per day. If the chat maps to a single person it's
 * a 1:1 chat: every day with any message (theirs or mine) counts as contact with them.
 * Otherwise it's a group: a day counts for each mapped person who wrote that day.
 */
export function planMessageDays(chat: ParsedChat, mapping: SenderMapping): MessageDay[] {
  const mapped = new Set(Object.values(mapping).filter((v): v is number => typeof v === "number"));
  const oneToOne = mapped.size === 1 ? [...mapped][0] : null;
  const out: MessageDay[] = [];
  for (const date of Object.keys(chat.days).sort()) {
    const bySender = chat.days[date];
    const messages = Object.values(bySender).reduce((x, y) => x + y, 0);
    let personIds: number[];
    if (oneToOne != null) {
      const relevant = Object.keys(bySender).some((s) => mapping[s] === oneToOne || mapping[s] === "me");
      personIds = relevant ? [oneToOne] : [];
    } else {
      personIds = [
        ...new Set(
          Object.keys(bySender)
            .map((s) => mapping[s])
            .filter((v): v is number => typeof v === "number"),
        ),
      ];
    }
    if (personIds.length) out.push({ date, personIds, messages });
  }
  return out;
}
