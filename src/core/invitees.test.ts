import { describe, expect, it } from "vitest";
import { buildAdjacency } from "@/core/graph";
import { suggestInvitees } from "@/core/invitees";

const today = new Date(2026, 9, 26);
const bemacs = { id: 1, name: "BEMACS" };
const chess = { id: 2, name: "Chess" };
const family = { id: 3, name: "Family" };

const people = [
  { id: 1, displayName: "Ana", tier: 1 as const, lastContact: "2026-10-25", circles: [bemacs] },
  { id: 2, displayName: "Bo", tier: 2 as const, lastContact: "2026-10-20", circles: [bemacs] },
  { id: 3, displayName: "Cy", tier: 2 as const, lastContact: "2026-10-20", circles: [chess] },
  { id: 4, displayName: "Di", tier: 1 as const, lastContact: null, circles: [family] }, // never contacted
  { id: 5, displayName: "Ed", tier: 3 as const, lastContact: "2026-10-01", circles: [bemacs] },
  { id: 6, displayName: "Fi", tier: null, lastContact: null, circles: [chess] }, // untriaged
];

describe("suggestInvitees", () => {
  it("never suggests untriaged or already-invited people", () => {
    const adj = buildAdjacency(
      people.map((p) => p.id),
      [],
    );
    const ids = suggestInvitees(people, adj, [1], today, 10).map((s) => s.id);
    expect(ids).not.toContain(6);
    expect(ids).not.toContain(1);
    expect(ids).toHaveLength(4);
  });

  it("puts overdue close people first, with a reason", () => {
    const adj = buildAdjacency(
      people.map((p) => p.id),
      [],
    );
    const [first] = suggestInvitees(people, adj, [], today);
    expect(first.id).toBe(4);
    expect(first.reasons).toContain("never seen, a good excuse to meet");
  });

  it("rewards knowing someone invited and bringing in a new circle", () => {
    const adj = buildAdjacency(
      people.map((p) => p.id),
      [{ a: 1, b: 2 }],
    );
    const out = suggestInvitees(people, adj, [1], today, 3);
    const bo = out.find((s) => s.id === 2)!;
    const cy = out.find((s) => s.id === 3)!;
    expect(bo.reasons).toContain("knows Ana");
    expect(cy.reasons).toContain("brings in Chess");
    expect(bo.reasons.some((r) => r.startsWith("brings in"))).toBe(false); // BEMACS already there
  });

  it("re-scores after each pick, so later picks see earlier ones", () => {
    const adj = buildAdjacency(
      people.map((p) => p.id),
      [{ a: 4, b: 5 }],
    );
    const out = suggestInvitees(people, adj, [], today, 5);
    expect(out[0].id).toBe(4);
    expect(out.find((s) => s.id === 5)!.reasons).toContain("knows Di");
  });

  it("names guests in reasons and skips excluded people", () => {
    const adj = buildAdjacency(
      people.map((p) => p.id),
      [
        { a: 1, b: 2 },
        { a: 1, b: 3 },
      ],
    );
    const out = suggestInvitees(people, adj, [1], today, 10, undefined, [3]);
    expect(out.find((s) => s.id === 2)!.reasons).toContain("knows Ana");
    expect(out.map((s) => s.id)).not.toContain(3);
  });

  it("respects the limit", () => {
    const adj = buildAdjacency(
      people.map((p) => p.id),
      [],
    );
    expect(suggestInvitees(people, adj, [], today, 2)).toHaveLength(2);
  });
});
