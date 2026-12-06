import { describe, expect, it } from "vitest";
import { createQuickFindIndex, searchQuickFind } from "./quickFindResults";

const scope = { role: "Owner", workspaceId: "ws", userId: "u" } as const;
const projects = [
  { id: "a", name: "Aurora web", workspace_id: "ws", project_members: [{ user_id: "u" }] },
  { id: "b", name: "Aurora support", workspace_id: "ws" },
  { id: "c", name: "Aurora archived", workspace_id: "ws", is_archived: true },
  { id: "d", name: "Aurora elsewhere", workspace_id: "ws2", project_members: [{ user_id: "u" }] },
];
const tasks = [
  { id: "m", title: "Draft mobile", project_id: "a", workspace_id: "ws" },
  { id: "n", title: "Wrong scope", project_id: "a", workspace_id: "ws2" },
  { id: "o", title: "Orphan", project_id: "d", workspace_id: "ws" },
];

describe("workspace Quick find", () => {
  it("checks both workspace and parent, excludes archived, and creates exact links", () => {
    const index = createQuickFindIndex(projects, tasks, scope);
    expect(index.map((r) => r.to)).toEqual(["/projects?project=a", "/projects?project=b", "/tasks?task=m"]);
    expect(searchQuickFind(index, "AURORA mobile").items.map((row) => row.id)).toEqual(["m"]);
  });

  it("only offers linked projects for clients, no task-list entry", () => {
    const index = createQuickFindIndex(projects, tasks, { ...scope, role: "Client" });
    expect(index.map((r) => r.to)).toEqual(["/projects?project=a"]);
  });

  it("restricts a Member to projects they created, joined, or are assigned to", () => {
    const memberScope = { ...scope, role: "Member" as const };
    expect(createQuickFindIndex(projects, tasks, memberScope).map(row => row.id)).toEqual(["a", "m"]);
    expect(createQuickFindIndex(projects, [...tasks, { id: "q", title: "Assigned", project_id: "b", workspace_id: "ws", assignee_id: "u" }], memberScope).map(row => row.id)).toEqual(["a", "b", "m", "q"]);
  });

  it("includes only eligible sample file names and exact workspace links", () => {
    const files = [
      { id: "f", name: "Launch notes", workspace_id: "ws", storage_path: "workspaces/ws/files/launch.txt" },
      { id: "x", name: "Wrong workspace row", workspace_id: "ws2", storage_path: "workspaces/ws/files/other.txt" },
      { id: "y", name: "Wrong workspace storage", workspace_id: "ws", storage_path: "workspaces/ws2/files/other.txt" },
    ];
    expect(createQuickFindIndex(projects, tasks, scope, files).filter(row => row.kind === "File").map(row => row.to))
      .toEqual(["/files?file=f"]);
    expect(createQuickFindIndex(projects, tasks, { ...scope, role: "Client" }, files).some(row => row.kind === "File")).toBe(false);
  });

  it("requires a query, ranks exact first and caps the work shown", () => {
    const more = Array.from({ length: 10 }, (_, i) => ({ id: "e" + i, title: "Mobile " + i, project_id: "a" }));
    const index = createQuickFindIndex(projects, [...more, { id: "top", title: "Mobile", project_id: "a" }], scope);
    expect(searchQuickFind(index, "m").total).toBe(0);
    const result = searchQuickFind(index, "mobile");
    expect(result.total).toBe(11);
    expect(result.items).toHaveLength(6);
    expect(result.items[0].id).toBe("top");
  });
});
