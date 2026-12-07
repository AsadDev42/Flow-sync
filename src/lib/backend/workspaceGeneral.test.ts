import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocalQueryBuilder, localAuth, readLocalWorkspaceSettings, saveLocalWorkspaceGeneral } from "./local";

const key = "flowsync_local_db_v1";
const workspaceId = "ws_flowsync_main";
const values = { name: "Fictional workspace", brandColor: "bg-emerald-500", accentColor: "bg-blue-100", color: "bg-emerald-500 text-white" };

describe("durable demo General settings", () => {
  let actor: string;
  beforeEach(async () => {
    localStorage.clear();
    await new LocalQueryBuilder("workspaces").select("*");
    const { data: { user } } = await localAuth.getUser();
    actor = user.id;
  });
  afterEach(() => vi.restoreAllMocks());

  it("writes the name and palette together and consolidates old rows without touching other workspaces", async () => {
    await new LocalQueryBuilder("workspace_settings").insert([
      { workspace_id: workspaceId, settings: { logoUrl: "demo-logo.svg", brandColor: "bg-purple-500" } },
      { workspace_id: workspaceId, settings: { appearance: { density: "Compact" } } },
      { workspace_id: "ws_unrelated", settings: { extra: "unmodified" } },
    ]);
    saveLocalWorkspaceGeneral(workspaceId, actor, values);
    const workspace = await new LocalQueryBuilder("workspaces").select("*").eq("id", workspaceId).single();
    const settings = await new LocalQueryBuilder("workspace_settings").select("*").eq("workspace_id", workspaceId);
    const other = await new LocalQueryBuilder("workspace_settings").select("*").eq("workspace_id", "ws_unrelated").single();
    expect(workspace.data.name).toBe(values.name);
    expect(settings.data).toHaveLength(1);
    expect(settings.data[0].settings).toMatchObject({ brandColor: values.brandColor, logoUrl: "demo-logo.svg", appearance: { density: "Compact" } });
    expect(other.data.settings).toEqual({ extra: "unmodified" });
    expect(readLocalWorkspaceSettings([workspaceId, "ws_unrelated"], actor).get(workspaceId)?.brandColor).toBe(values.brandColor);
    expect(readLocalWorkspaceSettings(["ws_unrelated"], actor).size).toBe(0);
  });

  it("replaces appearance on reset without renaming the workspace or losing the logo", async () => {
    await new LocalQueryBuilder("workspace_settings").insert({
      workspace_id: workspaceId,
      settings: { logoUrl: "demo-logo.svg", appearance: { density: "Compact", gradientStart: "#aabbcc" } },
    });
    const { name: _name, ...palette } = values;
    const readName = async () => {
      const workspace = await new LocalQueryBuilder("workspaces").select("*").eq("id", workspaceId).single();
      return workspace.data.name;
    };
    const before = await readName();
    saveLocalWorkspaceGeneral(workspaceId, actor, { ...palette, appearance: { density: "Compact" } });
    expect(await readName()).toBe(before);
    const stored = readLocalWorkspaceSettings([workspaceId], actor).get(workspaceId);
    expect(stored?.appearance).toEqual({ density: "Compact" });
    expect(stored?.logoUrl).toBe("demo-logo.svg");
  });

  it("rejects unresolved and nonadmin membership without writing", async () => {
    await new LocalQueryBuilder("workspace_members").update({ role: "Member" }).eq("workspace_id", workspaceId).eq("user_id", actor);
    const before = localStorage.getItem(key);
    expect(() => saveLocalWorkspaceGeneral(workspaceId, actor, values)).toThrow(/permission/);
    expect(() => saveLocalWorkspaceGeneral(workspaceId, "other-user", values)).toThrow();
    expect(localStorage.getItem(key)).toBe(before);
  });

  it("reports a quota error and leaves both records unchanged", () => {
    const before = localStorage.getItem(key);
    const original = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, name, value) {
      if (name === key) throw new DOMException("Test quota", "QuotaExceededError");
      return original.call(this, name, value);
    });
    expect(() => saveLocalWorkspaceGeneral(workspaceId, actor, values)).toThrow(/quota/i);
    expect(localStorage.getItem(key)).toBe(before);
  });
});
