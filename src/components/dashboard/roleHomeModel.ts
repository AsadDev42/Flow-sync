import {
  AlertCircle, Calendar, CalendarOff, CheckSquare, Clock, FileText,
  FolderKanban, ListChecks, MessageSquare, Settings2, ShieldCheck, Users, Wallet, Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { UserRole } from "@/contexts/WorkspaceContext";

type Metric = "myWork" | "myOverdue" | "pendingLeave" | "activeProjects" | "workspaceReview";

export interface HomeAction {
  label: string;
  detail: string;
  to: string;
  icon: LucideIcon;
  metric?: Metric;
}

interface Home {
  title: string;
  description: string;
  primary: HomeAction;
  shortcuts: HomeAction[];
}

const overdue: HomeAction = { label: "My overdue", detail: "Assigned tasks past their due date", to: "/tasks?scope=overdue", icon: AlertCircle, metric: "myOverdue" };
const myWork: HomeAction = { label: "My tasks", detail: "Open tasks assigned to you", to: "/tasks?scope=mine", icon: CheckSquare, metric: "myWork" };
const review: HomeAction = { label: "Task review queue", detail: "Workspace tasks in review", to: "/tasks?scope=review", icon: ListChecks, metric: "workspaceReview" };
export const assignedApprovalAction: HomeAction = { label: "Leave approvals", detail: "Requests waiting for your review", to: "/leave?tab=approvals", icon: CalendarOff, metric: "pendingLeave" };
const projects: HomeAction = { label: "Projects", detail: "Active projects in this workspace", to: "/projects", icon: FolderKanban, metric: "activeProjects" };
const sharedProjects: HomeAction = { label: "Projects", detail: "Open your workspace projects and boards", to: "/projects", icon: FolderKanban };
const team: HomeAction = { label: "Team directory", detail: "Manage invitations and membership", to: "/settings?tab=team", icon: Users };
const access: HomeAction = { label: "Roles and permissions", detail: "Review workspace roles and access", to: "/settings?tab=permissions", icon: ShieldCheck };
const billing: HomeAction = { label: "Plans and billing", detail: "Review the workspace plan and usage", to: "/billing", icon: Wallet };
const messages: HomeAction = { label: "Messages", detail: "Open your direct messages", to: "/messages", icon: MessageSquare };
const time: HomeAction = { label: "Time tracker", detail: "Start or resume tracking work", to: "/time-tracker", icon: Clock };
const calendar: HomeAction = { label: "Calendar", detail: "See upcoming events", to: "/calendar", icon: Calendar };
const files: HomeAction = { label: "Files", detail: "Open files shared with you", to: "/files", icon: FileText };

const manager: Home = {
  title: "Delivery and approvals",
  description: "Review submitted tasks and approve leave requests.",
  primary: review,
  shortcuts: [assignedApprovalAction, projects, overdue],
};

const HOMES: Record<UserRole, Home> = {
  "Super Admin": {
    title: "Workspace oversight",
    description: "Review who can access the workspace and check whether its data services are reachable.",
    primary: access,
    shortcuts: [
      { label: "Security settings", detail: "Review account security controls", to: "/settings?tab=security", icon: Settings2 },
      { label: "Integrations", detail: "Inspect connected tool settings", to: "/integrations", icon: Zap },
      team,
    ],
  },
  Owner: {
    title: "Workspace overview",
    description: "Check project progress, team membership and billing.",
    primary: projects,
    shortcuts: [billing, team, review],
  },
  Admin: {
    title: "Workspace administration",
    description: "Manage invitations, team membership and leave requests.",
    primary: team,
    shortcuts: [assignedApprovalAction, review, projects],
  },
  Manager: manager,
  "Team Lead": {
    ...manager,
    title: "Team delivery",
    description: "Review submitted tasks before handing them back or marking them done.",
  },
  Member: {
    title: "My work",
    description: "Check your assignments and deadlines.",
    primary: myWork,
    shortcuts: [overdue, messages, time],
  },
  Client: {
    title: "Project workspace",
    description: "Open shared projects, conversations and files.",
    primary: sharedProjects,
    shortcuts: [messages, files, calendar],
  },
};

export type HomeMetrics = Partial<Record<Metric, number | null>>;
export const roleHome = (role: UserRole) => HOMES[role] ?? HOMES.Member;

export function actionMetric(action: HomeAction, metrics: HomeMetrics): number | null {
  return action.metric ? metrics[action.metric] ?? null : null;
}

