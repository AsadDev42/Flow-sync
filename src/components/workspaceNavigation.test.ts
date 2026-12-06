import { describe, expect, it } from "vitest";
import { getWorkspaceNavigation } from "./workspaceNavigation";
import type { UserRole } from "@/contexts/WorkspaceContext";

const roles: UserRole[] = ["Super Admin", "Owner", "Admin", "Manager", "Team Lead", "Member", "Client"];
const existing = ["/dashboard", "/projects", "/kanban", "/tasks", "/channels", "/messages", "/calendar", "/reminders", "/leave",
  "/payroll", "/sops", "/files", "/video-recording", "/time-tracker", "/reports", "/ai", "/settings?tab=team",
  "/integrations", "/billing", "/settings"];
const flattened = (role: UserRole) => getWorkspaceNavigation(role).flatMap((group) => group.items);

describe("role-aware sidebar", () => {
  it.each(roles.filter((role) => role !== "Client"))("%s retains every previous route and starts at Home without a duplicate Inbox shortcut", (role) => {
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
      "/sops", "/files", "/video-recording", "/ai", "/time-tracker", "/reports",
      "/settings?tab=team", "/leave", "/payroll", "/integrations", "/billing", "/settings",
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
