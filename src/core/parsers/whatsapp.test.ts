import { describe, expect, it } from "vitest";
import { fillTemplate, firstName, parseWhatsAppChat, planMessageDays, waLink, waNumber } from "@/core/parsers/whatsapp";

describe("waNumber / waLink", () => {
  it("normalises Italian and international numbers", () => {
    expect(waNumber("+39 333 123 4567")).toBe("393331234567");
    expect(waNumber("0039 333-123-4567")).toBe("393331234567");
    expect(waNumber("333 1234567")).toBe("393331234567");
    expect(waNumber("02 1234 5678")).toBe("390212345678"); // Italian landline keeps the 0
    expect(waNumber("+40 721 234 567")).toBe("40721234567");
  });

  it("drops the trunk 0 for other default countries and rejects junk", () => {
    expect(waNumber("07911 123456", "44")).toBe("447911123456");
    expect(waNumber("abc")).toBeNull();
    expect(waNumber("12345")).toBeNull();
  });

  it("builds wa.me links with encoded text", () => {
    expect(waLink("393331234567")).toBe("https://wa.me/393331234567");
    expect(waLink("393331234567", "Ciao Tudor! Come va?")).toBe(
      "https://wa.me/393331234567?text=Ciao%20Tudor!%20Come%20va%3F",
    );
  });

  it("fills the template with a first name", () => {
    expect(firstName("Stefan (Bainsa)")).toBe("Stefan");
    expect(firstName("Nico Ferri")).toBe("Nico");
    expect(fillTemplate("Hey {name}! {name}?", "Pietro Maria Fanelli")).toBe("Hey Pietro! Pietro?");
  });
});

const ANDROID_DMY = `26/10/26, 14:03 - Messages and calls are end-to-end encrypted. No one outside of this chat can read them.
26/10/26, 14:03 - Tudor: ciao!
26/10/26, 14:05 - Andrei: hey: what's up
this is a second line of the same message
27/10/26, 09:00 - Tudor: <Media omitted>
13/11/26, 21:30 - Andrei: ok
`;

const IOS_MDY = `‎[10/26/26, 2:03:12 PM] Tudor: hi
[10/26/26, 2:04:00 PM] Andrei: yo
[11/13/26, 9:30:00 AM] Tudor: later
‎[11/13/26, 9:31:00 AM] Andrei: ‎image omitted
`;

describe("parseWhatsAppChat", () => {
  it("parses Android exports, skipping system and continuation lines", () => {
    const chat = parseWhatsAppChat(ANDROID_DMY);
    expect(chat.dateOrder).toBe("dmy");
    expect(chat.messageCount).toBe(4);
    expect(chat.days).toEqual({
      "2026-10-26": { Tudor: 1, Andrei: 1 },
      "2026-10-27": { Tudor: 1 },
      "2026-11-13": { Andrei: 1 },
    });
    expect(chat.senders).toEqual([
      { name: "Tudor", count: 2 },
      { name: "Andrei", count: 2 },
    ]);
    expect([chat.firstDate, chat.lastDate]).toEqual(["2026-10-26", "2026-11-13"]);
  });

  it("parses iOS exports with brackets, seconds, AM/PM and invisible characters", () => {
    const chat = parseWhatsAppChat(IOS_MDY);
    expect(chat.dateOrder).toBe("mdy");
    expect(chat.days["2026-10-26"]).toEqual({ Tudor: 1, Andrei: 1 });
    expect(chat.days["2026-11-13"]).toEqual({ Tudor: 1, Andrei: 1 });
  });

  it("handles dotted dates, 4-digit years and ISO dates", () => {
    expect(Object.keys(parseWhatsAppChat("26.10.2026, 14:03 - Ana: hallo\n").days)).toEqual(["2026-10-26"]);
    expect(Object.keys(parseWhatsAppChat("2026-10-26, 14:03 - Ana: hi\n").days)).toEqual(["2026-10-26"]);
  });

  it("falls back to the given order when the file is ambiguous", () => {
    const text = "03/04/26, 10:00 - Ana: hi\n";
    expect(Object.keys(parseWhatsAppChat(text).days)).toEqual(["2026-04-03"]);
    expect(Object.keys(parseWhatsAppChat(text, "mdy").days)).toEqual(["2026-03-04"]);
  });

  it("never keeps message text", () => {
    const chat = parseWhatsAppChat(ANDROID_DMY);
    expect(JSON.stringify(chat)).not.toContain("ciao");
    expect(JSON.stringify(chat)).not.toContain("second line");
  });

  it("returns an empty result for non-chat text", () => {
    expect(parseWhatsAppChat("hello\nworld").messageCount).toBe(0);
  });
});

describe("planMessageDays", () => {
  it("treats a single mapped person as a 1:1 chat, counting my messages too", () => {
    const chat = parseWhatsAppChat(ANDROID_DMY);
    expect(planMessageDays(chat, { Tudor: 7, Andrei: "me" })).toEqual([
      { date: "2026-10-26", personIds: [7], messages: 2 },
      { date: "2026-10-27", personIds: [7], messages: 1 },
      { date: "2026-11-13", personIds: [7], messages: 1 },
    ]);
  });

  it("only credits people who wrote that day in a group", () => {
    const group = parseWhatsAppChat(`01/02/26, 10:00 - Ana: a
01/02/26, 10:01 - Bo: b
02/02/26, 10:00 - Ana: c
03/02/26, 10:00 - Me: d
04/02/26, 10:00 - Stranger: e
`);
    expect(planMessageDays(group, { Ana: 1, Bo: 2, Me: "me", Stranger: null })).toEqual([
      { date: "2026-02-01", personIds: [1, 2], messages: 2 },
      { date: "2026-02-02", personIds: [1], messages: 1 },
    ]);
  });
});
