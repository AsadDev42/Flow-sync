import { describe, expect, it } from "vitest";
import { settingsAccess } from "./settingsAccess";

describe("demo workspace settings roles", () => {
  it.each(["", "Member", "Viewer", "Manager", "Custom role"])("%s cannot administer access", role => {
    expect(settingsAccess(role).isAdmin).toBe(false);
    expect(settingsAccess(role).canAssign("Member")).toBe(false);
  });

  it("allows Admin to manage ordinary roles but not administrative peers", () => {
    const access = settingsAccess("Admin");
    expect(access.canAssign("Member")).toBe(true);
    expect(access.canAssign("Admin")).toBe(false);
    expect(access.isOwner).toBe(false);
  });

  it.each(["Owner", "Super Admin"])("%s can administer but cannot grant the top roles inline", role => {
    const access = settingsAccess(role);
    expect(access.isOwner).toBe(true);
    expect(access.canAssign("Admin")).toBe(true);
    expect(access.canAssign("Owner")).toBe(false);
    expect(access.canAssign("Super Admin")).toBe(false);
  });
});
