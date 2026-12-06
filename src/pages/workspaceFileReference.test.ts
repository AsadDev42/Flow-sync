import { describe, expect, it } from "vitest";
import { workspaceFileReference } from "./workspaceFileReference";

describe("workspace Files storage references", () => {
  it("accepts uploads and recordings within the selected workspace", () => {
    expect(workspaceFileReference("ws-a", "workspaces/ws-a/files/sample.png")).toBe("workspaces/ws-a/files/sample.png");
    expect(workspaceFileReference("ws-a", null, "flowsync-local://files/workspaces/ws-a/recordings/rec-1/clip.webm")).toBe("workspaces/ws-a/recordings/rec-1/clip.webm");
  });

  it("ignores unsupported, external and other-workspace references", () => {
    expect(workspaceFileReference("ws-a", "workspaces/ws-b/files/sample.png")).toBeNull();
    expect(workspaceFileReference("ws-a", "workspaces/ws-a/task-attachments/task-a/sample.png")).toBeNull();
    expect(workspaceFileReference("ws-a", null, "https://example.com/sample.png")).toBeNull();
  });
});
