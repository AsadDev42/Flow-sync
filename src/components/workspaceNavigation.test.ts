import { BellDot, Compass, Layers3 } from "lucide-react";
import { describe, expect, it } from "vitest";
import { getActiveWorkspaceSection, getWorkspaceNavigation, getWorkspaceSections } from "./workspaceNavigation";
import type { UserRole } from "@/contexts/WorkspaceContext";

const roles: UserRole[] = ["Super Admin", "Owner", "Admin", "Manager", "Team Lead", "Member", "Client"];
const existing = ["/dashboard", "/projects", "/kanban", "/tasks", "/channels", "/calendar", "/reminders", "/leave",
  "/payroll", "/files", "/video-recording", "/time-tracker", "/reports", "/ai",
  "/integrations", "/settings"];
const financeAdmins: UserRole[] = ["Super Admin", "Owner", "Admin"];
const financeExtras = (role: UserRole) => financeAdmins.includes(role) ? ["/finance", "/finance/expenses"] : ["/finance/expenses"];
const flattened = (role: UserRole) => getWorkspaceNavigation(role, true).flatMap((group) => group.items);

describe("role-aware sidebar", () => {
  it.each(roles.filter((role) => role !== "Client"))("%s starts at Home and keeps Team Directory, SOPs and Billing out of the sidebar", (role) => {
    const hrefs = flattened(role).map(({ href }) => href);
    expect(hrefs[0]).toBe("/dashboard");
    const expected = role === "Member" ? existing.map((href) => href === "/tasks" ? "/tasks?scope=mine" : href) : existing;
    expect(new Set(hrefs)).toEqual(new Set([...expected, ...financeExtras(role)]));
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
  it.each(roles.filter((role) => role !== "Client"))("%s keeps daily work ahead of workspace setup", (role) => {
    const work = role === "Member" ? ["/tasks?scope=mine", "/projects", "/kanban"] : ["/projects", "/tasks", "/kanban"];
    expect(flattened(role).map(({ href }) => href)).toEqual([
      "/dashboard", ...work, "/channels", "/calendar", "/reminders",
      "/files", "/video-recording", "/ai", "/time-tracker", "/reports",
      "/leave", ...(financeAdmins.includes(role) ? ["/finance"] : []), "/payroll", "/finance/expenses", "/integrations", "/settings",
    ]);
  });
  it("makes existing personal payslips distinct from admin Payroll", () => {
    expect(flattened("Member").find(({ href }) => href === "/payroll")?.title).toBe("My payslips");
    expect(flattened("Manager").find(({ href }) => href === "/payroll")?.title).toBe("My payslips");
    expect(flattened("Admin").find(({ href }) => href === "/payroll")?.title).toBe("Payroll");
  });
  it("keeps client sidebar scoped to its previous shared routes without a duplicate Alerts shortcut", () => {
    expect(flattened("Client").map(({ href }) => href)).toEqual(["/projects", "/kanban", "/messages", "/calendar", "/files"]);
  });
});

describe("contextual workspace areas", () => {
  const routes = (role: UserRole) => getWorkspaceSections(role, true).flatMap(section => section.items.map(item => item.href));
  it.each(roles)("keeps every permitted route reachable for %s", (role) => {
    const reachable = routes(role).map((href) => href.startsWith("/settings?") ? "/settings" : href);
    expect(reachable).toEqual(expect.arrayContaining(flattened(role).map(item => item.href)));
    expect(routes(role)).not.toContain("/billing");
    expect(routes(role)).not.toContain("/sops");
  });
  it("gives every icon a unique menu, with no links repeated in other areas", () => {
    const sections = getWorkspaceSections("Owner", true);
    expect(sections.map((section) => [section.id, section.items.map((item) => item.title)])).toEqual([
      ["home", ["Alerts", "Overview", "Project hub", "Tasks", "Project board", "My tasks", "AI Assistant"]],
      ["organize", ["Calendar", "Reminders", "Files", "Video Recording"]],
      ["time", ["Time Tracker", "Reports", "Leave"]],
      ["finance", ["Finance Overview", "Payroll", "Company Expenses"]],
      ["chat", ["Channels", "Direct messages"]],
      ["settings", ["General", "Workspace", "Team Directory", "My Profile", "Appearance", "Roles & Permissions", "Integrations", "Language & Region", "Security"]],
    ]);
    for (const section of sections) {
      expect(section.items.some((item) => item.href === section.href)).toBe(true);
    }
    expect(new Set(routes("Owner")).size).toBe(routes("Owner").length);
  });
  it("pairs the renamed Home links with distinct icons without changing their targets", () => {
    const ownerHome = getWorkspaceSections("Owner")[0];
    expect(ownerHome.items.slice(0, 3)).toEqual([
      { title: "Alerts", href: "/notifications", icon: BellDot },
      { title: "Overview", href: "/dashboard", icon: Compass },
      { title: "Project hub", href: "/projects", icon: Layers3 },
    ]);
  });
  it("keeps the bottom Settings shortcut scoped to the role", () => {
    const getSettings = (role: UserRole) => getWorkspaceSections(role).at(-1);
    expect(getSettings("Member")).toMatchObject({ id: "settings", href: "/settings?tab=profile" });
    expect(getSettings("Member")?.items.map(item => item.href)).toEqual(["/settings?tab=team", "/settings?tab=profile", "/integrations", "/settings?tab=region", "/settings?tab=security"]);
    expect(getSettings("Admin")?.items.some(item => item.href === "/settings?tab=permissions")).toBe(false);
    expect(getSettings("Owner")?.items.some(item => item.href === "/settings?tab=permissions")).toBe(true);
  });
  it.each(roles)("opens role-scoped Chat from the main rail for %s", (role) => {
    const sections = getWorkspaceSections(role);
    const home = sections.find(section => section.id === "home")!;
    const chat = sections.find(section => section.id === "chat")!;
    expect(home.items.some(item => ["/channels", "/messages"].includes(item.href))).toBe(false);
    expect(chat.href).toBe(role === "Client" ? "/messages" : "/channels");
    expect(chat.items.map(item => item.href)).toEqual(role === "Client" ? ["/messages"] : ["/channels", "/messages"]);
  });
  it("recognizes nested project routes and direct links from browser history", () => {
    const sections = getWorkspaceSections("Owner", true);
    for (const path of ["/projects", "/projects/test-project", "/kanban", "/tasks", "/notifications", "/ai"]) {
      expect(getActiveWorkspaceSection(sections, path).id).toBe("home");
    }
    for (const path of ["/channels", "/messages"]) expect(getActiveWorkspaceSection(sections, path).id).toBe("chat");
    for (const path of ["/finance", "/finance/expenses", "/payroll"]) {
      expect(getActiveWorkspaceSection(sections, path).id).toBe("finance");
    }
    for (const path of ["/settings", "/integrations", "/sops", "/sops/sample"]) {
      expect(getActiveWorkspaceSection(sections, path).id).toBe("settings");
    }
    expect(sections.find(section => section.id === "settings")?.items.filter(item => item.href === "/integrations")).toHaveLength(1);
    for (const path of ["/calendar", "/reminders", "/files", "/video-recording"]) {
      expect(getActiveWorkspaceSection(sections, path).id).toBe("organize");
    }
  });
  it.each(financeAdmins)("provides a Finance overview and scoped demo expenses for %s", (role) => {
    const finance = getWorkspaceSections(role, true).find(section => section.id === "finance");
    expect(finance?.href).toBe("/finance");
    expect(finance?.items.map(({ title, href }) => [title, href])).toEqual([
      ["Finance Overview", "/finance"], ["Payroll", "/payroll"], ["Company Expenses", "/finance/expenses"],
    ]);
  });
  it.each(["Member", "Manager", "Team Lead"] as UserRole[])("limits %s to personal finance", (role) => {
    const finance = getWorkspaceSections(role, true).find(section => section.id === "finance");
    expect(finance?.href).toBe("/payroll");
    expect(finance?.items.map(({ title, href }) => [title, href])).toEqual([
      ["My payslips", "/payroll"], ["My expenses", "/finance/expenses"],
    ]);
  });
  it.each(roles)("keeps only the authorized Payroll destination to hosted %s", (role) => {
    const finance = getWorkspaceSections(role).find(section => section.id === "finance");
    if (role === "Client") expect(finance).toBeUndefined();
    else {
      expect(finance?.href).toBe("/payroll");
      expect(finance?.items.map(({ title, href }) => [title, href])).toEqual([
        [financeAdmins.includes(role) ? "Payroll" : "My payslips", "/payroll"],
      ]);
    }
  });
  it("leaves clients in shared work without Alerts, internal channels, AI, or admin setup", () => {
    const sections = getWorkspaceSections("Client", true);
    expect(sections.map(section => section.id)).toEqual(["home", "organize", "chat"]);
    expect(sections[0]).toMatchObject({ href: "/projects" });
    expect(sections[0].items.map(item => item.title)).toEqual(["Project hub", "Project board"]);
    expect(sections[1].items.map(item => item.title)).toEqual(["Calendar", "Files"]);
    expect(new Set(routes("Client"))).toEqual(new Set(flattened("Client").map(item => item.href)));
    expect(getActiveWorkspaceSection(sections, "/messages").id).toBe("chat");
  });
});
