import {
  BellRing, Bot, Calendar, CalendarOff, CheckSquare, FileText, FolderKanban,
  Hash, Inbox, LayoutDashboard, ListTodo, MessageSquare, Settings, Timer, Video, Wallet, Zap, BarChart2,
  type LucideIcon,
} from "lucide-react";
import type { UserRole } from "@/contexts/WorkspaceContext";

type Item = { title: string; href: string; icon: LucideIcon };
type Group = { id: string; title: string; items: Item[] };
const items = {
  home: { title: "Home", href: "/dashboard", icon: LayoutDashboard },
  projects: { title: "Projects", href: "/projects", icon: FolderKanban },
  board: { title: "Project board", href: "/kanban", icon: CheckSquare },
  tasks: { title: "Tasks", href: "/tasks", icon: ListTodo },
  myTasks: { title: "My tasks", href: "/tasks?scope=mine", icon: ListTodo },
  channels: { title: "Channels", href: "/channels", icon: Hash },
  messages: { title: "Messages", href: "/messages", icon: MessageSquare },
  calendar: { title: "Calendar", href: "/calendar", icon: Calendar },
  reminders: { title: "Reminders", href: "/reminders", icon: BellRing },
  leave: { title: "Leave", href: "/leave", icon: CalendarOff },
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
export function getWorkspaceNavigation(role: UserRole): Group[] {
  // Guests already have their own Notifications via the header. Do not add a
  // Dashboard shortcut for them; retain the former shared sidebar scope.
  if (role === "Client") return [
    { id: "work", title: "Shared work", items: [items.projects, items.board] },
    { id: "chat", title: "Chat", items: [items.messages] },
    { id: "plan", title: "Plan", items: [items.calendar] },
    { id: "resources", title: "Resources", items: [items.files] },
  ];
  const admin = role === "Super Admin" || role === "Owner" || role === "Admin";
  return [
    { id: "home", title: "Home", items: [items.home] },
    { id: "work", title: role === "Member" ? "My work" : "Work", items: role === "Member"
      ? [items.myTasks, items.projects, items.board]
      : [items.projects, items.tasks, items.board] },
    { id: "chat", title: "Chat", items: [items.channels, items.messages] },
    { id: "plan", title: "Plan", items: [items.calendar, items.reminders] },
    { id: "resources", title: "Resources", items: [items.files, items.recording, items.assistant] },
    { id: "operations", title: "Operations", items: [items.time, items.reports, items.leave, admin ? items.payroll : items.myPayslips] },
    { id: "settings", title: "Workspace setup", items: [items.integrations, items.settings] },
  ];
}


type SectionId = "home" | "projects" | "chat" | "planner" | "files" | "time" | "ai" | "more";
export type WorkspaceSection = { id: SectionId; title: string; href: string; items: Item[] };

/** A distinct menu for each rail item, using only routes already available to the role. */
export function getWorkspaceSections(role: UserRole): WorkspaceSection[] {
  const groups = getWorkspaceNavigation(role);
  const group = (id: string) => groups.find((entry) => entry.id === id)?.items ?? [];
  const client = role === "Client";
  const operations = group("operations");
  const sections: WorkspaceSection[] = [
    { id: "home", title: "Home", href: "/dashboard", items: client ? [] : [
      { title: "Inbox", href: "/notifications", icon: Inbox }, { ...items.home, title: "Dashboard" },
    ] },
    { id: "projects", title: "Projects", href: "/projects", items: [
      ...group("work"), ...(!client && role !== "Member" ? [items.myTasks] : []),
    ] },
    { id: "chat", title: "Chat", href: client ? "/messages" : "/channels", items: group("chat").map((item) =>
      item.href === "/messages" ? { ...item, title: "Direct Messages" } : item
    ) },
    { id: "planner", title: "Planner", href: "/calendar", items: group("plan") },
    { id: "files", title: "Files", href: "/files", items: group("resources").filter((item) => item.href !== "/ai") },
    { id: "time", title: "Time", href: "/time-tracker", items: operations.filter((item) => item.href !== "/payroll") },
    { id: "ai", title: "AI", href: "/ai", items: client ? [] : [items.assistant] },
    { id: "more", title: "More", href: "/settings", items: [...group("settings"), ...operations.filter((item) => item.href === "/payroll")] },
  ];
  return sections.filter((section) => section.items.length > 0);
}

export function getActiveWorkspaceSection(sections: WorkspaceSection[], pathname: string): WorkspaceSection {
  return sections.find((section) => section.items.some(({ href }) => {
    const path = href.split("?")[0];
    return pathname === path || pathname.startsWith(path + "/");
  })) ?? sections[0];
}
