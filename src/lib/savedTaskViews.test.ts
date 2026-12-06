import { describe, expect, it } from "vitest";
import { readTaskViews, taskViewAvailability, taskViewFilters, taskViewKey, taskViewNameError, taskViewParams } from "./savedTaskViews";

describe("personal task views", () => {
  const filters = taskViewFilters({
    scope: "review", due: "today", layout: "grid", project: "p1", assignee: "unassigned",
    status: "In Review", priority: "High", sort: "newest",
  });
  const view = { ...filters, id: "v1", name: "Urgent review" };
  it("restores exact supported state and uses distinct workspace and user keys", () => {
    expect(readTaskViews(JSON.stringify([view]))).toEqual([view]);
    expect(taskViewKey("a:b", "c")).not.toBe(taskViewKey("a", "b:c"));
    expect(taskViewKey("a", "b")).not.toBe(taskViewKey("a", "c"));
  });
  it("removes obsolete dialog parameters and prevents missing project/assignee filters", () => {
    expect(taskViewParams(new URLSearchParams("task=old&new=1"), filters).toString()).toBe("scope=review&due=today&project=p1&view=grid");
    expect(taskViewAvailability(view, new Set(), new Set())).toMatch(/project/);
    expect(taskViewAvailability({ ...view, assignee: "former-member" }, new Set(["p1"]), new Set())).toMatch(/assignee/);
    expect(taskViewAvailability(view, new Set(["p1"]), new Set())).toBeNull();
  });
  it("rejects duplicate names and handles invalid imported filters without saving unsupported fields", () => {
    expect(taskViewNameError(" urgent REVIEW ", [view])).toMatch(/already/);
    expect(taskViewNameError("Urgent review", [view], "v1")).toBeNull();
    expect(taskViewNameError(" ", [view])).toMatch(/characters/);
    expect(readTaskViews(JSON.stringify([{ ...view, layout: "other", scope: "other", search: "not saved" }]))[0])
      .toEqual({ ...view, layout: "list", scope: "all" });
  });
});
