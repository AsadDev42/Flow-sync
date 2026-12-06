import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { executeFlowsyncTool, FLOWSYNC_MCP_TOOLS } from "../src/lib/mcp/tools";
import type { McpAuditEntry, McpBackendClient, McpConfig } from "../src/lib/mcp/types";

export interface McpServerFactoryOptions {
  client: McpBackendClient;
  getConfig: () => McpConfig;
  onAudit?: (entry: McpAuditEntry) => void;
  workspaceId?: string;
}

export function createFlowsyncMcpServer(options: McpServerFactoryOptions): McpServer {
  const server = new McpServer({
    name: "flowsync-mcp",
    version: "1.0.0",
  });

  // Register all platform tools from the shared Flow-sync tool registry
  for (const tool of FLOWSYNC_MCP_TOOLS) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: `[${tool.module}/${tool.mode}] ${tool.description}`,
        inputSchema: tool.inputSchema,
      },
      async (args: Record<string, unknown>) => {
        const result = await executeFlowsyncTool(tool.name, args ?? {}, {
          client: options.client,
          config: options.getConfig(),
          workspaceId: options.workspaceId,
          onAudit: options.onAudit,
        });

        if (!result.ok) {
          return {
            isError: true,
            content: [{ type: "text" as const, text: JSON.stringify({ error: result.error, tool: tool.name }, null, 2) }],
          };
        }

        return {
          content: [{ type: "text" as const, text: JSON.stringify(result.data, null, 2) }],
        };
      },
    );
  }

  // Register MCP Resources for direct context reading
  const resourceMap: Array<{ name: string; uri: string; description: string; toolName: string }> = [
    { name: "workspace-overview", uri: "flowsync://workspace/overview", description: "Live Flow-sync workspace metrics and upcoming items", toolName: "get_workspace_overview" },
    { name: "workspace-projects", uri: "flowsync://workspace/projects", description: "All projects in the active workspace", toolName: "list_projects" },
    { name: "workspace-tasks", uri: "flowsync://workspace/tasks", description: "All tasks across the active workspace", toolName: "list_tasks" },
    { name: "workspace-channels", uri: "flowsync://workspace/channels", description: "Workspace channels list", toolName: "list_channels" },
    { name: "workspace-calendar", uri: "flowsync://workspace/calendar", description: "Scheduled calendar events", toolName: "list_calendar_events" },
    { name: "workspace-reminders", uri: "flowsync://workspace/reminders", description: "User reminders", toolName: "list_reminders" },
    { name: "workspace-sops", uri: "flowsync://workspace/sops", description: "SOP documents", toolName: "list_sops" },
  ];

  for (const res of resourceMap) {
    server.registerResource(
      res.name,
      res.uri,
      { description: res.description, mimeType: "application/json" },
      async () => {
        const result = await executeFlowsyncTool(res.toolName, {}, {
          client: options.client,
          config: options.getConfig(),
          workspaceId: options.workspaceId,
          onAudit: options.onAudit,
        });
        return {
          contents: [
            {
              uri: res.uri,
              mimeType: "application/json",
              text: JSON.stringify(result.ok ? result.data : { error: result.error }, null, 2),
            },
          ],
        };
      },
    );
  }

  // Register helpful workflow Prompts
  server.registerPrompt(
    "daily_standup",
    {
      title: "Daily Standup Summary",
      description: "Summarize active tasks, overdue reminders, and upcoming meetings for today's standup.",
      argsSchema: { workspace_id: z.string().optional() },
    },
    async ({ workspace_id }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `Use get_workspace_overview, list_tasks, list_calendar_events, and list_reminders${workspace_id ? ` for workspace_id="${workspace_id}"` : ""} and produce a crisp daily standup summary: Yesterday, Today, Blockers, and Upcoming Meetings.`,
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    "sprint_triage",
    {
      title: "Sprint & Kanban Triage",
      description: "Review all To Do, In Progress, and Urgent tasks and propose priority adjustments.",
      argsSchema: { project_id: z.string().optional() },
    },
    async ({ project_id }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `Use list_projects and list_tasks${project_id ? ` (project_id="${project_id}")` : ""} to identify high/urgent tasks, bottlenecks in In Review, and suggest concrete move_task or update_task actions.`,
          },
        },
      ],
    }),
  );

  return server;
}
