import { describe, expect, it } from "vitest";
import { permittedSettingsTab, settingsAccess } from "./settingsAccess";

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


describe("restrictive demo preview", () => {
  it.each(["Manager", "Team Lead", "Member", "Client"])("does not show owner settings as %s", role => {
    const access = settingsAccess("Owner", role);
    expect(access.isAdmin).toBe(false);
    expect(access.canAssign("Member")).toBe(false);
    for (const tab of ["general", "workspace", "permissions", "appearance"]) {
      expect(permittedSettingsTab(tab, access)).toBe(false);
    }
    for (const tab of ["profile", "team", "region", "security", "integrations"]) {
      expect(permittedSettingsTab(tab, access)).toBe(true);
    }
  });

  it("keeps the admin workspace controls but not owner-only role permissions", () => {
    const access = settingsAccess("Owner", "Admin");
    expect(permittedSettingsTab("general", access)).toBe(true);
    expect(permittedSettingsTab("permissions", access)).toBe(false);
    expect(access.canAssign("Admin")).toBe(false);
  });

  it("never grants missing privileges to a higher demo preview", () => {
    expect(settingsAccess("Member", "Super Admin").isAdmin).toBe(false);
    expect(settingsAccess("Admin", "Owner").isOwner).toBe(false);
    expect(settingsAccess("Admin", "Owner").canAssign("Admin")).toBe(false);
  });
});
