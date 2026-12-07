import { afterEach, describe, expect, it, vi } from "vitest";
import { LocalQueryBuilder } from "./local";

const key = "flowsync_local_db_v1";
function writeFixture(title = "Original") {
  const raw = JSON.stringify({
    projects: [{ id: "p1", workspace_id: "w1", title, settings: { color: "blue" } }, { id: "p2", workspace_id: "w2", title: "Second" }],
    messages: [{ id: "heavy demo history", body: "x".repeat(110_000) }],
  });
  localStorage.setItem(key, raw);
  return raw;
}

describe("short-lived large demo read snapshot", () => {
  afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });
  const read = (id = "p1") => new LocalQueryBuilder("projects").eq("id", id).single();

  it("parses exact unchanged bytes once and isolates mutable nested results", async () => {
    const input = writeFixture();
    const parse = vi.spyOn(JSON, "parse");
    const first = await read();
    first.data.title = "Client-side mutation";
    first.data.settings.color = "orange";
    const next = await read();
    expect(next.data).toMatchObject({ title: "Original", settings: { color: "blue" } });
    expect((await read("p2")).data.workspace_id).toBe("w2");
    expect(parse.mock.calls.filter(([raw]) => raw === input)).toHaveLength(1);
  });

  it("does not reuse a scoped result when a different workspace is selected", async () => {
    writeFixture("Scope switching");
    const byWorkspace = (workspace: string) => new LocalQueryBuilder("projects").eq("workspace_id", workspace);
    expect((await byWorkspace("w1")).data.map((row: { id: string }) => row.id)).toEqual(["p1"]);
    expect((await byWorkspace("w2")).data.map((row: { id: string }) => row.id)).toEqual(["p2"]);
    expect((await byWorkspace("missing")).data).toEqual([]);
    expect((await byWorkspace("w1")).data.map((row: { id: string }) => row.id)).toEqual(["p1"]);
  });

  it("sees external bytes and a query-builder write immediately", async () => {
    writeFixture();
    await read();
    writeFixture("External replacement");
    expect((await read()).data.title).toBe("External replacement");
    await new LocalQueryBuilder("projects").update({ title: "Saved" }).eq("id", "p1");
    expect((await read()).data.title).toBe("Saved");
    await new LocalQueryBuilder("projects").delete().eq("id", "p1");
    expect((await read()).data).toBeNull();
    expect((await read("p2")).data.title).toBe("Second");
  });
});
