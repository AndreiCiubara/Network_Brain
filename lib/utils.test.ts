import { describe, expect, it } from "vitest";
import { searchPeople } from "./utils";

describe("searchPeople", () => {
  const people = [
    { displayName: "Alexander Karageorgiev" },
    { displayName: "Giovanni" },
    { displayName: "Gica" },
    { displayName: "Luca Marca", nickname: "Gianluca" },
    { displayName: "Stefan (Bainsa)" },
  ];
  it("ranks prefix, then word prefix, then substring", () => {
    expect(searchPeople(people, "gi").map((p) => p.displayName)).toEqual([
      "Gica",
      "Giovanni",
      "Luca Marca", // nickname starts with "gi"
      "Alexander Karageorgiev",
    ]);
    expect(searchPeople(people, "bain").map((p) => p.displayName)).toEqual(["Stefan (Bainsa)"]);
    expect(searchPeople(people, "  ")).toEqual([]);
    expect(searchPeople(people, "a", 2)).toHaveLength(2);
  });
});
