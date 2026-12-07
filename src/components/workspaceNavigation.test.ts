import { describe, expect, it } from "vitest";
import { getActiveWorkspaceSection, getWorkspaceNavigation, getWorkspaceSections } from "./workspaceNavigation";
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

describe("contextual workspace areas", () => {
  const routes = (role: UserRole) => getWorkspaceSections(role).flatMap(section => section.items.map(item => item.href));
  it.each(roles)("keeps every permitted route reachable for %s", (role) => {
    const reachable = routes(role).map((href) => href.startsWith("/settings?") ? "/settings" : href);
    expect(reachable).toEqual(expect.arrayContaining(flattened(role).map(item => item.href)));
    expect(routes(role)).not.toContain("/billing");
    expect(routes(role)).not.toContain("/sops");
  });
  it("gives every icon a unique menu, with no links repeated in other areas", () => {
    const sections = getWorkspaceSections("Owner");
    expect(sections.map((section) => [section.id, section.items.map((item) => item.title)])).toEqual([
      ["home", ["Inbox", "Dashboard"]],
      ["projects", ["Projects", "Tasks", "Project board", "My tasks"]],
      ["chat", ["Channels", "Direct Messages"]],
      ["planner", ["Calendar", "Reminders"]],
      ["files", ["Files", "Video Recording"]],
      ["time", ["Time Tracker", "Reports", "Leave"]],
      ["ai", ["AI Assistant"]],
      ["more", ["Integrations", "Payroll"]],
      ["settings", ["General", "Workspace", "Team Directory", "My Profile", "Appearance", "Roles & Permissions"]],
    ]);
    for (const section of sections) {
      expect(section.items.some((item) => item.href === section.href)).toBe(true);
    }
    expect(new Set(routes("Owner")).size).toBe(routes("Owner").length);
  });
  it("keeps the bottom Settings shortcut scoped to the role", () => {
    const getSettings = (role: UserRole) => getWorkspaceSections(role).at(-1);
    expect(getSettings("Member")).toMatchObject({ id: "settings", href: "/settings?tab=profile" });
    expect(getSettings("Member")?.items.map(item => item.href)).toEqual(["/settings?tab=team", "/settings?tab=profile"]);
    expect(getSettings("Admin")?.items.some(item => item.href === "/settings?tab=permissions")).toBe(false);
    expect(getSettings("Owner")?.items.some(item => item.href === "/settings?tab=permissions")).toBe(true);
  });
  it("recognizes nested project routes and direct links from browser history", () => {
    const sections = getWorkspaceSections("Owner");
    expect(getActiveWorkspaceSection(sections, "/projects/test-project").id).toBe("projects");
    expect(getActiveWorkspaceSection(sections, "/messages").id).toBe("chat");
    expect(getActiveWorkspaceSection(sections, "/notifications").id).toBe("home");
    expect(getActiveWorkspaceSection(sections, "/payroll").id).toBe("more");
    expect(getActiveWorkspaceSection(sections, "/settings").id).toBe("settings");
  });
  it("leaves clients in shared work without Inbox, internal channels, AI, or admin setup", () => {
    expect(getWorkspaceSections("Client").map(section => section.id)).toEqual(["projects", "chat", "planner", "files"]);
    expect(new Set(routes("Client"))).toEqual(new Set(flattened("Client").map(item => item.href)));
  });
});
