import type { z } from "zod";

export const MCP_MODULES = [
  "workspaces",
  "team",
  "projects",
  "tasks",
  "channels",
  "calendar",
  "reminders",
  "files",
  "sops",
  "time_entries",
  "notifications",
  "reports",
] as const;

export type McpModuleId = (typeof MCP_MODULES)[number];

export interface McpModuleMeta {
  id: McpModuleId;
  label: string;
  description: string;
}

export const MCP_MODULE_META: McpModuleMeta[] = [
  { id: "workspaces", label: "Workspaces & Settings", description: "Manage workspaces, branding, and MCP configuration" },
  { id: "team", label: "Team & Invites", description: "View members, update presence status, and manage invitations" },
  { id: "projects", label: "Projects", description: "Create, update, delete projects and manage project members" },
  { id: "tasks", label: "Tasks & Kanban", description: "Tasks, Kanban columns, drag/move placement, subtasks, comments" },
  { id: "channels", label: "Channels & Messages", description: "Channels, DMs, messages, reactions, and unread counts" },
  { id: "calendar", label: "Calendar & Meetings", description: "Events, schedules, participants, and invite responses" },
  { id: "reminders", label: "Reminders", description: "Create, complete, snooze, and manage recurring reminders" },
  { id: "files", label: "Files & Recordings", description: "Folders, file metadata, cascade deletes, and screen recordings" },
  { id: "sops", label: "SOPs & Knowledge", description: "Standard operating procedures and documentation" },
  { id: "time_entries", label: "Time Tracking", description: "Track and manage work hours per project and task" },
  { id: "notifications", label: "Notifications & Clients", description: "Read/mark notifications and manage workspace clients" },
  { id: "reports", label: "Reports & Activity", description: "Workspace overview metrics and audit activity logs" },
];

export interface McpConfig {
  enabled: boolean;
  readOnly: boolean;
  token: string;
  defaultWorkspaceId: string;
  allowedModules: Record<McpModuleId, boolean>;
  updatedAt: string;
}

export interface McpAuditEntry {
  id: string;
  timestamp: string;
  tool: string;
  module: McpModuleId;
  mode: "read" | "write";
  status: "ok" | "error" | "denied";
  durationMs: number;
  argsSummary: string;
  error?: string;
}

export interface QueryBuilderSurface {
  select(cols?: string): QueryBuilderSurface;
  insert(rows: any): QueryBuilderSurface;
  update(values: any): QueryBuilderSurface;
  delete(): QueryBuilderSurface;
  upsert(row: any, opts?: any): QueryBuilderSurface;
  eq(col: string, val: any): QueryBuilderSurface;
  neq(col: string, val: any): QueryBuilderSurface;
  in(col: string, val: any[]): QueryBuilderSurface;
  is(col: string, val: any): QueryBuilderSurface;
  filter(col: string, op: string, val: any): QueryBuilderSurface;
  order(col: string, opts?: { ascending?: boolean }): QueryBuilderSurface;
  limit(n: number): QueryBuilderSurface;
  range(from: number, to: number): QueryBuilderSurface;
  single(): QueryBuilderSurface;
  maybeSingle(): QueryBuilderSurface;
  then<TResult1 = any, TResult2 = never>(
    onfulfilled?: ((value: any) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2>;
}

export interface McpBackendClient {
  auth: {
    getUser(): Promise<{ data: { user: any }; error: any }>;
  };
  from(table: string): QueryBuilderSurface;
}

export interface McpExecutionContext {
  client: McpBackendClient;
  config: McpConfig;
  workspaceId?: string;
  onAudit?: (entry: McpAuditEntry) => void;
  onConfigUpdate?: (next: McpConfig) => Promise<McpConfig> | McpConfig;
}

export interface McpToolDefinition<TShape extends z.ZodRawShape = z.ZodRawShape> {
  name: string;
  title: string;
  description: string;
  module: McpModuleId;
  mode: "read" | "write";
  inputSchema: TShape;
  sampleArgs?: Record<string, unknown>;
  handler: (args: any, ctx: McpExecutionContext) => Promise<any>;
}

export function createDefaultAllowedModules(enabled = true): Record<McpModuleId, boolean> {
  return MCP_MODULES.reduce((acc, mod) => {
    acc[mod] = enabled;
    return acc;
  }, {} as Record<McpModuleId, boolean>);
}

export function generateMcpToken(): string {
  const randomPart =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID().replace(/-/g, "")
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`;
  return `fs_mcp_${randomPart}`;
}

export function createDefaultMcpConfig(overrides?: Partial<McpConfig>): McpConfig {
  return {
    enabled: overrides?.enabled ?? true,
    readOnly: overrides?.readOnly ?? false,
    token: overrides?.token || "fs_mcp_dev_local_token_2026",
    defaultWorkspaceId: overrides?.defaultWorkspaceId || "ws_flowsync_main",
    allowedModules: {
      ...createDefaultAllowedModules(true),
      ...(overrides?.allowedModules || {}),
    },
    updatedAt: overrides?.updatedAt || new Date().toISOString(),
  };
}
