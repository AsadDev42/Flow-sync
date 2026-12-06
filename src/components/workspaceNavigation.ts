import {
  Bell, BellRing, BookOpen, Bot, Calendar, CalendarOff, CheckSquare, CreditCard, FileText, FolderKanban,
  Hash, LayoutDashboard, ListTodo, MessageSquare, Settings, Timer, Users, Video, Wallet, Zap, BarChart2,
  type LucideIcon,
} from "lucide-react";
import type { UserRole } from "@/contexts/WorkspaceContext";

type Item = { title: string; href: string; icon: LucideIcon };
type Group = { title: string; items: Item[] };
const items = {
  home: { title: "Home", href: "/dashboard", icon: LayoutDashboard },
  inbox: { title: "Inbox", href: "/notifications", icon: Bell },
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
  sops: { title: "SOPs", href: "/sops", icon: BookOpen },
  files: { title: "Files", href: "/files", icon: FileText },
  recording: { title: "Video Recording", href: "/video-recording", icon: Video },
  time: { title: "Time Tracker", href: "/time-tracker", icon: Timer },
  reports: { title: "Reports", href: "/reports", icon: BarChart2 },
  assistant: { title: "AI Assistant", href: "/ai", icon: Bot },
  team: { title: "Team Directory", href: "/settings?tab=team", icon: Users },
  integrations: { title: "Integrations", href: "/integrations", icon: Zap },
  billing: { title: "Billing", href: "/billing", icon: CreditCard },
  settings: { title: "Settings", href: "/settings", icon: Settings },
} satisfies Record<string, Item>;

/** Organizes existing entry points. This does not grant or verify access. */
export function getWorkspaceNavigation(role: UserRole): Group[] {
  // Guests already have their own Notifications via the header. Do not add a
  // Dashboard shortcut for them; retain the former shared sidebar scope.
  if (role === "Client") return [
    { title: "Start", items: [items.inbox] },
    { title: "Shared work", items: [items.projects, items.board] },
    { title: "Chat", items: [items.messages] },
    { title: "Knowledge", items: [items.files] },
    { title: "My day", items: [items.calendar] },
  ];
  const admin = role === "Super Admin" || role === "Owner" || role === "Admin";
  const manager = role === "Manager" || role === "Team Lead";
  return [
    { title: "Start", items: [items.home, items.inbox] },
    { title: role === "Member" ? "My work" : "Team work", items: role === "Member"
      ? [items.myTasks, items.projects, items.board]
      : [items.projects, items.tasks, items.board] },
    { title: "Chat", items: [items.channels, items.messages] },
    { title: "My day", items: [items.calendar, items.reminders, items.time, ...(!admin && !manager ? [items.leave, items.myPayslips] : [])] },
    { title: "Knowledge", items: [items.sops, items.files, items.recording] },
    { title: "Operations", items: admin ? [items.leave, items.payroll, items.reports]
      : manager ? [items.leave, items.reports, items.myPayslips] : [items.reports] },
    { title: admin ? "Administration" : "Workspace", items: [items.team, items.settings, items.integrations, items.billing, items.assistant] },
  ];
}
