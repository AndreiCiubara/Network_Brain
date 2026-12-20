import { describe, expect, it } from "vitest";
import { daysBetween, lastContact, nodeOpacity, status, strengthScore } from "@/core/scoring";

const today = new Date(2026, 9, 26); // 2026-10-26 local

describe("daysBetween", () => {
  it("counts whole days", () => {
    expect(daysBetween("2026-10-26", today)).toBe(0);
    expect(daysBetween("2026-10-12", today)).toBe(14);
    expect(daysBetween("2025-10-26", today)).toBe(365);
  });
});

describe("strengthScore", () => {
  it("is 0 with no interactions", () => {
    expect(strengthScore([], 1, today)).toBe(0);
  });

  it("awards full points for today's interaction", () => {
    expect(strengthScore([{ date: "2026-10-26", kind: "one_on_one" }], 2, today)).toBe(25);
    expect(strengthScore([{ date: "2026-10-26", kind: "message" }], 2, today)).toBe(4);
  });

  it("halves points after one half-life (the tier cadence)", () => {
    expect(strengthScore([{ date: "2026-10-12", kind: "one_on_one" }], 1, today)).toBeCloseTo(12.5);
    expect(strengthScore([{ date: "2026-09-26", kind: "call" }], 2, today)).toBeCloseTo(7.5);
  });

  it("sums interactions and caps at 100", () => {
    const many = Array.from({ length: 10 }, () => ({ date: "2026-10-26", kind: "one_on_one" as const }));
    expect(strengthScore(many, 1, today)).toBe(100);
    expect(
      strengthScore(
        [
          { date: "2026-10-26", kind: "group" },
          { date: "2026-10-26", kind: "event" },
        ],
        3,
        today,
      ),
    ).toBe(22);
  });

  it("uses a 90-day half-life for untriaged people", () => {
    expect(strengthScore([{ date: "2026-07-28", kind: "one_on_one" }], null, today)).toBeCloseTo(12.5);
  });

  it("does not inflate future-dated interactions", () => {
    expect(strengthScore([{ date: "2026-11-30", kind: "one_on_one" }], 1, today)).toBe(25);
  });
});

describe("status", () => {
  it("is healthy within cadence", () => {
    expect(status("2026-10-12", 1, today)).toBe("healthy"); // exactly 14 days
  });
  it("is overdue past cadence", () => {
    expect(status("2026-10-11", 1, today)).toBe("overdue"); // 15 days
  });
  it("is at_risk past 2× cadence", () => {
    expect(status("2026-09-27", 1, today)).toBe("at_risk"); // 29 days
    expect(status("2026-04-01", 3, today)).toBe("at_risk");
  });
  it("treats never-contacted tier 1–2 as at_risk, others as healthy", () => {
    expect(status(null, 1, today)).toBe("at_risk");
    expect(status(null, 2, today)).toBe("at_risk");
    expect(status(null, 3, today)).toBe("healthy");
    expect(status(null, 4, today)).toBe("healthy");
    expect(status(null, null, today)).toBe("healthy");
  });
});

describe("lastContact / nodeOpacity", () => {
  it("finds the latest date", () => {
    expect(lastContact([])).toBeNull();
    expect(
      lastContact([
        { date: "2026-01-01", kind: "call" },
        { date: "2026-03-01", kind: "call" },
        { date: "2026-02-01", kind: "call" },
      ]),
    ).toBe("2026-03-01");
  });
  it("maps score to 0.35–1", () => {
    expect(nodeOpacity(0)).toBe(0.35);
    expect(nodeOpacity(100)).toBe(1);
    expect(nodeOpacity(50)).toBeCloseTo(0.675);
  });
});
