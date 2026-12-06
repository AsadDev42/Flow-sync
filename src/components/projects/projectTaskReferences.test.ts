import { beforeEach, describe, expect, it } from "vitest";
import {
  readTaskReferences, referenceKey, resolveSavedTaskReferences, resolveTaskReferenceChoices, writeTaskReference,
} from "./projectTaskReferences";

const scope = { workspaceId: "w", targetId: "target", userId: "me", viewAll: false };
const projects = [
  { id: "target", name: "Target", workspace_id: "w", created_by: "me" },
  { id: "assigned", name: "Assigned", workspace_id: "w" },
  { id: "member", name: "Shared by team", workspace_id: "w" },
  { id: "hidden", name: "Hidden", workspace_id: "w" },
  { id: "foreign", name: "Outside", workspace_id: "other", created_by: "me" },
  { id: "archived", name: "Archived", workspace_id: "w", is_archived: true, created_by: "me" },
];
const tasks = [
  { id: "mine", title: "My task", workspace_id: "w", project_id: "assigned", assignee_id: "me" },
  { id: "shared", title: "Shared task", workspace_id: "w", project_id: "member", assignee_id: "another" },
  { id: "owned", title: "Own project task", workspace_id: "w", project_id: "target" },
  { id: "hidden", title: "Hidden task", workspace_id: "w", project_id: "hidden" },
  { id: "wrong", title: "Wrong scope", workspace_id: "other", project_id: "member" },
  { id: "other", title: "Other project", workspace_id: "w", project_id: "foreign" },
  { id: "archived", title: "Task in archived project", workspace_id: "w", project_id: "archived" },
];
const members = [{ project_id: "member", user_id: "me", workspace_id: "w" }, { project_id: "hidden", user_id: "me", workspace_id: "other" }];
beforeEach(() => localStorage.clear());

describe("browser-local linked tasks", () => {
  it("offers only canonical tasks in eligible same-workspace projects", () => {
    const offered = resolveTaskReferenceChoices(projects, tasks, members, scope);
    expect(offered.map(({ href }) => href)).toEqual(["/tasks?project=assigned&task=mine", "/tasks?project=member&task=shared"]);
  });
  it("rejects an invisible target even when other projects are visible", () => {
    expect(resolveTaskReferenceChoices(projects, tasks, members, { ...scope, targetId: "hidden" })).toEqual([]);
    expect(resolveTaskReferenceChoices(projects, tasks, members, { ...scope, targetId: "foreign", viewAll: true })).toEqual([]);
    expect(resolveTaskReferenceChoices(projects, tasks, members, { ...scope, targetId: "archived", viewAll: true })).toEqual([]);
  });
  it("stores only ids by actor + target + workspace and does not duplicate", () => {
    const link = { taskId: "shared", sourceId: "member", title: "Not saved" };
    writeTaskReference(localStorage, scope, link, false);
    writeTaskReference(localStorage, scope, link, false);
    expect(readTaskReferences(localStorage, scope)).toEqual([{ taskId: "shared", sourceId: "member" }]);
    expect(localStorage.getItem(referenceKey(scope))).not.toContain(link.title);
    for (const other of [{ userId: "else" }, { targetId: "else" }, { workspaceId: "else" }]) {
      expect(readTaskReferences(localStorage, { ...scope, ...other })).toEqual([]);
    }
    expect(writeTaskReference(localStorage, scope, link, true)).toEqual([]);
  });
  it("does not show moved, deleted or no longer visible references", () => {
    const offered = resolveTaskReferenceChoices(projects, tasks, members, scope);
    expect(resolveSavedTaskReferences([{ taskId: "mine", sourceId: "formerly" }, { taskId: "hidden", sourceId: "hidden" }], offered)).toEqual([]);
    expect(resolveSavedTaskReferences([{ taskId: "shared", sourceId: "member" }], resolveTaskReferenceChoices(projects, tasks, [], scope))).toEqual([]);
  });
});
