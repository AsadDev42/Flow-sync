import { describe, expect, it } from "vitest";
import { makeMcpSnapshot } from "./mcpSnapshot";

describe("FlowSync MCP export", () => {
  it("only includes explicitly allowed fields and records in this workspace", () => {
    const scoped = { id: "proj", name: "Demo", status: "Active", workspace_id: "ws", email: "not-in-export" };
    const task = { id: "task", project_id: "proj", title: "Demo task", priority: "High", due_date: "2026-12-06", secret: "not-in-export" };
    const exportFile = makeMcpSnapshot(
      { id: "ws", name: "Sample" },
      [scoped, { ...scoped, id: "other", workspace_id: "elsewhere" }],
      [task, { ...task, id: "bad", project_id: "other" }, { ...task, id: "foreign", workspace_id: "elsewhere" }],
    );
    expect(exportFile).toEqual({
      format: "flowsync-workspace-v1", workspace: { id: "ws", name: "Sample" },
      projects: [{ id: "proj", name: "Demo", status: "Active", workspaceId: "ws" }],
      tasks: [{ id: "task", projectId: "proj", title: "Demo task", priority: "High", dueDate: "2026-12-06", status: "To Do", workspaceId: "ws" }],
    });
  });
  it("drops invalid dates and rejects invalid workspace IDs", () => {
    const projects = [{ id: "proj", workspace_id: "ws", name: "Demo" }];
    const tasks = [{ id: "task", project_id: "proj", title: "Test", due_date: "2026-02-31" }];
    expect(makeMcpSnapshot({ id: "ws", name: "Sample" }, projects, tasks).tasks[0]).not.toHaveProperty("dueDate");
    expect(() => makeMcpSnapshot({ id: "../private", name: "Other" }, [], [])).toThrow();
  });
});
