import { describe, expect, it } from "vitest";
import { buildAdjacency } from "./graph";
import { connectors, genderMixByCircle, overallMix, weeklyExposure } from "./social";

const chess = { id: 1, name: "Chess" };
const bemacs = { id: 2, name: "BEMACS" };
const choir = { id: 3, name: "Choir" };

describe("genderMixByCircle", () => {
  const members = [
    { id: 1, gender: "m" as const, circles: [chess, bemacs] },
    { id: 2, gender: "m" as const, circles: [chess] },
    { id: 3, gender: "m" as const, circles: [bemacs] },
    { id: 4, gender: "f" as const, circles: [bemacs] },
    { id: 5, gender: "f" as const, circles: [choir] },
    { id: 6, gender: "m" as const, circles: [choir] },
    { id: 7, gender: null, circles: [choir] },
    { id: 8, gender: "f" as const, circles: [{ id: 9, name: "Solo" }] }, // single-member circle: skipped
  ];

  it("counts per circle and flags mixed circles I spend little time in", () => {
    const recent = new Map([
      [1, 6],
      [2, 4],
      [3, 3],
      [4, 1],
    ]); // lots of chess/BEMACS time, no choir time
    const out = genderMixByCircle(members, recent);
    expect(out.map((r) => r.name)).toEqual(["Choir", "BEMACS", "Chess"]); // highlighted first
    const choirRow = out[0];
    expect(choirRow).toMatchObject({ m: 1, f: 1, unknown: 1, total: 3, womenShare: 0.5, recentPerMember: 0 });
    expect(choirRow.highlight).toBe("Mixed circle you haven't spent time with lately");
    const bemacsRow = out.find((r) => r.name === "BEMACS")!;
    expect(bemacsRow.womenShare).toBeCloseTo(1 / 3); // below the mixed threshold
    expect(bemacsRow.highlight).toBeNull();
    expect(out.find((r) => r.name === "Chess")!.womenShare).toBe(0);
  });

  it("doesn't guess a share when fewer than 2 genders are known", () => {
    const out = genderMixByCircle(
      [
        { id: 1, gender: "f", circles: [chess] },
        { id: 2, gender: null, circles: [chess] },
      ],
      new Map(),
    );
    expect(out[0]).toMatchObject({ womenShare: null, highlight: null });
  });

  it("totals the network", () => {
    expect(overallMix(members)).toEqual({ m: 4, f: 3, other: 0, unknown: 1 });
  });
});

describe("connectors", () => {
  it("ranks reach (links, bridging, circles) and never takes gender as input", () => {
    // 3 bridges two triangles; 5 is in three circles but has no links
    const adj = buildAdjacency([1, 2, 3, 4, 5, 6, 7], [
      { a: 1, b: 2 },
      { a: 2, b: 3 },
      { a: 1, b: 3 },
      { a: 3, b: 4 },
      { a: 4, b: 6 },
      { a: 4, b: 7 },
      { a: 6, b: 7 },
    ]);
    const people = [1, 2, 3, 4, 6, 7].map((id) => ({ id, displayName: `P${id}`, circles: [chess] }));
    people.push({ id: 5, displayName: "P5", circles: [chess, bemacs, choir] });
    const out = connectors(people, adj, 3);
    expect(out.map((c) => c.id)).toEqual([3, 4, 1]);
    expect(out[0].reasons).toContain("links separate groups");
    const withLoner = connectors(people, adj, 10);
    expect(withLoner.find((c) => c.id === 5)!.reasons).toEqual(["in Chess, BEMACS, Choir"]);
  });
});

describe("weeklyExposure", () => {
  it("counts events, first meetings and logged conversations per week", () => {
    const out = weeklyExposure(
      [
        { date: "2026-10-19", kind: "event", personIds: [1, 2] }, // W43: event; 1 and 2 met
        { date: "2026-10-21", kind: "one_on_one", personIds: [1] }, // not new
        { date: "2026-10-26", kind: "group", personIds: [1, 3] }, // W44: 3 met
        { date: "2026-08-01", kind: "message", personIds: [4] }, // outside the window
      ],
      ["2026-10-20", "2026-10-26", "2026-10-27"],
      ["2026-W43", "2026-W44"],
    );
    expect(out).toEqual([
      { week: "2026-W43", events: 1, newPeople: 2, conversations: 1 },
      { week: "2026-W44", events: 0, newPeople: 1, conversations: 2 },
    ]);
  });
});

describe("periodExposure", () => {
  it("totals a date range", async () => {
    const { periodExposure } = await import("./social");
    const out = periodExposure(
      [
        { date: "2026-09-30", kind: "event", personIds: [1] },
        { date: "2026-10-05", kind: "event", personIds: [1, 2] },
        { date: "2026-10-20", kind: "group", personIds: [3] },
      ],
      ["2026-10-01", "2026-11-01"],
      "2026-10-01",
      "2026-10-31",
    );
    expect(out).toEqual({ events: 1, newPeople: 2, conversations: 1 });
  });
});
