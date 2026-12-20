import { describe, expect, it } from "vitest";
import { searchPeople } from "@/lib/utils";

describe("searchPeople", () => {
  const people = [
    { displayName: "Alexander Borgino" },
    { displayName: "Giovanni" },
    { displayName: "Gica" },
    { displayName: "Luca Neri", nickname: "Gianluca" },
    { displayName: "Stefan (Bainsa)" },
  ];
  it("ranks prefix, then word prefix, then substring", () => {
    expect(searchPeople(people, "gi").map((p) => p.displayName)).toEqual([
      "Gica",
      "Giovanni",
      "Luca Neri", // nickname starts with "gi"
      "Alexander Borgino",
    ]);
    expect(searchPeople(people, "bain").map((p) => p.displayName)).toEqual(["Stefan (Bainsa)"]);
    expect(searchPeople(people, "  ")).toEqual([]);
    expect(searchPeople(people, "a", 2)).toHaveLength(2);
  });
});

describe("addMinutesLocal", () => {
  it("adds minutes and rolls over midnight and month ends", async () => {
    const { addMinutesLocal } = await import("@/lib/utils");
    expect(addMinutesLocal("2026-11-01T18:00", 60)).toBe("2026-11-01T19:00");
    expect(addMinutesLocal("2026-10-31T23:30", 90)).toBe("2026-11-01T01:00");
  });
});
