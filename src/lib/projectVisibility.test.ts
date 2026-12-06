import { describe, expect, it } from "vitest";
import { canManageProjects, isProjectVisible } from "./projectVisibility";

describe("Project previews", () => {
  it("shows project administration to the operating roles, not contributors or clients", () => {
    expect(canManageProjects("Manager")).toBe(true);
    expect(canManageProjects("Admin")).toBe(true);
    expect(canManageProjects("Member")).toBe(false);
    expect(canManageProjects("Client")).toBe(false);
  });
  it("only exposes explicitly shared projects to client previews", () => {
    const project = { project_members: [{ user_id: "sample-client" }] };
    expect(isProjectVisible("Client", "sample-client", project)).toBe(true);
    expect(isProjectVisible("Client", "somebody-else", project)).toBe(false);
    expect(isProjectVisible("Client", "sample-client", {})).toBe(false);
    expect(isProjectVisible("Member", "staff", project)).toBe(true);
  });
});
