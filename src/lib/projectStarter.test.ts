import { describe, expect, it } from "vitest";
import { allowsDefaultProjectCreation } from "./projectAccess";
import { parseProjectStarterTasks } from "./projectStarter";

describe("project starter task titles", () => {
  it("allows a truly blank project and preserves the entered task order", () => {
    expect(parseProjectStarterTasks(" \r\n ")).toEqual({ titles: [], error: null });
    expect(parseProjectStarterTasks(" First\r\n\r\n  Next \nFinal ")).toEqual({
      titles: ["First", "Next", "Final"], error: null,
    });
  });

  it("rejects duplicates, long titles and too many titles without silently dropping them", () => {
    expect(parseProjectStarterTasks("Review\n review ").error).toMatch(/different title/);
    expect(parseProjectStarterTasks("a".repeat(121)).error).toMatch(/120 characters/);
    expect(parseProjectStarterTasks(Array.from({ length: 13 }, (_, i) => `Step ${i}`).join("\n")).error).toMatch(/up to 12/);
  });
});

it("does not equate Team Lead editing, Member task editing or Client participation with project creation", () => {
  expect(["Super Admin", "Owner", "Admin", "Manager", "Team Lead", "Member", "Client"]
    .map(allowsDefaultProjectCreation)).toEqual([true, true, true, true, false, false, false]);
});
