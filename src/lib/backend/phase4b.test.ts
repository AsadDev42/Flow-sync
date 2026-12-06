import { describe, it, expect, beforeEach, vi } from "vitest";
import { LocalQueryBuilder } from "./local";
import { DEMO_USER } from "./localData";
import { db, computeProjectProgress } from "../db";

/**
 * Phase 4b backend tests (LOCAL demo backend): kanban columns (defaults,
 * CRUD), tasks with tags/column_id/workspace_id + move, project progress
 * math, project members, and task attachments — all through src/lib/db.ts
 * where the contract lives, with LocalQueryBuilder used for assertions.
 * Each test uses a unique workspace id so the shared local store (reseeded
 * on localStorage.clear()) cannot leak rows between tests.
 */

const ME = DEMO_USER.id; // usr_asad_01
const SARAH = "usr_sarah_02";

let seq = 0;
function uniq(prefix: string) {
  seq += 1;
  return `${prefix}_${Date.now().toString(36)}_${seq}`;
}

async function rows(table: string, col: string, val: any) {
  const { data } = await new LocalQueryBuilder(table).select("*").eq(col, val);
  return data as any[];
}

async function makeProject(workspaceId: string) {
  return db.projects.create({ workspace_id: workspaceId, name: `Project ${workspaceId}`, created_by: ME });
}

describe("Phase 4b — kanban columns", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("(a) ensureDefaults creates the 4 defaults once; a second call returns the same 4", async () => {
    const ws = uniq("ws_cols");
    const project = await makeProject(ws);

    const first = await db.kanbanColumns.ensureDefaults(project.id, ws);
    expect(first).toHaveLength(4);
    expect(first.map((c: any) => c.name)).toEqual(["To Do", "In Progress", "In Review", "Done"]);
    expect(first.map((c: any) => c.status_key)).toEqual(["To Do", "In Progress", "In Review", "Done"]);
    expect(first.map((c: any) => c.position)).toEqual([0, 1, 2, 3]);
    for (const col of first) {
      expect(col.project_id).toBe(project.id);
      expect(col.workspace_id).toBe(ws);
    }

    const second = await db.kanbanColumns.ensureDefaults(project.id, ws);
    expect(second).toHaveLength(4);
    expect(second.map((c: any) => c.id)).toEqual(first.map((c: any) => c.id));

    const stored = await rows("kanban_columns", "project_id", project.id);
    expect(stored).toHaveLength(4);
  });

  it("(b) column create/update/delete round-trip; updating a missing column throws", async () => {
    const ws = uniq("ws_colcrud");
    const project = await makeProject(ws);

    const created = await db.kanbanColumns.create({
      project_id: project.id,
      workspace_id: ws,
      name: "QA",
      status_key: "QA",
      position: 4,
      color: "#f59e0b",
    });
    expect(created.id).toBeTruthy();
    expect(created.color).toBe("#f59e0b");

    const updated = await db.kanbanColumns.update(created.id, { name: "QA Review", position: 5 });
    expect(updated.name).toBe("QA Review");
    expect(updated.position).toBe(5);

    let list = await db.kanbanColumns.list(project.id);
    expect(list.some((c: any) => c.id === created.id && c.name === "QA Review")).toBe(true);

    await expect(db.kanbanColumns.update("no-such-column", { name: "x" })).rejects.toThrow();

    await db.kanbanColumns.delete(created.id);
    list = await db.kanbanColumns.list(project.id);
    expect(list.some((c: any) => c.id === created.id)).toBe(false);
  });
});

describe("Phase 4b — tasks", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("(c) task CRUD persists tags + column_id + workspace_id; move updates status/column_id/position", async () => {
    const ws = uniq("ws_tasks");
    const project = await makeProject(ws);
    const columns = await db.kanbanColumns.ensureDefaults(project.id, ws);
    const todo = columns[0];
    const inProgress = columns[1];

    const task = await db.tasks.create({
      project_id: project.id,
      workspace_id: ws,
      column_id: todo.id,
      title: "Ship kanban",
      status: "To Do",
      position: 0,
      tags: ["bug", "ui"],
      created_by: ME,
    });
    expect(task.id).toBeTruthy();
    expect(task.tags).toEqual(["bug", "ui"]);
    expect(task.column_id).toBe(todo.id);
    expect(task.workspace_id).toBe(ws);

    const renamed = await db.tasks.update(task.id, { title: "Ship kanban board" });
    expect(renamed.title).toBe("Ship kanban board");

    const moved = await db.tasks.move(task.id, {
      column_id: inProgress.id,
      status: "In Progress",
      position: 7,
    });
    expect(moved.column_id).toBe(inProgress.id);
    expect(moved.status).toBe("In Progress");
    expect(moved.position).toBe(7);

    const list = await db.tasks.list(project.id);
    const stored = list.find((t: any) => t.id === task.id);
    expect(stored).toBeTruthy();
    expect(stored.column_id).toBe(inProgress.id);
    expect(stored.status).toBe("In Progress");
    expect(stored.position).toBe(7);
    expect(stored.tags).toEqual(["bug", "ui"]);

    const completed = await db.tasks.update(task.id, { status: "Done" });
    expect(completed.column_id).toBe(columns[3].id);
    expect(completed.status).toBe("Done");

    const reopened = await db.tasks.update(task.id, { status: "To Do" });
    expect(reopened.column_id).toBe(todo.id);
    expect(reopened.status).toBe("To Do");

    await db.tasks.delete(task.id);
    const afterDelete = await db.tasks.list(project.id);
    expect(afterDelete.some((t: any) => t.id === task.id)).toBe(false);
  });

  it("remaps a project-only transfer without changing the task status", async () => {
    const ws = uniq("ws_task_transfer");
    const source = await makeProject(ws);
    const destination = await makeProject(ws);
    const sourceColumns = await db.kanbanColumns.ensureDefaults(source.id, ws);
    const targetColumns = await db.kanbanColumns.ensureDefaults(destination.id, ws);
    const task = await db.tasks.create({
      project_id: source.id, workspace_id: ws, title: "Handoff notes",
      status: "In Review", column_id: sourceColumns[2].id,
    });
    const moved = await db.tasks.update(task.id, { project_id: destination.id });
    expect(moved).toMatchObject({ project_id: destination.id, status: "In Review", column_id: targetColumns[2].id });
    expect((await db.tasks.list(source.id)).some((row: any) => row.id === task.id)).toBe(false);
    expect((await db.tasks.list(destination.id)).find((row: any) => row.id === task.id)).toMatchObject({
      column_id: targetColumns[2].id, status: "In Review",
    });
  });

  it("clears an unmatched placement and reconciles a repeated status after its column exists", async () => {
    const ws = uniq("ws_task_custom_stage");
    const project = await makeProject(ws);
    const columns = await db.kanbanColumns.ensureDefaults(project.id, ws);
    const task = await db.tasks.create({
      project_id: project.id, workspace_id: ws, title: "Prepare approval notes",
      status: "To Do", column_id: columns[0].id,
    });
    const changed = await db.tasks.update(task.id, { status: "Customer check" });
    expect(changed).toMatchObject({ status: "Customer check", column_id: null });
    const custom = await db.kanbanColumns.create({
      project_id: project.id, workspace_id: ws, name: "Client Review", status_key: "Customer check", position: 4,
    });
    const retried = await db.tasks.update(task.id, { status: "Customer check" });
    expect(retried).toMatchObject({ status: "Customer check", column_id: custom.id });
    const again = await db.tasks.update(task.id, { status: "Customer check" });
    expect(again).toMatchObject({ status: "Customer check", column_id: custom.id });
  });

  it("surfaces a project lookup failure instead of an empty workspace task list", async () => {
    const failure = new Error("Could not read projects");
    const mock = vi.spyOn(db.client, "from").mockReturnValueOnce({
      select: () => ({ eq: async () => ({ data: null, error: failure }) }),
    });
    try {
      await expect(db.tasks.listWorkspaceTasks("demo-workspace")).rejects.toBe(failure);
      expect(mock).toHaveBeenCalledWith("projects");
    } finally {
      mock.mockRestore();
    }
  });

});

describe("Phase 4b — project progress", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("(d) computeProjectProgress: empty list is 0%, 'Done' matching is case-insensitive", () => {
    expect(computeProjectProgress([])).toEqual({ total: 0, done: 0, percent: 0 });
    expect(
      computeProjectProgress([
        { status: "Done" },
        { status: "done" },
        { status: "To Do" },
        { status: "In Progress" },
      ])
    ).toEqual({ total: 4, done: 2, percent: 50 });
    expect(computeProjectProgress([{ status: "DONE" }, { status: "Done" }])).toEqual({
      total: 2,
      done: 2,
      percent: 100,
    });
    expect(computeProjectProgress([{ status: undefined }, {}])).toEqual({
      total: 2,
      done: 0,
      percent: 0,
    });
  });

  it("(d2) projects.progress aggregates per project in the workspace", async () => {
    const ws = uniq("ws_progress");
    const p1 = await makeProject(ws);
    const p2 = await makeProject(ws);

    await db.tasks.create({ project_id: p1.id, workspace_id: ws, title: "t1", status: "Done" });
    await db.tasks.create({ project_id: p1.id, workspace_id: ws, title: "t2", status: "done" });
    await db.tasks.create({ project_id: p1.id, workspace_id: ws, title: "t3", status: "To Do" });
    await db.tasks.create({ project_id: p2.id, workspace_id: ws, title: "t4", status: "In Review" });

    const progress = await db.projects.progress(ws);
    expect(progress[p1.id]).toEqual({ total: 3, done: 2, percent: 67 });
    expect(progress[p2.id]).toEqual({ total: 1, done: 0, percent: 0 });

    expect(await db.projects.progress(uniq("ws_empty"))).toEqual({});
  });
});

describe("Phase 4b — project members", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("(e) members add/list/remove round-trip", async () => {
    const ws = uniq("ws_members");
    const project = await makeProject(ws);

    await db.projects.members.add(project.id, SARAH, ws);

    const list = await db.projects.members.list(project.id);
    const row = list.find((m: any) => m.user_id === SARAH);
    expect(row).toBeTruthy();
    expect(row.project_id).toBe(project.id);
    expect(row.workspace_id).toBe(ws);

    await db.projects.members.remove(row.id);
    const after = await db.projects.members.list(project.id);
    expect(after.some((m: any) => m.id === row.id)).toBe(false);
  });
});

describe("Phase 4b — task attachments", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("(f) attachment create/list/delete round-trip", async () => {
    const ws = uniq("ws_attach");
    const project = await makeProject(ws);
    const task = await db.tasks.create({
      project_id: project.id,
      workspace_id: ws,
      title: "Task with files",
      status: "To Do",
    });

    const first = await db.taskAttachments.create({
      task_id: task.id,
      workspace_id: ws,
      file_name: "spec.pdf",
      file_url: "https://example.com/spec.pdf",
      file_size: 12345,
      file_type: "application/pdf",
      uploaded_by: ME,
    });
    const second = await db.taskAttachments.create({
      task_id: task.id,
      workspace_id: ws,
      file_name: "mock.png",
      file_size: 999,
      file_type: "image/png",
      uploaded_by: SARAH,
    });
    expect(first.id).toBeTruthy();
    expect(first.file_name).toBe("spec.pdf");
    expect(second.id).toBeTruthy();

    const list = await db.taskAttachments.list(task.id);
    expect(list.map((a: any) => a.id)).toEqual([first.id, second.id]);
    expect(list[0].file_size).toBe(12345);
    expect(list[0].uploaded_by).toBe(ME);

    await db.taskAttachments.delete(first.id);
    const after = await db.taskAttachments.list(task.id);
    expect(after.map((a: any) => a.id)).toEqual([second.id]);
  });
});
