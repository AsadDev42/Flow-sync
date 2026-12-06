import { describe, it, expect, beforeEach } from "vitest";
import { LocalQueryBuilder, localAuth } from "./local";

/**
 * Smoke tests for the LOCAL demo backend (the fallback used until a
 * Firebase project is configured). These pin the query-builder surface
 * that src/lib/db.ts relies on: insert/select/eq/order/single/update/
 * delete/upsert round-trips against browser localStorage.
 */
describe("LocalQueryBuilder", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("seeds demo tables and filters with eq + order", async () => {
    const { data, error } = await new LocalQueryBuilder("projects").select("*");
    expect(error).toBeNull();
    expect(Array.isArray(data)).toBe(true);
    expect(data.length).toBeGreaterThan(0);

    const wsId = data[0].workspace_id;
    const filtered = await new LocalQueryBuilder("projects")
      .select("*")
      .eq("workspace_id", wsId)
      .order("created_at", { ascending: false });
    expect(filtered.data.every((r: any) => r.workspace_id === wsId)).toBe(true);
  });

  it("insert → single → update → delete round-trip persists", async () => {
    const inserted = await new LocalQueryBuilder("tasks")
      .insert([{ title: "Phase 2 smoke task", project_id: "proj_x", status: "To Do" }])
      .select()
      .single();
    expect(inserted.error).toBeNull();
    expect(inserted.data.title).toBe("Phase 2 smoke task");
    const id = inserted.data.id;
    expect(id).toBeTruthy();

    const updated = await new LocalQueryBuilder("tasks")
      .update({ status: "Done" })
      .eq("id", id)
      .select();
    expect(updated.data[0].status).toBe("Done");

    await new LocalQueryBuilder("tasks").delete().eq("id", id);
    const gone = await new LocalQueryBuilder("tasks").select("*").eq("id", id).maybeSingle();
    expect(gone.data).toBeNull();
  });

  it("upsert updates an existing row instead of duplicating it", async () => {
    const row = { id: "ws_settings_smoke", workspace_id: "ws_1", settings: { a: 1 } };
    await new LocalQueryBuilder("workspace_settings").upsert(row);
    await new LocalQueryBuilder("workspace_settings").upsert({ ...row, settings: { a: 2 } });
    const { data } = await new LocalQueryBuilder("workspace_settings").select("*").eq("id", "ws_settings_smoke");
    expect(data).toHaveLength(1);
    expect(data[0].settings.a).toBe(2);
  });
});

describe("localAuth (demo identity, kept by product decision)", () => {
  it("resolves the demo user and session", async () => {
    const { data: userData } = await localAuth.getUser();
    expect(userData.user).toBeTruthy();
    const { data: sessionData } = await localAuth.getSession();
    expect(sessionData.session).toBeTruthy();
  });
});
