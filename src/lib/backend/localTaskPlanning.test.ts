import { beforeEach, describe, expect, it, vi } from "vitest";
import { LocalQueryBuilder, saveLocalTaskPlanning } from "./local";
import { formatTaskEstimate, parseTaskEstimate, taskDate, validateTaskDates } from "../taskPlanning";

const db = "flowsync_local_db_v1";
const target = { workspaceId: "ws", projectId: "p", taskId: "t" };
const rows = () => JSON.parse(localStorage.getItem(db)!);
const updateDue = (due_date: string | null) => new LocalQueryBuilder("tasks").update({ due_date }).eq("id", "t");

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem(db, JSON.stringify({
    workspaces: [{ id: "ws" }],
    projects: [{ id: "p", workspace_id: "ws" }],
    workspace_members: [{ workspace_id: "ws", user_id: "usr_asad_01", role: "Owner", status: "Active" }],
    tasks: [{ id: "t", project_id: "p", due_date: "2026-12-20T00:00:00Z" }, { id: "other", project_id: "p" }],
  }));
});

describe("Task planning validation", () => {
  it("validates real dates, the UTC due-day boundary and unset dates", () => {
    expect(taskDate("2026-02-29")).toBeNull();
    expect(() => validateTaskDates("2026-12-20", "2026-12-20T08:00:00Z")).not.toThrow();
    expect(() => validateTaskDates("2026-12-21", "2026-12-20")).toThrow("before the due date");
    expect(() => validateTaskDates("2026-12-21", null)).not.toThrow();
  });

  it("uses positive whole minutes and formats hours", () => {
    expect(parseTaskEstimate("")).toBeNull();
    expect(parseTaskEstimate("90")).toBe(90);
    expect(formatTaskEstimate(90)).toBe("1 h 30 min");
    for (const invalid of ["0", "-1", "1.5", "9e2", "600001"]) expect(() => parseTaskEstimate(invalid)).toThrow();
  });
});

describe("Local task planning writes", () => {
  it("persists exactly to the selected task, permits clear, and blocks edits to an invalid earlier due date", async () => {
    saveLocalTaskPlanning(target, "2026-12-15", "90");
    expect(rows().tasks[0]).toMatchObject({ planned_start_date: "2026-12-15", estimate_minutes: 90 });
    expect(rows().tasks[1]).not.toHaveProperty("estimate_minutes");
    expect((await updateDue("2026-12-14")).error.message).toContain("before the due date");
    expect(rows().tasks[0].due_date).toBe("2026-12-20T00:00:00Z");
    expect((await updateDue("2026-12-15")).error).toBeNull();
    saveLocalTaskPlanning(target, null, "");
    expect(rows().tasks[0]).toMatchObject({ planned_start_date: null, estimate_minutes: null });
  });

  it("rejects mismatched workspace/task, denied roles and inaccessible Member preview", () => {
    expect(() => saveLocalTaskPlanning({ ...target, workspaceId: "other" }, null, "90")).toThrow("not available");
    sessionStorage.setItem("flowsync.demo.role.ws", "Client");
    expect(() => saveLocalTaskPlanning(target, null, "90")).toThrow("permission");
    sessionStorage.setItem("flowsync.demo.role.ws", "Member");
    expect(() => saveLocalTaskPlanning(target, null, "90")).toThrow("permission");
    const state = rows();
    state.tasks[0].assignee_id = "usr_asad_01";
    localStorage.setItem(db, JSON.stringify(state));
    expect(() => saveLocalTaskPlanning(target, null, "90")).not.toThrow();
    localStorage.setItem("oneflow_rolePermissions", JSON.stringify({ Member: { "Edit Tasks": false } }));
    expect(() => saveLocalTaskPlanning(target, null, "90")).toThrow("permission");
  });

  it("does not succeed on rejected storage writes", () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => { throw new Error("storage full"); });
    try { expect(() => saveLocalTaskPlanning(target, null, "90")).toThrow("storage full"); }
    finally { spy.mockRestore(); }
    expect(rows().tasks[0]).not.toHaveProperty("estimate_minutes");
  });
});
