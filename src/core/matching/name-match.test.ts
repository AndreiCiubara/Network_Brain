import { describe, expect, it } from "vitest";
import { jaroWinkler, matchName, normalizeName, scoreName } from "@/core/matching/name-match";
import { parseLinkedInConnections } from "@/core/parsers/linkedin";

const people = [
  { id: 1, displayName: "Giovanni" },
  { id: 2, displayName: "Renzo Bellì" },
  { id: 3, displayName: "Hapca" },
  { id: 4, displayName: "Stefan" },
  { id: 5, displayName: "Stefan Lupu" },
  { id: 6, displayName: "Teo", fullName: "Teodor Ionescu" },
  { id: 7, displayName: "Vale", waPhone: "+39 333 123 4567" },
  { id: 8, displayName: "Pietro Maria Fanelli" },
];

describe("normalizeName / jaroWinkler", () => {
  it("strips accents, brackets and punctuation", () => {
    expect(normalizeName("Renzo Bellì (SF)")).toBe("renzo belli");
    expect(normalizeName("  D'Angelo-Rossi 🇮🇹 ")).toBe("d angelo rossi");
  });
  it("matches the textbook value", () => {
    expect(jaroWinkler("martha", "marhta")).toBeCloseTo(0.961, 3);
    expect(jaroWinkler("abc", "xyz")).toBe(0);
  });
});

describe("scoreName / matchName", () => {
  it("matches exact names, ignoring accents", () => {
    expect(matchName("Renzo Belli", people).matches[0]).toMatchObject({ person: { id: 2 }, score: 1 });
  });

  it("prefers the full two-word match over a first-name-only one", () => {
    const { matches, ambiguous } = matchName("Stefan Lupu", people);
    expect(matches[0].person.id).toBe(5);
    expect(matches[0].score).toBe(1);
    expect(matches[1]).toMatchObject({ person: { id: 4 }, score: 0.7 });
    expect(ambiguous).toBe(false);
  });

  it("matches a nickname-style display name inside a full name", () => {
    expect(matchName("Andrei Hapca", people).matches[0]).toMatchObject({ person: { id: 3 }, score: 0.7 });
  });

  it("uses the full name field and tolerates small typos", () => {
    expect(matchName("Teodor Ionescu", people).matches[0].person.id).toBe(6);
    expect(matchName("Pietro Maria Fanell", people).matches[0].person.id).toBe(8);
  });

  it("flags ties as ambiguous", () => {
    const twins = [
      { id: 1, displayName: "Luca" },
      { id: 2, displayName: "Luca" },
    ];
    expect(matchName("Luca Bianchi", twins).ambiguous).toBe(true);
  });

  it("matches phone-number senders on the number", () => {
    expect(scoreName("+39 333 123 4567", people[6]).score).toBe(1);
    expect(scoreName("333 1234567", people[6]).score).toBe(1);
    expect(scoreName("+39 333 000 0000", people[6]).score).toBe(0);
  });

  it("matches saved-name aliases exactly", () => {
    const withAlias = [
      { id: 9, displayName: "Tudor", aliases: ["Tudor varu"] },
      { id: 10, displayName: "Tudor Pop" },
    ];
    expect(matchName("Tudor Varu", withAlias).matches[0]).toMatchObject({
      person: { id: 9 },
      score: 1,
      reason: "same saved name",
    });
  });

  it("returns nothing below the threshold", () => {
    expect(matchName("Zygmunt Kowalczyk", people).matches).toEqual([]);
    // unrelated names of the same shape don't count as "similar"
    expect(matchName("Satya Nadella", [{ id: 1, displayName: "Sara Conti" }]).matches).toEqual([]);
    expect(matchName("Giovani", people).matches[0].person.id).toBe(1); // typo still matches
    // a shorter name is not a typo of a longer one
    const vlads = [
      { id: 1, displayName: "Vladut" },
      { id: 2, displayName: "Vlad Iliescu" },
    ];
    expect(matchName("Vlad", vlads).matches.every((m) => m.score < 0.9)).toBe(true);
  });
});

describe("parseLinkedInConnections", () => {
  const csv = `Notes:
"When exporting your connection data, you may notice that some of the email addresses are missing."

First Name,Last Name,URL,Email Address,Company,Position,Connected On
Renzo,Bellì,https://www.linkedin.com/in/renzo,,"Acme, Inc.",Analyst,12 Mar 2025
Jane,Doe,https://www.linkedin.com/in/jane,jane@x.com,,,01 Jan 2024
,,,,,,
`;
  it("skips the preamble and maps columns", () => {
    const rows = parseLinkedInConnections(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      firstName: "Renzo",
      lastName: "Bellì",
      fullName: "Renzo Bellì",
      url: "https://www.linkedin.com/in/renzo",
      email: null,
      company: "Acme, Inc.",
      position: "Analyst",
      connectedOn: "12 Mar 2025",
    });
    expect(rows[1].email).toBe("jane@x.com");
  });
  it("rejects other files", () => {
    expect(() => parseLinkedInConnections("a,b\n1,2")).toThrow(/Connections.csv/);
  });
});
