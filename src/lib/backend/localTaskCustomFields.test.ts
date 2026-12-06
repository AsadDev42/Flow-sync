import { beforeEach, describe, expect, it } from "vitest";
import { LocalQueryBuilder } from "./local";
import { localTaskCustomFields as fields } from "./localTaskCustomFields";
import { taskFieldValue } from "../taskCustomFields";

const workspaceId = "ws_flowsync_main";
const projectId = "proj_01";
const first = { workspaceId, projectId, taskId: "task_01" };
const second = { ...first, taskId: "task_02" };
const otherProject = { workspaceId, projectId: "proj_02", taskId: "task_03" };

async function setRole(role: string, status = "Active") {
  await new LocalQueryBuilder("workspace_members").update({ role, status })
    .eq("workspace_id", workspaceId).eq("user_id", "usr_asad_01");
}

describe("browser-local project custom fields", () => {
  beforeEach(() => localStorage.clear());

  it("shares definitions but stores and clears values independently, including zero", async () => {
    const firstTaskBefore = (await new LocalQueryBuilder("tasks").select("*").eq("id", first.taskId).single()).data;
    await fields.create(first, "  Estimated   hours ", "number");
    const [def] = (await fields.read(first)).definitions;
    expect(def).toMatchObject({ name: "Estimated hours", type: "number", archived: false });
    expect((await fields.read(second)).definitions).toEqual([def]);
    expect((await fields.read(otherProject)).definitions).toEqual([]);
    await fields.save(first, def.id, "0");
    await fields.save(second, def.id, " 2.5 ");
    expect((await fields.read(first)).values).toEqual({ [def.id]: 0 });
    expect((await fields.read(second)).values).toEqual({ [def.id]: 2.5 });
    await fields.save(first, def.id, " ");
    expect((await fields.read(first)).values).toEqual({});
    expect((await fields.read(second)).values).toEqual({ [def.id]: 2.5 });
    const firstTaskAfter = (await new LocalQueryBuilder("tasks").select("*").eq("id", first.taskId).single()).data;
    expect(firstTaskAfter).toEqual(firstTaskBefore);
  });

  it("renames without changing stable IDs and keeps values across archive and restore", async () => {
    await fields.create(first, "Delivery date", "date");
    const [def] = (await fields.read(second)).definitions;
    await fields.save(second, def.id, "2028-02-29");
    await fields.update(first, def.id, { name: "Customer deadline" });
    await expect(fields.create(first, " customer deadline ", "text")).rejects.toThrow("already exists");
    await fields.update(first, def.id, { archived: true });
    expect((await fields.read(second)).values).toEqual({});
    await expect(fields.save(first, def.id, "2030-01-01")).rejects.toThrow("no longer available");
    await fields.update(first, def.id, { archived: false });
    expect((await fields.read(second)).definitions[0]).toMatchObject({ id: def.id, name: "Customer deadline" });
    expect((await fields.read(second)).values).toEqual({ [def.id]: "2028-02-29" });
  });

  it("denies mismatched workspace and project targets and missing/suspended records", async () => {
    await fields.create(first, "Owner note", "text");
    await expect(fields.read({ ...first, workspaceId: "another-workspace" })).rejects.toThrow("not available");
    await expect(fields.read({ ...first, projectId: "proj_02" })).rejects.toThrow("not available");
    await expect(fields.read({ ...first, taskId: "missing" })).rejects.toThrow("not available");
    await setRole("Owner", "Suspended");
    await expect(fields.read(first)).rejects.toThrow("not available");
  });

  it("enforces project visibility and existing task editing permissions", async () => {
    await fields.create(first, "Reference", "text");
    const [def] = (await fields.read(first)).definitions;
    await setRole("Member");
    expect(await fields.read(first)).toMatchObject({ canManage: false, canEdit: true });
    await expect(fields.create(first, "No", "text")).rejects.toThrow("admin");
    await expect(fields.read(otherProject)).rejects.toThrow("not available");
    await fields.save(first, def.id, "yes");
    localStorage.setItem("oneflow_rolePermissions", JSON.stringify({ Member: { "Edit Tasks": false } }));
    await expect(fields.save(first, def.id, "no")).rejects.toThrow("permission");
    await setRole("Client");
    expect(await fields.read(first)).toMatchObject({ canManage: false, canEdit: false, values: { [def.id]: "yes" } });
    await expect(fields.save(first, def.id, "no")).rejects.toThrow("permission");
  });

  it("validates date, text and number values without accepting malformed formats", () => {
    expect(taskFieldValue("number", "-1.25")).toBe(-1.25);
    expect(taskFieldValue("text", "  ok ")).toBe("ok");
    expect(taskFieldValue("date", "")).toBeNull();
    expect(() => taskFieldValue("number", "0x2")).toThrow();
    expect(() => taskFieldValue("date", "2025-02-29")).toThrow();
    expect(() => taskFieldValue("text", "x".repeat(501))).toThrow();
  });
});
