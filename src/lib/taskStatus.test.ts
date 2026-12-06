import { describe, expect, it } from "vitest";
import { isDoneTask, isOverdueTask } from "./taskStatus";

describe("shared task status", () => {
  const now = new Date(2026, 11, 6, 14);
  it("keeps date-only tasks due today until the end of the day", () => {
    expect(isOverdueTask({ due_date: "2026-12-06", status: "To Do" }, now)).toBe(false);
    expect(isOverdueTask({ due_date: "2026-12-05", status: "In Review" }, now)).toBe(true);
  });
  it("excludes both current and legacy completion statuses", () => {
    for (const status of ["Done", "Completed"]) {
      expect(isDoneTask({ status })).toBe(true);
      expect(isOverdueTask({ due_date: "2026-12-05", status }, now)).toBe(false);
    }
  });
  it("ignores missing and invalid dates", () => {
    expect(isOverdueTask({}, now)).toBe(false);
    expect(isOverdueTask({ due_date: "not-a-date" }, now)).toBe(false);
  });
});
