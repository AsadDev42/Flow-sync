import { describe, expect, it } from "vitest";
import { dashboardProjectProgress, openAssignmentsByMember, projectsNeedingAttention } from "./dashboardItems";

describe("dashboard data with actionable labels", () => {
  it("only calls out actual blockers and preserves date-only deadlines until the day ends", () => {
    const output = projectsNeedingAttention([
      { id: "held", status: "On Hold" },
      { id: "late", status: "Active", due_date: "2030-04-12" },
      { id: "today", status: "Active", due_date: "2030-04-13" },
      { id: "none", status: "Active" },
      { id: "done", status: "Completed", due_date: "2030-04-12" },
      { id: "archived", status: "On Hold", is_archived: true },
    ], new Date(2030, 3, 13, 9));
    expect(output.map(({ project, reason }) => [project.id, reason]))
      .toEqual([["late", "Past due"], ["held", "On hold"]]);
  });

  it("reports open assignments, not guessed team capacity", () => {
    expect([...openAssignmentsByMember([
      { assignee_id: "a", status: "Done" },
      { assignee_id: "a", status: "Completed" },
      { assignee_id: "a", status: "In Review" },
      { assignee_id: "a", status: "To Do", is_archived: true },
      { assignee_id: "b", status: "In Progress" },
      { assignee_id: "b", status: "To Do" },
      { assignee_id: null, status: "To Do" },
    ])]).toEqual([["a", 1], ["b", 2]]);
  });
});

it("uses done tasks from the exact project and ignores archived and unrelated rows", () => {
  expect([...dashboardProjectProgress(["atlas", "empty"], [
    { project_id: "atlas", status: "DONE" },
    { project_id: "atlas", status: "In progress" },
    { project_id: "atlas", status: "To do" },
    { project_id: "atlas", status: "Done", is_archived: true },
    { project_id: "other", status: "Done" },
    { status: "Done" },
  ])]).toEqual([
    ["atlas", { done: 1, total: 3, percent: 33 }],
    ["empty", { done: 0, total: 0, percent: 0 }],
  ]);
});
