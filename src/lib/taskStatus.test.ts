import { describe, expect, it } from "vitest";
import { isDoneTask, isOverdueTask, matchesTaskDueFilter, taskDateLocal } from "./taskStatus";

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

describe("task due-date filters", () => {
  const now = new Date(2026, 11, 6, 15, 0);
  it("uses the local day for date-only tasks", () => {
    const task = { due_date: "2026-12-06" };
    expect(matchesTaskDueFilter(task, "today", now)).toBe(true);
    expect(matchesTaskDueFilter(task, "upcoming", now)).toBe(false);
    expect(matchesTaskDueFilter(task, "overdue", now)).toBe(false);
    expect(taskDateLocal(task.due_date).getDate()).toBe(6);
  });
  it("distinguishes later and undated tasks", () => {
    expect(matchesTaskDueFilter({ due_date: "2026-12-07" }, "upcoming", now)).toBe(true);
    expect(matchesTaskDueFilter({}, "without-date", now)).toBe(true);
    expect(matchesTaskDueFilter({}, "today", now)).toBe(false);
  });
  it("excludes completed tasks from past due", () => {
    expect(matchesTaskDueFilter({ due_date: "2026-12-05", status: "In Progress" }, "overdue", now)).toBe(true);
    expect(matchesTaskDueFilter({ due_date: "2026-12-05", status: "Done" }, "overdue", now)).toBe(false);
  });
});
