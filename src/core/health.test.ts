import { describe, expect, it } from "vitest";
import {
  isoWeek,
  nextBirthday,
  overdueRatio,
  pingPriority,
  pingSuggestions,
  promotionProgress,
  reviewStreak,
  upcomingBirthdays,
} from "@/core/health";

const today = new Date(2026, 9, 26); // Monday 2026-10-26

describe("overdueRatio / pingPriority", () => {
  it("divides days since contact by the tier cadence", () => {
    expect(overdueRatio({ tier: 1, lastContact: "2026-10-12" }, today)).toBe(1);
    expect(overdueRatio({ tier: 3, lastContact: "2026-07-28" }, today)).toBe(1);
    expect(overdueRatio({ tier: 1, lastContact: null }, today)).toBe(2);
    expect(overdueRatio({ tier: null, lastContact: null }, today)).toBeNull();
  });

  it("is zero unless overdue, then weighted by tier", () => {
    expect(pingPriority({ tier: 1, lastContact: "2026-10-12" }, today)).toBe(0); // exactly on cadence
    expect(pingPriority({ tier: 1, lastContact: "2026-09-28" }, today)).toBe(8); // 2× × weight 4
    expect(pingPriority({ tier: 3, lastContact: "2026-04-29" }, today)).toBe(2); // 2× × weight 1
    expect(pingPriority({ tier: null, lastContact: null }, today)).toBe(0);
  });

  it("respects a custom cadence", () => {
    expect(pingPriority({ tier: 1, lastContact: "2026-10-12" }, today, { 1: 7, 2: 30, 3: 90, 4: 60 })).toBe(8);
  });
});

describe("pingSuggestions", () => {
  it("returns the top n overdue people by priority", () => {
    const people = [
      { displayName: "Fresh", tier: 1 as const, lastContact: "2026-10-25" },
      { displayName: "Acquaintance", tier: 3 as const, lastContact: "2026-04-29" }, // 2
      { displayName: "Close never", tier: 1 as const, lastContact: null }, // 8
      { displayName: "Friend late", tier: 2 as const, lastContact: "2026-08-27" }, // 2 × 3 = 6
      { displayName: "Potential", tier: 4 as const, lastContact: "2026-07-28" }, // 1.5 × 2 = 3
      { displayName: "Untriaged", tier: null, lastContact: null },
    ];
    expect(pingSuggestions(people, today).map((p) => p.displayName)).toEqual([
      "Close never",
      "Friend late",
      "Potential",
    ]);
    expect(pingSuggestions(people, today, 10)).toHaveLength(4);
  });
});

describe("promotionProgress", () => {
  it("targets the next tier up and scales by the ready score", () => {
    expect(promotionProgress({ tier: 2, score: 30 })).toEqual({ target: 1, progress: 0.5 });
    expect(promotionProgress({ tier: 4, score: 80 })).toEqual({ target: 2, progress: 1 });
    expect(promotionProgress({ tier: 3, score: 10 })).toEqual({ target: 2, progress: 0.25 });
    expect(promotionProgress({ tier: 1, score: 90 }).target).toBeNull();
    expect(promotionProgress({ tier: null, score: 0 }).target).toBeNull();
  });
});

describe("birthdays", () => {
  it("finds the next occurrence and age", () => {
    expect(nextBirthday("2003-10-26", today)).toEqual({ date: "2026-10-26", daysUntil: 0, turning: 23 });
    expect(nextBirthday("2003-11-02", today)).toEqual({ date: "2026-11-02", daysUntil: 7, turning: 23 });
    expect(nextBirthday("2003-10-25", today)).toMatchObject({ date: "2027-10-25", turning: 24 });
  });

  it("handles Feb 29 and placeholder years", () => {
    expect(nextBirthday("2004-02-29", new Date(2027, 0, 1)).date).toBe("2027-02-28");
    expect(nextBirthday("2004-02-29", new Date(2028, 0, 1)).date).toBe("2028-02-29");
    expect(nextBirthday("1900-12-01", today).turning).toBeNull();
  });

  it("lists birthdays within the window, soonest first", () => {
    const people = [
      { name: "a", birthday: "2000-11-09" }, // 14 days
      { name: "b", birthday: "2000-10-27" }, // 1 day
      { name: "c", birthday: "2000-11-10" }, // 15 days
      { name: "d", birthday: null },
    ];
    expect(upcomingBirthdays(people, today).map((p) => p.name)).toEqual(["b", "a"]);
  });

  it("wraps around the new year", () => {
    expect(upcomingBirthdays([{ birthday: "2000-01-03" }], new Date(2026, 11, 28))[0]).toMatchObject({
      date: "2027-01-03",
      daysUntil: 6,
    });
  });
});

describe("isoWeek / reviewStreak", () => {
  it("computes ISO weeks, including year boundaries", () => {
    expect(isoWeek(today)).toBe("2026-W44");
    expect(isoWeek(new Date(2026, 10, 1))).toBe("2026-W44"); // Sunday, same week
    expect(isoWeek(new Date(2027, 0, 1))).toBe("2026-W53"); // Friday belongs to 2026's last week
    expect(isoWeek(new Date(2024, 11, 30))).toBe("2025-W01");
  });

  it("counts consecutive weeks, tolerating an unfinished current week", () => {
    expect(reviewStreak([], today)).toBe(0);
    expect(reviewStreak(["2026-W44", "2026-W43", "2026-W42"], today)).toBe(3);
    expect(reviewStreak(["2026-W43", "2026-W42"], today)).toBe(2); // this week not done yet
    expect(reviewStreak(["2026-W44", "2026-W42"], today)).toBe(1); // gap at W43
    expect(reviewStreak(["2026-W41"], today)).toBe(0); // lapsed
  });
});
