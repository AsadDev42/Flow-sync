import {
  BellDot, BellRing, Bot, Calendar, CalendarOff, CheckSquare, CircleUserRound, Building2, Globe2, Palette, Shield, ShieldCheck, Users, Compass, FileText, Layers3, ChartPie, ReceiptText,
  Hash, ListTodo, MessageSquare, Settings, Timer, Video, Wallet, Zap, BarChart2,
  type LucideIcon,
} from "lucide-react";
import type { UserRole } from "@/contexts/WorkspaceContext";
import { permittedSettingsTab, settingsAccess } from "@/pages/settingsAccess";

type Item = { title: string; href: string; icon: LucideIcon; activeOn?: readonly string[] };
type Group = { id: string; title: string; items: Item[] };
const items = {
  home: { title: "Overview", href: "/dashboard", icon: Compass },
  projects: { title: "Project hub", href: "/projects", icon: Layers3 },
  board: { title: "Project board", href: "/kanban", icon: CheckSquare },
  tasks: { title: "Tasks", href: "/tasks", icon: ListTodo },
  myTasks: { title: "My tasks", href: "/tasks?scope=mine", icon: ListTodo },
  chat: { title: "Chat", href: "/channels", icon: MessageSquare, activeOn: ["/messages"] },
  clientChat: { title: "Chat", href: "/messages", icon: MessageSquare },
  calendar: { title: "Calendar", href: "/calendar", icon: Calendar },
  reminders: { title: "Reminders", href: "/reminders", icon: BellRing },
  leave: { title: "Leave", href: "/leave", icon: CalendarOff },
  finance: { title: "Finance Overview", href: "/finance", icon: ChartPie },
  expenses: { title: "Company Expenses", href: "/finance/expenses", icon: ReceiptText },
  myExpenses: { title: "My expenses", href: "/finance/expenses", icon: ReceiptText },
  payroll: { title: "Payroll", href: "/payroll", icon: Wallet },
  myPayslips: { title: "My payslips", href: "/payroll", icon: Wallet },
  files: { title: "Files", href: "/files", icon: FileText },
  recording: { title: "Video Recording", href: "/video-recording", icon: Video },
  time: { title: "Time Tracker", href: "/time-tracker", icon: Timer },
  reports: { title: "Reports", href: "/reports", icon: BarChart2 },
  assistant: { title: "AI Assistant", href: "/ai", icon: Bot },
  integrations: { title: "Integrations", href: "/integrations", icon: Zap },
  settings: { title: "Settings", href: "/settings", icon: Settings },
} satisfies Record<string, Item>;

/** Organizes existing entry points. This does not grant or verify access. */
export function getWorkspaceNavigation(role: UserRole, demoFinance = false): Group[] {
  // Guests already have their own Notifications via the header. Do not add a
  // Dashboard shortcut for them; retain the former shared sidebar scope.
  if (role === "Client") return [
    { id: "work", title: "Shared work", items: [items.projects, items.board] },
    { id: "chat", title: "Chat", items: [items.clientChat] },
    { id: "plan", title: "Plan", items: [items.calendar] },
    { id: "resources", title: "Resources", items: [items.files] },
  ];
  const admin = role === "Super Admin" || role === "Owner" || role === "Admin";
  const payroll = admin ? items.payroll : items.myPayslips;
  // Browser-local finance is fictional demo data. Hosted workspaces retain
  // only the existing Payroll endpoint until hosted finance is authorized.
  const finance = !demoFinance ? [payroll] : admin
    ? [items.finance, payroll, items.expenses]
    : [payroll, items.myExpenses];
  return [
    { id: "home", title: "Home", items: [items.home] },
    { id: "work", title: role === "Member" ? "My work" : "Work", items: role === "Member"
      ? [items.myTasks, items.projects, items.board]
      : [items.projects, items.tasks, items.board] },
    { id: "chat", title: "Chat", items: [items.chat] },
    { id: "plan", title: "Plan", items: [items.calendar, items.reminders] },
    { id: "resources", title: "Resources", items: [items.files, items.recording, items.assistant] },
    { id: "operations", title: "Operations", items: [items.time, items.reports, items.leave] },
    { id: "finance", title: "Finance", items: finance },
    { id: "settings", title: "Workspace setup", items: [items.integrations, items.settings] },
  ];
}


type SectionId = "home" | "organize" | "time" | "finance" | "chat" | "settings";
export type WorkspaceSection = { id: SectionId; title: string; href: string; items: Item[] };

export const settingsSections = {
  general: { title: "General", href: "/settings", icon: Settings },
  workspace: { title: "Workspace", href: "/settings?tab=workspace", icon: Building2 },
  team: { title: "Team Directory", href: "/settings?tab=team", icon: Users },
  profile: { title: "My Profile", href: "/settings?tab=profile", icon: CircleUserRound },
  appearance: { title: "Appearance", href: "/settings?tab=appearance", icon: Palette },
  permissions: { title: "Roles & Permissions", href: "/settings?tab=permissions", icon: ShieldCheck },
  integrations: { ...items.integrations, activeOn: ["/sops"] },
  region: { title: "Language & Region", href: "/settings?tab=region", icon: Globe2 },
  security: { title: "Security", href: "/settings?tab=security", icon: Shield },
} satisfies Record<string, Item>;

/** A distinct menu for each rail item, using only routes already available to the role. */
export function getWorkspaceSections(role: UserRole, demoFinance = false, showClientSettings = false): WorkspaceSection[] {
  const groups = getWorkspaceNavigation(role, demoFinance);
  const group = (id: string) => groups.find((entry) => entry.id === id)?.items ?? [];
  const client = role === "Client";
  const owner = role === "Super Admin" || role === "Owner";
  const admin = owner || role === "Admin";
  const sections: WorkspaceSection[] = [
    { id: "home", title: "Home", href: client ? "/projects" : "/dashboard", items: [
      ...(client ? [] : [{ title: "Alerts", href: "/notifications", icon: BellDot }, items.home]),
      ...group("work"),
      ...(!client && role !== "Member" ? [items.myTasks] : []),
      ...(client ? [] : [items.assistant]),
    ] },
    { id: "organize", title: "Organize", href: "/calendar", items: [
      ...group("plan"), ...group("resources").filter((item) => item.href !== "/ai"),
    ] },
    { id: "time", title: "Time", href: "/time-tracker", items: group("operations") },
    { id: "finance", title: "Finance", href: admin && demoFinance ? "/finance" : "/payroll", items: group("finance") },
    { id: "chat", title: "Chat", href: client ? "/messages" : "/channels", items: [
      ...(client ? [] : [{ title: "Channels", href: "/channels", icon: Hash }]),
      { title: "Direct messages", href: "/messages", icon: MessageSquare },
    ] },
    { id: "settings", title: "Settings", href: admin ? "/settings" : "/settings?tab=profile", items: client && !showClientSettings ? [] : Object.entries(settingsSections)
      .filter(([tab]) => permittedSettingsTab(tab, settingsAccess(role)))
      .map(([, item]) => item) },
  ];
  return sections.filter((section) => section.items.length > 0);
}

export function getActiveWorkspaceSection(sections: WorkspaceSection[], pathname: string): WorkspaceSection {
  return sections.find((section) => section.items.some(({ href, activeOn }) => {
    const path = href.split("?")[0];
    return pathname === path || pathname.startsWith(path + "/") || activeOn?.some(route => pathname === route || pathname.startsWith(route + "/"));
  })) ?? sections[0];
}
