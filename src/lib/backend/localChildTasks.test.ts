import { beforeEach, describe, expect, it, vi } from "vitest";
import { LocalQueryBuilder, localChildTasks, subscribeLocalBus } from "./local";

const key = "flowsync_local_db_v1";
const scope = { workspaceId: "ws", projectId: "project", taskId: "parent" };
const actor = "usr_asad_01";
const person = (user_id: string, role = "Member", status = "Active") => ({ workspace_id: "ws", user_id, role, status });
const projectPerson = (user_id: string) => ({ project_id: "project", workspace_id: "ws", user_id });
const task = (id: string, fields = {}) => ({ id, workspace_id: "ws", project_id: "project", title: id, ...fields });
const data = () => JSON.parse(localStorage.getItem(key)!);
const replace = (fn: (db: ReturnType<typeof data>) => void) => {
  const db = data();
  fn(db);
  localStorage.setItem(key, JSON.stringify(db));
};

beforeEach(() => {
  sessionStorage.clear();
  localStorage.setItem(key, JSON.stringify({
    projects: [{ id: "project", workspace_id: "ws", created_by: actor }],
    tasks: [task("parent")],
    workspace_members: [person(actor, "Owner"), person("member"), person("suspended", "Member", "Suspended"),
      person("client", "Client"), person("outsider"), person("duplicate"), person("duplicate")],
    project_members: ["member", "suspended", "client", "duplicate"].map(projectPerson),
    profiles: [{ id: "member", name: "Available member" }],
    subtasks: [{ id: "legacy-step", task_id: "parent", title: "Original step" }],
  }));
});

describe("browser-local child tasks (not Steps)", () => {
  it("adds a normal, independently assigned task in the exact scope and keeps Steps untouched", () => {
    const child = localChildTasks.create(scope, "  QA this  ", "member");
    expect(child).toMatchObject({ title: "QA this", parent_task_id: "parent", project_id: "project",
      workspace_id: "ws", status: "To Do", assignee_id: "member" });
    expect(localChildTasks.read(scope)).toMatchObject({ canAdd: true, children: [{ id: child.id }] });
    const childScope = { ...scope, taskId: child.id };
    expect(localChildTasks.read(childScope)).toMatchObject({ canAdd: false, parent: { id: "parent" }, children: [] });
    expect(() => localChildTasks.create(childScope, "No nesting", null)).toThrow("top-level");
    expect(data().subtasks).toEqual([{ id: "legacy-step", task_id: "parent", title: "Original step" }]);
  });

  it("denies unrelated, duplicate, suspended and Client assignees as well as cross-scope links", () => {
    for (const id of ["suspended", "client", "outsider", "duplicate"]) {
      expect(() => localChildTasks.create(scope, "Forbidden assignment", id)).toThrow("active member");
    }
    replace(db => db.tasks.push(task("wrong-workspace", { workspace_id: "other", parent_task_id: "parent" }),
      task("wrong-project", { project_id: "other", parent_task_id: "parent" }),
      task("parent", { id: "loop", parent_task_id: "loop" })));
    expect(localChildTasks.read(scope).children).toEqual([]);
    expect(localChildTasks.read({ ...scope, taskId: "loop" }).parent).toBeNull();
    expect(() => localChildTasks.read({ ...scope, workspaceId: "other" })).toThrow("not available");
    sessionStorage.setItem("flowsync.demo.role.ws", "Client");
    expect(() => localChildTasks.create(scope, "Forbidden", null)).toThrow("not available");
  });

  it("will not silently report that a quota-blocked child was created", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeLocalBus(listener);
    const save = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
    try { expect(() => localChildTasks.create(scope, "Not saved", null)).toThrow("full"); }
    finally { save.mockRestore(); unsubscribe(); }
    expect(listener).not.toHaveBeenCalled();
    expect(localChildTasks.read(scope).children).toEqual([]);
  });

  it("guards relation changes and invalid reassignment in standard task updates", async () => {
    const child = localChildTasks.create(scope, "Original child", "member");
    expect((await new LocalQueryBuilder("tasks").update({ project_id: "other" }).eq("id", child.id)).error?.message).toContain("parent project");
    expect((await new LocalQueryBuilder("tasks").update({ project_id: "other" }).eq("id", "parent")).error?.message).toContain("parent project");
    expect((await new LocalQueryBuilder("tasks").update({ assignee_id: "outsider" }).eq("id", child.id)).error?.message).toContain("active member");
    expect((await new LocalQueryBuilder("tasks").update({ status: "Done" }).eq("id", child.id)).error).toBeNull();
    expect(localChildTasks.read(scope).children[0].status).toBe("Done");
  });
});
