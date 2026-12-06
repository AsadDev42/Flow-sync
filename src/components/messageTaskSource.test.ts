import { afterEach, describe, expect, it } from "vitest";
import { isMessageTaskSource, messageRoute, readPersonalSource, savePersonalSource, type MessageTaskSource } from "./messageTaskSource";

const dm: MessageTaskSource = {
  workspaceId: "workspace-a",
  conversationId: "private ? chat",
  messageId: "message/#1",
  kind: "dm",
  scope: "personal",
};

afterEach(() => sessionStorage.clear());

describe("message task provenance", () => {
  it("never accepts a DM as a shared pointer", () => {
    expect(isMessageTaskSource({ ...dm, scope: "shared" })).toBe(false);
  });

  it("isolates a private source by creator, workspace and task", () => {
    expect(savePersonalSource(dm, "user-a", "task-a")).toBe(true);
    expect(readPersonalSource("workspace-a", "user-a", "task-a")).toEqual(dm);
    expect(readPersonalSource("workspace-a", "user-b", "task-a")).toBeNull();
    expect(readPersonalSource("workspace-b", "user-a", "task-a")).toBeNull();
    expect(readPersonalSource("workspace-a", "user-a", "task-b")).toBeNull();
  });

  it("encodes arbitrary ids as route parameters, never as navigation destinations", () => {
    const [path, query] = messageRoute(dm).split("?");
    expect(path).toBe("/messages");
    expect(new URLSearchParams(query).get("msg")).toBe(dm.messageId);
    expect(new URLSearchParams(query).get("chat")).toBe(dm.conversationId);
  });
});
