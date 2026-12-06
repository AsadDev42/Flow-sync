import { describe, expect, it } from "vitest";
import { indexThreads, isThreadOnlyReply } from "./channelThread";

describe("channel threads", () => {
  it("groups replies into the original with the transcript order and excludes unrelated messages", () => {
    const messages = [
      { id: "original" }, { id: "unrelated" }, { id: "first", parentId: "original" },
      { id: "nested", parentId: "first" }, { id: "second", parentId: "original" },
    ];
    const result = indexThreads(messages);
    expect(result.rootsById.get("nested")?.id).toBe("original");
    expect(result.repliesByRoot.get("original")?.map((msg) => msg.id)).toEqual(["first", "nested", "second"]);
    expect(result.repliesByRoot.has("unrelated")).toBe(false);
  });
  it("does not loop across corrupted cycles and safely allows an orphan as a new root", () => {
    const result = indexThreads([
      { id: "one", parentId: "two" }, { id: "two", parentId: "one" }, { id: "orphan", parentId: "missing" },
    ]);
    expect(result.rootsById.has("one")).toBe(false);
    expect(result.rootsById.get("orphan")?.id).toBe("orphan");
  });
});

describe("main channel visibility", () => {
  it("keeps old and broadcast replies visible and never auto-broadcasts a quiet reply when its root is deleted", () => {
    const root = { id: "root" };
    const legacy = { id: "legacy", parentId: "root" };
    const broadcast = { id: "shared", parentId: "root", threadOnly: false };
    const quiet = { id: "quiet", parentId: "root", threadOnly: true };
    const orphan = { id: "orphan", parentId: "deleted", threadOnly: true };
    const rows = [root, legacy, broadcast, quiet, orphan];
    const { rootsById, repliesByRoot } = indexThreads(rows);
    expect(rows.filter((row) => !isThreadOnlyReply(row)).map((row) => row.id)).toEqual(["root", "legacy", "shared"]);
    expect(rootsById.get("orphan")?.id).toBe("orphan");
    expect(repliesByRoot.get("root")?.map((row) => row.id)).toEqual(["legacy", "shared", "quiet"]);
  });
});
