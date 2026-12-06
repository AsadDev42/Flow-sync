import { beforeEach, describe, expect, it } from "vitest";
import { readLater, updateLater } from "./later";

const message = { conversationId: "chat-1", messageId: "msg_2", content: "never write this" };
beforeEach(() => localStorage.clear());

describe("chat Later", () => {
  it("stores only identifiers for one user, workspace, and chat type", () => {
    expect(updateLater("workspace-a", "member-1", "dm", message, false)).toBe(true);
    expect(readLater("workspace-a", "member-1", "dm")).toEqual([{ conversationId: "chat-1", messageId: "msg_2" }]);
    expect(JSON.stringify(localStorage)).not.toContain(message.content);
    expect(readLater("workspace-a", "member-2", "dm")).toEqual([]);
    expect(readLater("workspace-b", "member-1", "dm")).toEqual([]);
    expect(readLater("workspace-a", "member-1", "channel")).toEqual([]);
  });
  it("rejects malformed IDs and unavailable context", () => {
    expect(updateLater("workspace", "member", "dm", { conversationId: "chat", messageId: "../msg" }, false)).toBe(false);
    expect(updateLater("", "member", "dm", message, false)).toBe(false);
    expect(localStorage.length).toBe(0);
  });
  it("does not duplicate a bookmark and allows removal", () => {
    updateLater("workspace", "member", "channel", message, false);
    updateLater("workspace", "member", "channel", message, false);
    expect(readLater("workspace", "member", "channel")).toHaveLength(1);
    updateLater("workspace", "member", "channel", message, true);
    expect(readLater("workspace", "member", "channel")).toEqual([]);
  });
});
