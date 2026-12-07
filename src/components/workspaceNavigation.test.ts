import { describe, expect, it } from "vitest";
import { getWorkspaceNavigation, getWorkspaceSections } from "./workspaceNavigation";
import type { UserRole } from "@/contexts/WorkspaceContext";

const roles: UserRole[] = ["Super Admin", "Owner", "Admin", "Manager", "Team Lead", "Member", "Client"];
const existing = ["/dashboard", "/projects", "/kanban", "/tasks", "/channels", "/messages", "/calendar", "/reminders", "/leave",
  "/payroll", "/files", "/video-recording", "/time-tracker", "/reports", "/ai",
  "/integrations", "/settings"];
const flattened = (role: UserRole) => getWorkspaceNavigation(role).flatMap((group) => group.items);

describe("role-aware sidebar", () => {
  it.each(roles.filter((role) => role !== "Client"))("%s starts at Home and keeps Team Directory, SOPs and Billing out of the sidebar", (role) => {
    const hrefs = flattened(role).map(({ href }) => href);
    expect(hrefs[0]).toBe("/dashboard");
    const expected = role === "Member" ? existing.map((href) => href === "/tasks" ? "/tasks?scope=mine" : href) : existing;
    expect(new Set(hrefs)).toEqual(new Set(expected));
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
  it.each(roles.filter((role) => role !== "Client"))("%s keeps daily work ahead of workspace setup", (role) => {
    const work = role === "Member" ? ["/tasks?scope=mine", "/projects", "/kanban"] : ["/projects", "/tasks", "/kanban"];
    expect(flattened(role).map(({ href }) => href)).toEqual([
      "/dashboard", ...work, "/channels", "/messages", "/calendar", "/reminders",
      "/files", "/video-recording", "/ai", "/time-tracker", "/reports",
      "/leave", "/payroll", "/integrations", "/settings",
    ]);
  });
  it("makes existing personal payslips distinct from admin Payroll", () => {
    expect(flattened("Member").find(({ href }) => href === "/payroll")?.title).toBe("My payslips");
    expect(flattened("Manager").find(({ href }) => href === "/payroll")?.title).toBe("My payslips");
    expect(flattened("Admin").find(({ href }) => href === "/payroll")?.title).toBe("Payroll");
  });
  it("keeps client sidebar scoped to its previous shared routes without a duplicate Inbox shortcut", () => {
    expect(flattened("Client").map(({ href }) => href)).toEqual(["/projects", "/kanban", "/messages", "/calendar", "/files"]);
  });
});

describe("contextual desktop areas", () => {
  const routes = (role: UserRole) => getWorkspaceSections(role).flatMap(section => section.groups.flatMap(group => group.items.map(item => item.href)));
  it.each(roles)("keeps every permitted route reachable for %s", (role) => {
    expect(routes(role)).toEqual(expect.arrayContaining(flattened(role).map(item => item.href)));
    expect(routes(role)).not.toContain("/billing");
    expect(routes(role)).not.toContain("/sops");
  });
  it("opens real areas and names the two communication groups independently", () => {
    const [home, planner, ai, more] = getWorkspaceSections("Owner");
    expect([home.href, planner.href, ai.href, more.href]).toEqual(["/dashboard", "/calendar", "/ai", "/files"]);
    expect(home.groups.map(group => group.title)).toEqual(["Daily work", "Channels", "Direct Messages"]);
    expect(home.groups[0].items.find(item => item.title === "Inbox")?.href).toBe("/notifications");
  });
  it("leaves clients in shared work without Inbox, internal channels, AI, or admin setup", () => {
    expect(getWorkspaceSections("Client").map(section => section.id)).toEqual(["home", "planner", "more"]);
    expect(new Set(routes("Client"))).toEqual(new Set(flattened("Client").map(item => item.href)));
  });
});
