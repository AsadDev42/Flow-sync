import { nextTaskStepPosition, sortTaskSteps, taskStepCompletionPatch } from "../taskSteps";
import { z } from "zod";
import { nextDueDate } from "../recurrence";
import {
  type McpAuditEntry,
  type McpBackendClient,
  type McpConfig,
  type McpExecutionContext,
  type McpToolDefinition,
} from "./types";

function unwrap<T>(res: { data: T; error: any }, fallbackMsg = "Operation failed"): T {
  if (res.error) throw new Error(res.error.message || String(res.error));
  return res.data;
}

async function getActor(client: McpBackendClient) {
  const { data } = await client.auth.getUser();
  return data?.user ?? { id: "usr_asad_01", email: "pixel2tech42@gmail.com" };
}

function resolveWs(args: { workspace_id?: string }, ctx: McpExecutionContext): string {
  return args.workspace_id || ctx.workspaceId || ctx.config.defaultWorkspaceId || "ws_flowsync_main";
}

function summarizeArgs(args: Record<string, unknown>): string {
  try {
    const raw = JSON.stringify(args);
    return raw.length > 160 ? `${raw.slice(0, 157)}...` : raw;
  } catch {
    return "{}";
  }
}

async function recordActivity(
  client: McpBackendClient,
  workspaceId: string,
  action: string,
  entityType: string,
  entityId: string,
  details: Record<string, unknown> = {},
) {
  try {
    const user = await getActor(client);
    await client.from("activity_logs").insert([
      {
        workspace_id: workspaceId,
        user_id: user.id,
        action,
        entity_type: entityType,
        entity_id: entityId,
        details,
      },
    ]);
  } catch {
    // Activity logging is best-effort and must not fail tool execution
  }
}

function calcProgress(tasks: Array<{ status?: string | null }>) {
  const total = tasks.length;
  const done = tasks.filter((t) => (t.status ?? "").toLowerCase() === "done").length;
  return { total, done, percent: total ? Math.round((done / total) * 100) : 0 };
}

async function listByWorkspace(client: McpBackendClient, table: string, workspaceId: string, orderCol = "created_at", ascending = false) {
  const res = await client.from(table).select("*").eq("workspace_id", workspaceId).order(orderCol, { ascending });
  return unwrap<any[]>(res) ?? [];
}

async function createInTable(client: McpBackendClient, table: string, row: Record<string, any>) {
  const res = await client.from(table).insert([row]).select().single();
  return unwrap<any>(res);
}

async function updateById(client: McpBackendClient, table: string, id: string, patch: Record<string, any>) {
  const res = await client.from(table).update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id).select();
  const rows = unwrap<any[]>(res);
  if (!rows || rows.length === 0) throw new Error(`Record not found in ${table}: ${id}`);
  return rows[0];
}

async function deleteById(client: McpBackendClient, table: string, id: string) {
  const res = await client.from(table).delete().eq("id", id);
  unwrap(res);
  return { deleted: true, id, table };
}

function cleanPatch<T extends Record<string, any>>(obj: T, keys: string[]): Record<string, any> {
  const out: Record<string, any> = {};
  for (const k of keys) {
    if (obj[k] !== undefined) out[k] = obj[k];
  }
  return out;
}

const wsSchema = {
  workspace_id: z.string().optional().describe("Workspace ID (defaults to active/default workspace)"),
};

export const FLOWSYNC_MCP_TOOLS: McpToolDefinition[] = [
  // ── 1. Workspaces & Settings ───────────────────────────────────────────────
  {
    name: "list_workspaces",
    title: "List Workspaces",
    description: "List all Flow-sync workspaces available to the current user.",
    module: "workspaces",
    mode: "read",
    inputSchema: {},
    sampleArgs: {},
    handler: async (_args, ctx) => unwrap<any[]>(await ctx.client.from("workspaces").select("*")) ?? [],
  },
  {
    name: "get_workspace",
    title: "Get Workspace",
    description: "Get full details and settings for a workspace.",
    module: "workspaces",
    mode: "read",
    inputSchema: { ...wsSchema },
    sampleArgs: { workspace_id: "ws_flowsync_main" },
    handler: async (args, ctx) => {
      const wsId = resolveWs(args, ctx);
      const workspace = unwrap<any>(await ctx.client.from("workspaces").select("*").eq("id", wsId).maybeSingle());
      if (!workspace) throw new Error(`Workspace not found: ${wsId}`);
      const settings = unwrap<any>(await ctx.client.from("workspace_settings").select("*").eq("workspace_id", wsId).maybeSingle());
      return { workspace, settings: settings?.settings ?? workspace.appearance ?? {} };
    },
  },
  {
    name: "create_workspace",
    title: "Create Workspace",
    description: "Create a new Flow-sync workspace with optional branding colors.",
    module: "workspaces",
    mode: "write",
    inputSchema: {
      name: z.string().min(1).describe("Workspace display name"),
      brandColor: z.string().optional().describe("Primary brand hex or Tailwind class"),
      accentColor: z.string().optional().describe("Accent hex or Tailwind class"),
    },
    sampleArgs: { name: "Engineering Hub", brandColor: "#2563eb" },
    handler: async (args, ctx) => {
      const initials = args.name
        .split(/\s+/)
        .filter(Boolean)
        .map((s: string) => s[0])
        .join("")
        .slice(0, 2)
        .toUpperCase() || "WS";
      const ws = await createInTable(ctx.client, "workspaces", {
        name: args.name,
        initials,
        color: "bg-blue-600 text-white",
        brandColor: args.brandColor || "#2563eb",
        accentColor: args.accentColor || "#3b82f6",
        appearance: { themeMode: "dark", font: "Inter", density: "Comfortable", sidebarLayout: "Standard" },
      });
      await createInTable(ctx.client, "channels", {
        workspace_id: ws.id,
        name: "general",
        description: "Workspace-wide announcements and chat",
        is_direct: false,
      });
      await recordActivity(ctx.client, ws.id, `Created workspace "${ws.name}"`, "workspace", ws.id);
      return ws;
    },
  },
  {
    name: "update_workspace",
    title: "Update Workspace",
    description: "Update workspace name, brand colors, or appearance preferences.",
    module: "workspaces",
    mode: "write",
    inputSchema: {
      ...wsSchema,
      name: z.string().optional(),
      brandColor: z.string().optional(),
      accentColor: z.string().optional(),
      appearance: z.record(z.string(), z.unknown()).optional(),
    },
    sampleArgs: { workspace_id: "ws_flowsync_main", name: "FlowSync Workspace" },
    handler: async (args, ctx) => {
      const wsId = resolveWs(args, ctx);
      const patch = cleanPatch(args, ["name", "brandColor", "accentColor", "appearance"]);
      return updateById(ctx.client, "workspaces", wsId, patch);
    },
  },
  {
    name: "get_mcp_config",
    title: "Get MCP Config",
    description: "Inspect the current Flow-sync MCP server configuration (token masked) and enabled modules.",
    module: "workspaces",
    mode: "read",
    inputSchema: {},
    sampleArgs: {},
    handler: async (_args, ctx) => ({
      ...ctx.config,
      token: ctx.config.token ? `${ctx.config.token.slice(0, 10)}...${ctx.config.token.slice(-4)}` : "",
    }),
  },

  // ── 2. Team, Profiles & Invites ────────────────────────────────────────────
  {
    name: "list_team_members",
    title: "List Team Members",
    description: "List workspace members with their profiles, roles, and presence status.",
    module: "team",
    mode: "read",
    inputSchema: { ...wsSchema },
    sampleArgs: { workspace_id: "ws_flowsync_main" },
    handler: async (args, ctx) => {
      const wsId = resolveWs(args, ctx);
      const members = unwrap<any[]>(await ctx.client.from("workspace_members").select("*").eq("workspace_id", wsId)) ?? [];
      const profiles = unwrap<any[]>(await ctx.client.from("profiles").select("*")) ?? [];
      const profileMap = new Map(profiles.map((p) => [p.id, p]));
      return members.map((m) => ({
        ...m,
        profile: m.profiles ?? profileMap.get(m.user_id) ?? null,
      }));
    },
  },
  {
    name: "get_profile",
    title: "Get Profile",
    description: "Get a user's profile (defaults to the current authenticated user).",
    module: "team",
    mode: "read",
    inputSchema: {
      user_id: z.string().optional().describe("Target user ID"),
    },
    sampleArgs: {},
    handler: async (args, ctx) => {
      const user = await getActor(ctx.client);
      const uid = args.user_id || user.id;
      const profile = unwrap<any>(await ctx.client.from("profiles").select("*").eq("id", uid).maybeSingle());
      return profile ?? user;
    },
  },
  {
    name: "update_user_status",
    title: "Update User Status",
    description: "Update a team member's shift/presence status (Online, Working, In Meeting, Away, Offline).",
    module: "team",
    mode: "write",
    inputSchema: {
      user_id: z.string().optional(),
      status: z.enum(["Online", "Working", "In Meeting", "Away", "Offline"]),
    },
    sampleArgs: { status: "Working" },
    handler: async (args, ctx) => {
      const user = await getActor(ctx.client);
      const uid = args.user_id || user.id;
      return updateById(ctx.client, "profiles", uid, { status: args.status });
    },
  },
  {
    name: "list_invites",
    title: "List Workspace Invites",
    description: "List pending, accepted, or declined workspace invitations.",
    module: "team",
    mode: "read",
    inputSchema: { ...wsSchema },
    sampleArgs: { workspace_id: "ws_flowsync_main" },
    handler: async (args, ctx) => listByWorkspace(ctx.client, "workspace_invites", resolveWs(args, ctx)),
  },
  {
    name: "create_invite",
    title: "Invite Team Member",
    description: "Create a workspace invitation for a new team member.",
    module: "team",
    mode: "write",
    inputSchema: {
      ...wsSchema,
      email: z.string().email(),
      name: z.string().optional(),
      role: z.string().default("Member"),
    },
    sampleArgs: { email: "new.dev@flowsync.dev", name: "Hamza Tariq", role: "Member" },
    handler: async (args, ctx) => {
      const wsId = resolveWs(args, ctx);
      const actor = await getActor(ctx.client);
      const token = `inv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      const invite = await createInTable(ctx.client, "workspace_invites", {
        workspace_id: wsId,
        email: args.email,
        name: args.name || args.email.split("@")[0],
        role: args.role || "Member",
        invited_by: actor.id,
        token,
        status: "Pending",
        resend_count: 0,
      });
      await recordActivity(ctx.client, wsId, `Invited ${args.email} as ${args.role || "Member"}`, "invite", invite.id);
      return invite;
    },
  },
  {
    name: "revoke_invite",
    title: "Revoke Invite",
    description: "Revoke/delete a workspace invitation by ID.",
    module: "team",
    mode: "write",
    inputSchema: { invite_id: z.string().min(1) },
    sampleArgs: { invite_id: "id_example" },
    handler: async (args, ctx) => deleteById(ctx.client, "workspace_invites", args.invite_id),
  },

  // ── 3. Projects ────────────────────────────────────────────────────────────
  {
    name: "list_projects",
    title: "List Projects",
    description: "List all projects in a workspace along with computed task progress.",
    module: "projects",
    mode: "read",
    inputSchema: {
      ...wsSchema,
      status: z.string().optional().describe("Filter by status (Active, Planning, Completed, On Hold)"),
    },
    sampleArgs: { workspace_id: "ws_flowsync_main" },
    handler: async (args, ctx) => {
      const wsId = resolveWs(args, ctx);
      let projects = await listByWorkspace(ctx.client, "projects", wsId);
      if (args.status) {
        projects = projects.filter((p) => (p.status || "").toLowerCase() === args.status.toLowerCase());
      }
      const allTasks = unwrap<any[]>(await ctx.client.from("tasks").select("id, project_id, status")) ?? [];
      return projects.map((p) => ({
        ...p,
        task_progress: calcProgress(allTasks.filter((t) => t.project_id === p.id)),
      }));
    },
  },
  {
    name: "create_project",
    title: "Create Project",
    description: "Create a new project in the workspace and ensure default Kanban columns exist.",
    module: "projects",
    mode: "write",
    inputSchema: {
      ...wsSchema,
      name: z.string().min(1),
      description: z.string().optional(),
      status: z.enum(["Planning", "Active", "On Hold", "Completed"]).default("Active"),
      due_date: z.string().optional(),
      owner_id: z.string().optional(),
    },
    sampleArgs: { name: "MCP Integration Rollout", description: "Connect Flow-sync with AI agents", status: "Active" },
    handler: async (args, ctx) => {
      const wsId = resolveWs(args, ctx);
      const actor = await getActor(ctx.client);
      const project = await createInTable(ctx.client, "projects", {
        workspace_id: wsId,
        name: args.name,
        description: args.description || "",
        status: args.status || "Active",
        progress: 0,
        owner_id: args.owner_id || actor.id,
        due_date: args.due_date || null,
      });
      const defaultCols = ["To Do", "In Progress", "In Review", "Done"];
      for (let i = 0; i < defaultCols.length; i++) {
        await createInTable(ctx.client, "kanban_columns", {
          project_id: project.id,
          workspace_id: wsId,
          name: defaultCols[i],
          status_key: defaultCols[i],
          position: i,
        });
      }
      await recordActivity(ctx.client, wsId, `Created project "${project.name}"`, "project", project.id);
      return project;
    },
  },
  {
    name: "update_project",
    title: "Update Project",
    description: "Update an existing project's name, description, status, progress, or due date.",
    module: "projects",
    mode: "write",
    inputSchema: {
      project_id: z.string().min(1),
      name: z.string().optional(),
      description: z.string().optional(),
      status: z.string().optional(),
      progress: z.number().min(0).max(100).optional(),
      due_date: z.string().nullable().optional(),
    },
    sampleArgs: { project_id: "proj_01", status: "Active", progress: 90 },
    handler: async (args, ctx) => {
      const patch = cleanPatch(args, ["name", "description", "status", "progress", "due_date"]);
      return updateById(ctx.client, "projects", args.project_id, patch);
    },
  },
  {
    name: "delete_project",
    title: "Delete Project",
    description: "Delete a project by ID.",
    module: "projects",
    mode: "write",
    inputSchema: { project_id: z.string().min(1) },
    sampleArgs: { project_id: "proj_example" },
    handler: async (args, ctx) => deleteById(ctx.client, "projects", args.project_id),
  },
  {
    name: "list_project_members",
    title: "List Project Members",
    description: "List members assigned to a project.",
    module: "projects",
    mode: "read",
    inputSchema: { project_id: z.string().min(1) },
    sampleArgs: { project_id: "proj_01" },
    handler: async (args, ctx) => unwrap<any[]>(await ctx.client.from("project_members").select("*").eq("project_id", args.project_id)) ?? [],
  },
  {
    name: "add_project_member",
    title: "Add Project Member",
    description: "Add a user to a project.",
    module: "projects",
    mode: "write",
    inputSchema: {
      project_id: z.string().min(1),
      user_id: z.string().min(1),
      ...wsSchema,
    },
    sampleArgs: { project_id: "proj_01", user_id: "usr_sarah_02" },
    handler: async (args, ctx) => {
      const wsId = resolveWs(args, ctx);
      const existing = unwrap<any>(
        await ctx.client.from("project_members").select("*").eq("project_id", args.project_id).eq("user_id", args.user_id).maybeSingle(),
      );
      if (existing) return existing;
      return createInTable(ctx.client, "project_members", {
        project_id: args.project_id,
        user_id: args.user_id,
        workspace_id: wsId,
      });
    },
  },
  {
    name: "remove_project_member",
    title: "Remove Project Member",
    description: "Remove a project_members record by ID.",
    module: "projects",
    mode: "write",
    inputSchema: { membership_id: z.string().min(1) },
    sampleArgs: { membership_id: "pm_example" },
    handler: async (args, ctx) => deleteById(ctx.client, "project_members", args.membership_id),
  },

  // ── 4. Tasks, Kanban, Subtasks & Comments ──────────────────────────────────
  {
    name: "list_tasks",
    title: "List Tasks",
    description: "List tasks across a workspace or filtered by project, status, priority, or assignee.",
    module: "tasks",
    mode: "read",
    inputSchema: {
      ...wsSchema,
      project_id: z.string().optional(),
      status: z.string().optional(),
      priority: z.string().optional(),
      assignee_id: z.string().optional(),
    },
    sampleArgs: { workspace_id: "ws_flowsync_main" },
    handler: async (args, ctx) => {
      const wsId = resolveWs(args, ctx);
      let tasks: any[];
      if (args.project_id) {
        tasks = unwrap<any[]>(await ctx.client.from("tasks").select("*").eq("project_id", args.project_id).order("position", { ascending: true })) ?? [];
      } else {
        const projects = await listByWorkspace(ctx.client, "projects", wsId);
        const projectIds = new Set(projects.map((p) => p.id));
        const all = unwrap<any[]>(await ctx.client.from("tasks").select("*").order("position", { ascending: true })) ?? [];
        tasks = all.filter((t) => t.workspace_id === wsId || projectIds.has(t.project_id));
      }
      if (args.status) tasks = tasks.filter((t) => (t.status || "").toLowerCase() === args.status.toLowerCase());
      if (args.priority) tasks = tasks.filter((t) => (t.priority || "").toLowerCase() === args.priority.toLowerCase());
      if (args.assignee_id) tasks = tasks.filter((t) => t.assignee_id === args.assignee_id);
      return tasks;
    },
  },
  {
    name: "create_task",
    title: "Create Task",
    description: "Create a new task in a project (or default first project in the workspace).",
    module: "tasks",
    mode: "write",
    inputSchema: {
      ...wsSchema,
      project_id: z.string().optional().describe("Project ID (defaults to first workspace project)"),
      title: z.string().min(1),
      description: z.string().optional(),
      status: z.string().default("To Do"),
      priority: z.enum(["Low", "Medium", "High", "Urgent"]).default("Medium"),
      assignee_id: z.string().optional(),
      due_date: z.string().optional(),
      tags: z.array(z.string()).optional(),
    },
    sampleArgs: { project_id: "proj_01", title: "Verify MCP task creation live", priority: "High", status: "To Do" },
    handler: async (args, ctx) => {
      const wsId = resolveWs(args, ctx);
      let projectId = args.project_id;
      if (!projectId) {
        const projects = await listByWorkspace(ctx.client, "projects", wsId);
        if (!projects.length) throw new Error("No projects exist in workspace; create a project first.");
        projectId = projects[0].id;
      }
      const actor = await getActor(ctx.client);
      const existing = unwrap<any[]>(await ctx.client.from("tasks").select("id").eq("project_id", projectId)) ?? [];
      const task = await createInTable(ctx.client, "tasks", {
        workspace_id: wsId,
        project_id: projectId,
        title: args.title,
        description: args.description || "",
        status: args.status || "To Do",
        column: args.status || "To Do",
        priority: args.priority || "Medium",
        assignee_id: args.assignee_id || actor.id,
        due_date: args.due_date || null,
        tags: args.tags || [],
        position: existing.length,
      });
      await recordActivity(ctx.client, wsId, `Created task "${task.title}"`, "task", task.id);
      return task;
    },
  },
  {
    name: "update_task",
    title: "Update Task",
    description: "Update a task's title, description, status, priority, assignee, tags, or due date.",
    module: "tasks",
    mode: "write",
    inputSchema: {
      task_id: z.string().min(1),
      title: z.string().optional(),
      description: z.string().optional(),
      status: z.string().optional(),
      priority: z.enum(["Low", "Medium", "High", "Urgent"]).optional(),
      assignee_id: z.string().nullable().optional(),
      due_date: z.string().nullable().optional(),
      tags: z.array(z.string()).optional(),
    },
    sampleArgs: { task_id: "task_01", status: "In Review", priority: "Urgent" },
    handler: async (args, ctx) => {
      const patch = cleanPatch(args, ["title", "description", "status", "priority", "assignee_id", "due_date", "tags"]);
      if (patch.status) patch.column = patch.status;
      return updateById(ctx.client, "tasks", args.task_id, patch);
    },
  },
  {
    name: "move_task",
    title: "Move Task on Kanban",
    description: "Move a task to another status/column and/or position on the Kanban board.",
    module: "tasks",
    mode: "write",
    inputSchema: {
      task_id: z.string().min(1),
      status: z.string().min(1),
      column_id: z.string().optional(),
      position: z.number().int().min(0).optional(),
    },
    sampleArgs: { task_id: "task_01", status: "Done", position: 0 },
    handler: async (args, ctx) => {
      const patch: Record<string, any> = { status: args.status, column: args.status };
      if (args.column_id !== undefined) patch.column_id = args.column_id;
      if (args.position !== undefined) patch.position = args.position;
      return updateById(ctx.client, "tasks", args.task_id, patch);
    },
  },
  {
    name: "delete_task",
    title: "Delete Task",
    description: "Delete a task by ID.",
    module: "tasks",
    mode: "write",
    inputSchema: { task_id: z.string().min(1) },
    sampleArgs: { task_id: "task_example" },
    handler: async (args, ctx) => deleteById(ctx.client, "tasks", args.task_id),
  },
  {
    name: "list_kanban_columns",
    title: "List Kanban Columns",
    description: "List Kanban columns for a project (creates default 4 columns if empty).",
    module: "tasks",
    mode: "read",
    inputSchema: { project_id: z.string().min(1), ...wsSchema },
    sampleArgs: { project_id: "proj_01" },
    handler: async (args, ctx) => {
      const cols = unwrap<any[]>(await ctx.client.from("kanban_columns").select("*").eq("project_id", args.project_id).order("position", { ascending: true })) ?? [];
      if (cols.length > 0) return cols;
      const wsId = resolveWs(args, ctx);
      const created: any[] = [];
      for (const [i, name] of ["To Do", "In Progress", "In Review", "Done"].entries()) {
        created.push(
          await createInTable(ctx.client, "kanban_columns", {
            project_id: args.project_id,
            workspace_id: wsId,
            name,
            status_key: name,
            position: i,
          }),
        );
      }
      return created;
    },
  },
  {
    name: "create_kanban_column",
    title: "Create Kanban Column",
    description: "Add a custom Kanban column to a project.",
    module: "tasks",
    mode: "write",
    inputSchema: {
      project_id: z.string().min(1),
      name: z.string().min(1),
      status_key: z.string().optional(),
      position: z.number().int().optional(),
      ...wsSchema,
    },
    sampleArgs: { project_id: "proj_01", name: "QA Ready" },
    handler: async (args, ctx) => {
      const existing = unwrap<any[]>(await ctx.client.from("kanban_columns").select("id").eq("project_id", args.project_id)) ?? [];
      return createInTable(ctx.client, "kanban_columns", {
        project_id: args.project_id,
        workspace_id: resolveWs(args, ctx),
        name: args.name,
        status_key: args.status_key || args.name,
        position: args.position ?? existing.length,
      });
    },
  },
  {
    name: "list_subtasks",
    title: "List Subtasks",
    description: "List subtasks belonging to a task.",
    module: "tasks",
    mode: "read",
    inputSchema: { task_id: z.string().min(1) },
    sampleArgs: { task_id: "task_01" },
    handler: async (args, ctx) => sortTaskSteps(unwrap<any[]>(await ctx.client.from("subtasks").select("*").eq("task_id", args.task_id)) ?? []),
  },
  {
    name: "create_subtask",
    title: "Create Subtask",
    description: "Add a checklist subtask to a task.",
    module: "tasks",
    mode: "write",
    inputSchema: {
      task_id: z.string().min(1),
      title: z.string().min(1),
      is_completed: z.boolean().default(false),
      ...wsSchema,
    },
    sampleArgs: { task_id: "task_01", title: "Write unit tests" },
    handler: async (args, ctx) => {
      const existing = unwrap<any[]>(await ctx.client.from("subtasks").select("id, position").eq("task_id", args.task_id)) ?? [];
      return createInTable(ctx.client, "subtasks", {
        task_id: args.task_id,
        workspace_id: resolveWs(args, ctx),
        title: args.title,
        ...taskStepCompletionPatch(args.is_completed ?? false),
        position: nextTaskStepPosition(existing),
      });
    },
  },
  {
    name: "update_subtask",
    title: "Update Subtask",
    description: "Toggle completion or rename a subtask.",
    module: "tasks",
    mode: "write",
    inputSchema: {
      subtask_id: z.string().min(1),
      title: z.string().optional(),
      is_completed: z.boolean().optional(),
    },
    sampleArgs: { subtask_id: "sub_example", is_completed: true },
    handler: async (args, ctx) => {
      const patch = cleanPatch(args, ["title", "is_completed"]);
      if (args.is_completed !== undefined) Object.assign(patch, taskStepCompletionPatch(args.is_completed));
      return updateById(ctx.client, "subtasks", args.subtask_id, patch);
    },
  },
  {
    name: "list_task_comments",
    title: "List Task Comments",
    description: "List comments on a task.",
    module: "tasks",
    mode: "read",
    inputSchema: { task_id: z.string().min(1) },
    sampleArgs: { task_id: "task_01" },
    handler: async (args, ctx) => unwrap<any[]>(await ctx.client.from("task_comments").select("*").eq("task_id", args.task_id).order("created_at", { ascending: true })) ?? [],
  },
  {
    name: "add_task_comment",
    title: "Add Task Comment",
    description: "Post a comment on a task.",
    module: "tasks",
    mode: "write",
    inputSchema: {
      task_id: z.string().min(1),
      content: z.string().min(1),
      ...wsSchema,
    },
    sampleArgs: { task_id: "task_01", content: "Reviewed via Flow-sync MCP." },
    handler: async (args, ctx) => {
      const actor = await getActor(ctx.client);
      return createInTable(ctx.client, "task_comments", {
        task_id: args.task_id,
        workspace_id: resolveWs(args, ctx),
        user_id: actor.id,
        content: args.content,
      });
    },
  },

  // ── 5. Channels & Messages ─────────────────────────────────────────────────
  {
    name: "list_channels",
    title: "List Channels",
    description: "List workspace channels (or direct message threads when include_direct=true).",
    module: "channels",
    mode: "read",
    inputSchema: {
      ...wsSchema,
      include_direct: z.boolean().default(false),
    },
    sampleArgs: { workspace_id: "ws_flowsync_main" },
    handler: async (args, ctx) => {
      const channels = await listByWorkspace(ctx.client, "channels", resolveWs(args, ctx), "created_at", true);
      return args.include_direct ? channels : channels.filter((c) => !c.is_direct);
    },
  },
  {
    name: "create_channel",
    title: "Create Channel",
    description: "Create a new public, private, or direct message channel.",
    module: "channels",
    mode: "write",
    inputSchema: {
      ...wsSchema,
      name: z.string().min(1),
      description: z.string().optional(),
      is_private: z.boolean().default(false),
      is_direct: z.boolean().default(false),
    },
    sampleArgs: { name: "mcp-updates", description: "Automated MCP and AI notifications" },
    handler: async (args, ctx) => {
      const wsId = resolveWs(args, ctx);
      const actor = await getActor(ctx.client);
      const channel = await createInTable(ctx.client, "channels", {
        workspace_id: wsId,
        name: args.name,
        description: args.description || "",
        is_private: args.is_private ?? false,
        is_direct: args.is_direct ?? false,
        created_by: actor.id,
      });
      await createInTable(ctx.client, "channel_members", {
        channel_id: channel.id,
        user_id: actor.id,
        workspace_id: wsId,
      });
      return channel;
    },
  },
  {
    name: "update_channel",
    title: "Update Channel",
    description: "Rename or update a channel's description or privacy.",
    module: "channels",
    mode: "write",
    inputSchema: {
      channel_id: z.string().min(1),
      name: z.string().optional(),
      description: z.string().optional(),
      is_private: z.boolean().optional(),
    },
    sampleArgs: { channel_id: "chan_01", description: "Company announcements and MCP alerts" },
    handler: async (args, ctx) => updateById(ctx.client, "channels", args.channel_id, cleanPatch(args, ["name", "description", "is_private"])),
  },
  {
    name: "delete_channel",
    title: "Delete Channel",
    description: "Delete a channel by ID.",
    module: "channels",
    mode: "write",
    inputSchema: { channel_id: z.string().min(1) },
    sampleArgs: { channel_id: "chan_example" },
    handler: async (args, ctx) => deleteById(ctx.client, "channels", args.channel_id),
  },
  {
    name: "list_messages",
    title: "List Messages",
    description: "List messages in a channel ordered chronologically.",
    module: "channels",
    mode: "read",
    inputSchema: {
      channel_id: z.string().min(1),
      limit: z.number().int().min(1).max(200).default(50),
    },
    sampleArgs: { channel_id: "chan_01", limit: 20 },
    handler: async (args, ctx) => {
      const msgs = unwrap<any[]>(
        await ctx.client.from("messages").select("*").eq("channel_id", args.channel_id).order("created_at", { ascending: true }),
      ) ?? [];
      return msgs.slice(-(args.limit || 50));
    },
  },
  {
    name: "send_message",
    title: "Send Message",
    description: "Post a message into a Flow-sync channel or DM thread.",
    module: "channels",
    mode: "write",
    inputSchema: {
      channel_id: z.string().min(1),
      content: z.string().min(1),
      parent_id: z.string().optional().describe("Optional parent message ID for thread replies"),
      ...wsSchema,
    },
    sampleArgs: { channel_id: "chan_01", content: "Hello from Flow-sync MCP!" },
    handler: async (args, ctx) => {
      const actor = await getActor(ctx.client);
      const chan = unwrap<any>(await ctx.client.from("channels").select("*").eq("id", args.channel_id).maybeSingle());
      const wsId = chan?.workspace_id || resolveWs(args, ctx);
      return createInTable(ctx.client, "messages", {
        channel_id: args.channel_id,
        workspace_id: wsId,
        user_id: actor.id,
        content: args.content,
        ...(args.parent_id ? { parent_id: args.parent_id } : {}),
      });
    },
  },
  {
    name: "update_message",
    title: "Update Message",
    description: "Edit an existing message's content.",
    module: "channels",
    mode: "write",
    inputSchema: { message_id: z.string().min(1), content: z.string().min(1) },
    sampleArgs: { message_id: "msg_01", content: "Updated message text" },
    handler: async (args, ctx) => updateById(ctx.client, "messages", args.message_id, { content: args.content, is_edited: true }),
  },
  {
    name: "delete_message",
    title: "Delete Message",
    description: "Delete a message by ID.",
    module: "channels",
    mode: "write",
    inputSchema: { message_id: z.string().min(1) },
    sampleArgs: { message_id: "msg_example" },
    handler: async (args, ctx) => deleteById(ctx.client, "messages", args.message_id),
  },
  {
    name: "toggle_message_reaction",
    title: "Toggle Message Reaction",
    description: "Add or remove an emoji reaction on a message.",
    module: "channels",
    mode: "write",
    inputSchema: { message_id: z.string().min(1), emoji: z.string().min(1) },
    sampleArgs: { message_id: "msg_01", emoji: "🚀" },
    handler: async (args, ctx) => {
      const actor = await getActor(ctx.client);
      const existing = unwrap<any>(
        await ctx.client.from("message_reactions").select("*").eq("message_id", args.message_id).eq("user_id", actor.id).eq("emoji", args.emoji).maybeSingle(),
      );
      if (existing) {
        await deleteById(ctx.client, "message_reactions", existing.id);
        return { toggled: "removed", message_id: args.message_id, emoji: args.emoji };
      }
      const created = await createInTable(ctx.client, "message_reactions", {
        message_id: args.message_id,
        user_id: actor.id,
        emoji: args.emoji,
      });
      return { toggled: "added", reaction: created };
    },
  },

  // ── 6. Calendar Events ─────────────────────────────────────────────────────
  {
    name: "list_calendar_events",
    title: "List Calendar Events",
    description: "List scheduled meetings and calendar events in a workspace.",
    module: "calendar",
    mode: "read",
    inputSchema: { ...wsSchema },
    sampleArgs: { workspace_id: "ws_flowsync_main" },
    handler: async (args, ctx) => listByWorkspace(ctx.client, "calendar_events", resolveWs(args, ctx), "start_time", true),
  },
  {
    name: "create_calendar_event",
    title: "Create Calendar Event",
    description: "Schedule a new meeting or calendar event.",
    module: "calendar",
    mode: "write",
    inputSchema: {
      ...wsSchema,
      title: z.string().min(1),
      description: z.string().optional(),
      start_time: z.string().describe("ISO 8601 start timestamp"),
      end_time: z.string().optional().describe("ISO 8601 end timestamp (defaults to +30m)"),
      location: z.string().optional(),
      participants: z.array(z.string()).optional(),
    },
    sampleArgs: {
      title: "MCP Architecture Sync",
      start_time: new Date(Date.now() + 3600_000).toISOString(),
      location: "Virtual Huddle",
    },
    handler: async (args, ctx) => {
      const wsId = resolveWs(args, ctx);
      const actor = await getActor(ctx.client);
      const startMs = Date.parse(args.start_time) || Date.now() + 3600_000;
      const endTime = args.end_time || new Date(startMs + 30 * 60_000).toISOString();
      const event = await createInTable(ctx.client, "calendar_events", {
        workspace_id: wsId,
        title: args.title,
        description: args.description || "",
        start_time: args.start_time,
        end_time: endTime,
        status: "Upcoming",
        location: args.location || "Virtual",
        organizer_id: actor.id,
      });
      for (const uid of args.participants || []) {
        await createInTable(ctx.client, "calendar_event_participants", {
          event_id: event.id,
          workspace_id: wsId,
          user_id: uid,
          status: "Pending",
        });
      }
      await recordActivity(ctx.client, wsId, `Scheduled event "${event.title}"`, "calendar", event.id);
      return event;
    },
  },
  {
    name: "update_calendar_event",
    title: "Update Calendar Event",
    description: "Update a calendar event's title, time, location, or status.",
    module: "calendar",
    mode: "write",
    inputSchema: {
      event_id: z.string().min(1),
      title: z.string().optional(),
      description: z.string().optional(),
      start_time: z.string().optional(),
      end_time: z.string().optional(),
      location: z.string().optional(),
      status: z.string().optional(),
    },
    sampleArgs: { event_id: "cal_01", location: "Google Meet" },
    handler: async (args, ctx) =>
      updateById(ctx.client, "calendar_events", args.event_id, cleanPatch(args, ["title", "description", "start_time", "end_time", "location", "status"])),
  },
  {
    name: "delete_calendar_event",
    title: "Delete Calendar Event",
    description: "Delete a calendar event by ID.",
    module: "calendar",
    mode: "write",
    inputSchema: { event_id: z.string().min(1) },
    sampleArgs: { event_id: "cal_example" },
    handler: async (args, ctx) => deleteById(ctx.client, "calendar_events", args.event_id),
  },

  // ── 7. Reminders ───────────────────────────────────────────────────────────
  {
    name: "list_reminders",
    title: "List Reminders",
    description: "List reminders for the current (or specified) user in a workspace.",
    module: "reminders",
    mode: "read",
    inputSchema: {
      ...wsSchema,
      user_id: z.string().optional(),
      status: z.string().optional(),
    },
    sampleArgs: { workspace_id: "ws_flowsync_main" },
    handler: async (args, ctx) => {
      const wsId = resolveWs(args, ctx);
      const actor = await getActor(ctx.client);
      const uid = args.user_id || actor.id;
      let items = unwrap<any[]>(
        await ctx.client.from("reminders").select("*").eq("workspace_id", wsId).eq("user_id", uid).order("due_date", { ascending: true }),
      ) ?? [];
      if (args.status) items = items.filter((r) => (r.status || "").toLowerCase() === args.status.toLowerCase());
      return items;
    },
  },
  {
    name: "create_reminder",
    title: "Create Reminder",
    description: "Create a new reminder with optional priority and recurrence.",
    module: "reminders",
    mode: "write",
    inputSchema: {
      ...wsSchema,
      title: z.string().min(1),
      description: z.string().optional(),
      due_date: z.string().describe("YYYY-MM-DD or ISO timestamp"),
      due_time: z.string().optional().describe("HH:MM:SS"),
      priority: z.enum(["Low", "Medium", "High", "Urgent"]).default("Medium"),
      repeat_type: z.enum(["None", "Daily", "Weekly", "Monthly", "Yearly"]).default("None"),
      user_id: z.string().optional(),
    },
    sampleArgs: {
      title: "Review Flow-sync MCP metrics",
      due_date: new Date(Date.now() + 86400_000).toISOString().slice(0, 10),
      priority: "High",
    },
    handler: async (args, ctx) => {
      const wsId = resolveWs(args, ctx);
      const actor = await getActor(ctx.client);
      return createInTable(ctx.client, "reminders", {
        workspace_id: wsId,
        user_id: args.user_id || actor.id,
        title: args.title,
        description: args.description || "",
        due_date: args.due_date,
        due_time: args.due_time || null,
        priority: args.priority || "Medium",
        repeat_type: args.repeat_type || "None",
        status: "Upcoming",
      });
    },
  },
  {
    name: "complete_reminder",
    title: "Complete Reminder",
    description: "Mark a reminder as Completed and automatically generate the next occurrence if recurring.",
    module: "reminders",
    mode: "write",
    inputSchema: { reminder_id: z.string().min(1) },
    sampleArgs: { reminder_id: "rem_01" },
    handler: async (args, ctx) => {
      const current = unwrap<any>(await ctx.client.from("reminders").select("*").eq("id", args.reminder_id).maybeSingle());
      if (!current) throw new Error(`Reminder not found: ${args.reminder_id}`);
      const completed = await updateById(ctx.client, "reminders", args.reminder_id, { status: "Completed" });
      const repeatType = current.repeat_type || "None";
      if (!repeatType || repeatType === "None") return { completed };
      const { id: _id, created_at: _c, updated_at: _u, ...rest } = current;
      const next = await createInTable(ctx.client, "reminders", {
        ...rest,
        due_date: nextDueDate(String(current.due_date).slice(0, 10), repeatType),
        status: "Upcoming",
        snoozed_until: null,
      });
      return { completed, next };
    },
  },
  {
    name: "snooze_reminder",
    title: "Snooze Reminder",
    description: "Snooze a reminder until an ISO timestamp.",
    module: "reminders",
    mode: "write",
    inputSchema: { reminder_id: z.string().min(1), until_iso: z.string().min(1) },
    sampleArgs: { reminder_id: "rem_01", until_iso: new Date(Date.now() + 3600_000).toISOString() },
    handler: async (args, ctx) =>
      updateById(ctx.client, "reminders", args.reminder_id, { status: "Snoozed", snoozed_until: args.until_iso }),
  },
  {
    name: "delete_reminder",
    title: "Delete Reminder",
    description: "Delete a reminder by ID.",
    module: "reminders",
    mode: "write",
    inputSchema: { reminder_id: z.string().min(1) },
    sampleArgs: { reminder_id: "rem_example" },
    handler: async (args, ctx) => deleteById(ctx.client, "reminders", args.reminder_id),
  },

  // ── 8. Files, Folders & Recordings ─────────────────────────────────────────
  {
    name: "list_folders",
    title: "List Folders",
    description: "List folders in a workspace.",
    module: "files",
    mode: "read",
    inputSchema: { ...wsSchema },
    sampleArgs: { workspace_id: "ws_flowsync_main" },
    handler: async (args, ctx) => listByWorkspace(ctx.client, "folders", resolveWs(args, ctx), "name", true),
  },
  {
    name: "create_folder",
    title: "Create Folder",
    description: "Create a new folder in the workspace file manager.",
    module: "files",
    mode: "write",
    inputSchema: {
      ...wsSchema,
      name: z.string().min(1),
      parent_id: z.string().nullable().optional(),
    },
    sampleArgs: { name: "MCP Specifications" },
    handler: async (args, ctx) => {
      const actor = await getActor(ctx.client);
      return createInTable(ctx.client, "folders", {
        workspace_id: resolveWs(args, ctx),
        name: args.name,
        parent_id: args.parent_id ?? null,
        created_by: actor.id,
      });
    },
  },
  {
    name: "delete_folder",
    title: "Delete Folder",
    description: "Delete a folder and its descendant folders/file metadata rows.",
    module: "files",
    mode: "write",
    inputSchema: { folder_id: z.string().min(1) },
    sampleArgs: { folder_id: "folder_example" },
    handler: async (args, ctx) => {
      const root = unwrap<any>(await ctx.client.from("folders").select("*").eq("id", args.folder_id).maybeSingle());
      if (!root) throw new Error(`Folder not found: ${args.folder_id}`);
      const all = await listByWorkspace(ctx.client, "folders", root.workspace_id, "name", true);
      const ids = new Set<string>([args.folder_id]);
      let added = true;
      while (added) {
        added = false;
        for (const f of all) {
          if (f.parent_id && ids.has(f.parent_id) && !ids.has(f.id)) {
            ids.add(f.id);
            added = true;
          }
        }
      }
      const files = unwrap<any[]>(await ctx.client.from("files").select("id, folder_id").eq("workspace_id", root.workspace_id)) ?? [];
      let deletedFiles = 0;
      for (const file of files) {
        if (file.folder_id && ids.has(file.folder_id)) {
          await deleteById(ctx.client, "files", file.id);
          deletedFiles++;
        }
      }
      for (const id of ids) await deleteById(ctx.client, "folders", id);
      return { deleted_folders: ids.size, deleted_files: deletedFiles };
    },
  },
  {
    name: "list_files",
    title: "List Files",
    description: "List files in a workspace (optionally filtered by folder_id).",
    module: "files",
    mode: "read",
    inputSchema: { ...wsSchema, folder_id: z.string().nullable().optional() },
    sampleArgs: { workspace_id: "ws_flowsync_main" },
    handler: async (args, ctx) => {
      const files = await listByWorkspace(ctx.client, "files", resolveWs(args, ctx));
      if (args.folder_id === undefined) return files;
      return files.filter((f) => (f.folder_id ?? null) === args.folder_id);
    },
  },
  {
    name: "create_file_record",
    title: "Create File Record",
    description: "Register a file metadata entry in the workspace library.",
    module: "files",
    mode: "write",
    inputSchema: {
      ...wsSchema,
      name: z.string().min(1),
      file_type: z.string().default("txt"),
      size_bytes: z.number().int().min(0).default(0),
      folder_id: z.string().nullable().optional(),
      file_url: z.string().nullable().optional(),
    },
    sampleArgs: { name: "mcp-notes.md", file_type: "md", size_bytes: 1024 },
    handler: async (args, ctx) => {
      const actor = await getActor(ctx.client);
      return createInTable(ctx.client, "files", {
        workspace_id: resolveWs(args, ctx),
        name: args.name,
        file_type: args.file_type || "txt",
        size_bytes: args.size_bytes ?? 0,
        folder_id: args.folder_id ?? null,
        file_url: args.file_url ?? null,
        storage_path: null,
        uploaded_by: actor.id,
      });
    },
  },
  {
    name: "delete_file",
    title: "Delete File",
    description: "Delete a file record by ID.",
    module: "files",
    mode: "write",
    inputSchema: { file_id: z.string().min(1) },
    sampleArgs: { file_id: "file_example" },
    handler: async (args, ctx) => deleteById(ctx.client, "files", args.file_id),
  },
  {
    name: "list_recordings",
    title: "List Screen Recordings",
    description: "List screen and camera recordings in a workspace.",
    module: "files",
    mode: "read",
    inputSchema: { ...wsSchema },
    sampleArgs: { workspace_id: "ws_flowsync_main" },
    handler: async (args, ctx) => listByWorkspace(ctx.client, "screen_recordings", resolveWs(args, ctx)),
  },
  {
    name: "delete_recording",
    title: "Delete Recording",
    description: "Delete a screen recording record by ID.",
    module: "files",
    mode: "write",
    inputSchema: { recording_id: z.string().min(1) },
    sampleArgs: { recording_id: "rec_example" },
    handler: async (args, ctx) => deleteById(ctx.client, "screen_recordings", args.recording_id),
  },

  // ── 9. SOPs, Time Entries, Clients & Notifications ─────────────────────────
  {
    name: "list_sops",
    title: "List SOP Documents",
    description: "List Standard Operating Procedures (SOPs) in a workspace.",
    module: "sops",
    mode: "read",
    inputSchema: { ...wsSchema },
    sampleArgs: { workspace_id: "ws_flowsync_main" },
    handler: async (args, ctx) => listByWorkspace(ctx.client, "sop_documents", resolveWs(args, ctx)),
  },
  {
    name: "create_sop",
    title: "Create SOP Document",
    description: "Create a new Standard Operating Procedure (SOP) document.",
    module: "sops",
    mode: "write",
    inputSchema: {
      ...wsSchema,
      title: z.string().min(1),
      content: z.string().min(1),
      category: z.string().optional(),
    },
    sampleArgs: { title: "MCP Onboarding SOP", content: "## Steps\n1. Enable MCP in Settings\n2. Copy token", category: "Engineering" },
    handler: async (args, ctx) => {
      const actor = await getActor(ctx.client);
      return createInTable(ctx.client, "sop_documents", {
        workspace_id: resolveWs(args, ctx),
        title: args.title,
        content: args.content,
        category: args.category || "General",
        created_by: actor.id,
        updated_by: actor.id,
      });
    },
  },
  {
    name: "update_sop",
    title: "Update SOP Document",
    description: "Update an SOP document's title, content, or category.",
    module: "sops",
    mode: "write",
    inputSchema: {
      sop_id: z.string().min(1),
      title: z.string().optional(),
      content: z.string().optional(),
      category: z.string().optional(),
    },
    sampleArgs: { sop_id: "sop_example", title: "Updated SOP" },
    handler: async (args, ctx) => updateById(ctx.client, "sop_documents", args.sop_id, cleanPatch(args, ["title", "content", "category"])),
  },
  {
    name: "delete_sop",
    title: "Delete SOP Document",
    description: "Delete an SOP document by ID.",
    module: "sops",
    mode: "write",
    inputSchema: { sop_id: z.string().min(1) },
    sampleArgs: { sop_id: "sop_example" },
    handler: async (args, ctx) => deleteById(ctx.client, "sop_documents", args.sop_id),
  },
  {
    name: "list_time_entries",
    title: "List Time Entries",
    description: "List time-tracking logs in a workspace.",
    module: "time_entries",
    mode: "read",
    inputSchema: { ...wsSchema, user_id: z.string().optional() },
    sampleArgs: { workspace_id: "ws_flowsync_main" },
    handler: async (args, ctx) => {
      const rows = await listByWorkspace(ctx.client, "time_entries", resolveWs(args, ctx), "start_time", false);
      return args.user_id ? rows.filter((r) => r.user_id === args.user_id) : rows;
    },
  },
  {
    name: "create_time_entry",
    title: "Log Time Entry",
    description: "Record a time entry against a project or task.",
    module: "time_entries",
    mode: "write",
    inputSchema: {
      ...wsSchema,
      project_id: z.string().optional(),
      task_id: z.string().optional(),
      description: z.string().optional(),
      start_time: z.string().optional(),
      end_time: z.string().optional(),
      duration_seconds: z.number().int().min(0).optional(),
    },
    sampleArgs: { project_id: "proj_01", description: "Implemented MCP server", duration_seconds: 3600 },
    handler: async (args, ctx) => {
      const actor = await getActor(ctx.client);
      const now = new Date();
      const dur = args.duration_seconds ?? 1800;
      const start = args.start_time || new Date(now.getTime() - dur * 1000).toISOString();
      const end = args.end_time || now.toISOString();
      return createInTable(ctx.client, "time_entries", {
        workspace_id: resolveWs(args, ctx),
        user_id: actor.id,
        project_id: args.project_id ?? null,
        task_id: args.task_id ?? null,
        description: args.description || "Work session",
        start_time: start,
        end_time: end,
        duration_seconds: dur,
      });
    },
  },
  {
    name: "delete_time_entry",
    title: "Delete Time Entry",
    description: "Delete a time entry by ID.",
    module: "time_entries",
    mode: "write",
    inputSchema: { entry_id: z.string().min(1) },
    sampleArgs: { entry_id: "te_example" },
    handler: async (args, ctx) => deleteById(ctx.client, "time_entries", args.entry_id),
  },
  {
    name: "list_clients",
    title: "List Clients",
    description: "List workspace clients.",
    module: "notifications",
    mode: "read",
    inputSchema: { ...wsSchema },
    sampleArgs: { workspace_id: "ws_flowsync_main" },
    handler: async (args, ctx) => listByWorkspace(ctx.client, "clients", resolveWs(args, ctx)),
  },
  {
    name: "create_client",
    title: "Create Client",
    description: "Add a client record to the workspace.",
    module: "notifications",
    mode: "write",
    inputSchema: {
      ...wsSchema,
      name: z.string().min(1),
      email: z.string().email().optional(),
      company: z.string().optional(),
    },
    sampleArgs: { name: "Acme Corp", email: "contact@acme.test", company: "Acme" },
    handler: async (args, ctx) =>
      createInTable(ctx.client, "clients", {
        workspace_id: resolveWs(args, ctx),
        name: args.name,
        email: args.email || null,
        company: args.company || null,
      }),
  },
  {
    name: "list_notifications",
    title: "List Notifications",
    description: "List notifications for the current user in a workspace.",
    module: "notifications",
    mode: "read",
    inputSchema: { ...wsSchema, unread_only: z.boolean().default(false) },
    sampleArgs: { workspace_id: "ws_flowsync_main" },
    handler: async (args, ctx) => {
      const wsId = resolveWs(args, ctx);
      const actor = await getActor(ctx.client);
      const items = unwrap<any[]>(
        await ctx.client.from("notifications").select("*").eq("workspace_id", wsId).eq("user_id", actor.id).order("created_at", { ascending: false }),
      ) ?? [];
      return args.unread_only ? items.filter((n) => !n.is_read) : items;
    },
  },
  {
    name: "create_notification",
    title: "Create Notification",
    description: "Send an in-app notification to a workspace user.",
    module: "notifications",
    mode: "write",
    inputSchema: {
      ...wsSchema,
      user_id: z.string().optional(),
      title: z.string().min(1),
      content: z.string().min(1),
      type: z.string().default("info"),
      link: z.string().default("/dashboard"),
    },
    sampleArgs: { title: "MCP Alert", content: "Flow-sync MCP is live and connected!" },
    handler: async (args, ctx) => {
      const actor = await getActor(ctx.client);
      return createInTable(ctx.client, "notifications", {
        workspace_id: resolveWs(args, ctx),
        user_id: args.user_id || actor.id,
        title: args.title,
        content: args.content,
        type: args.type || "info",
        link: args.link || "/dashboard",
        is_read: false,
      });
    },
  },
  {
    name: "mark_notification_read",
    title: "Mark Notification Read",
    description: "Mark a notification as read (or mark all unread notifications read when mark_all=true).",
    module: "notifications",
    mode: "write",
    inputSchema: {
      ...wsSchema,
      notification_id: z.string().optional(),
      mark_all: z.boolean().default(false),
    },
    sampleArgs: { mark_all: true },
    handler: async (args, ctx) => {
      if (args.mark_all) {
        const wsId = resolveWs(args, ctx);
        const actor = await getActor(ctx.client);
        unwrap(await ctx.client.from("notifications").update({ is_read: true }).eq("workspace_id", wsId).eq("user_id", actor.id));
        return { marked_all_read: true };
      }
      if (!args.notification_id) throw new Error("Provide notification_id or set mark_all=true");
      return updateById(ctx.client, "notifications", args.notification_id, { is_read: true });
    },
  },

  // ── 10. Reports & Activity ─────────────────────────────────────────────────
  {
    name: "get_workspace_overview",
    title: "Get Workspace Overview",
    description: "Return a live executive snapshot of projects, tasks by status, upcoming events, reminders, channels, and team members.",
    module: "reports",
    mode: "read",
    inputSchema: { ...wsSchema },
    sampleArgs: { workspace_id: "ws_flowsync_main" },
    handler: async (args, ctx) => {
      const wsId = resolveWs(args, ctx);
      const projects = await listByWorkspace(ctx.client, "projects", wsId);
      const projectIds = new Set(projects.map((p) => p.id));
      const allTasks = unwrap<any[]>(await ctx.client.from("tasks").select("*")) ?? [];
      const tasks = allTasks.filter((t) => t.workspace_id === wsId || projectIds.has(t.project_id));
      const channels = await listByWorkspace(ctx.client, "channels", wsId);
      const events = await listByWorkspace(ctx.client, "calendar_events", wsId);
      const reminders = await listByWorkspace(ctx.client, "reminders", wsId);
      const members = unwrap<any[]>(await ctx.client.from("workspace_members").select("*").eq("workspace_id", wsId)) ?? [];
      const files = await listByWorkspace(ctx.client, "files", wsId);
      const sops = await listByWorkspace(ctx.client, "sop_documents", wsId);

      const tasksByStatus: Record<string, number> = {};
      for (const t of tasks) {
        const s = t.status || "To Do";
        tasksByStatus[s] = (tasksByStatus[s] || 0) + 1;
      }

      return {
        workspace_id: wsId,
        counts: {
          projects: projects.length,
          tasks: tasks.length,
          channels: channels.length,
          calendar_events: events.length,
          reminders: reminders.length,
          team_members: members.length,
          files: files.length,
          sops: sops.length,
        },
        tasks_by_status: tasksByStatus,
        project_progress: calcProgress(tasks),
        upcoming_events: events.slice(0, 5),
        upcoming_reminders: reminders.filter((r) => r.status !== "Completed").slice(0, 5),
      };
    },
  },
  {
    name: "list_activity_logs",
    title: "List Activity Logs",
    description: "List recent workspace activity audit entries.",
    module: "reports",
    mode: "read",
    inputSchema: {
      ...wsSchema,
      limit: z.number().int().min(1).max(100).default(25),
    },
    sampleArgs: { limit: 15 },
    handler: async (args, ctx) => {
      const wsId = resolveWs(args, ctx);
      const all = unwrap<any[]>(await ctx.client.from("activity_logs").select("*").order("created_at", { ascending: false })) ?? [];
      return all.filter((a) => !a.workspace_id || a.workspace_id === wsId).slice(0, args.limit || 25);
    },
  },
];

export function getFlowsyncTool(name: string): McpToolDefinition | undefined {
  return FLOWSYNC_MCP_TOOLS.find((t) => t.name === name);
}

export async function executeFlowsyncTool(
  toolName: string,
  rawArgs: Record<string, unknown>,
  ctx: McpExecutionContext,
): Promise<{ ok: boolean; data?: any; error?: string; audit: McpAuditEntry }> {
  const started = Date.now();
  const tool = getFlowsyncTool(toolName);
  const argsSummary = summarizeArgs(rawArgs || {});

  const makeAudit = (
    status: McpAuditEntry["status"],
    module: McpAuditEntry["module"],
    mode: McpAuditEntry["mode"],
    error?: string,
  ): McpAuditEntry => ({
    id: `mcp_log_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    tool: toolName,
    module,
    mode,
    status,
    durationMs: Date.now() - started,
    argsSummary,
    ...(error ? { error } : {}),
  });

  if (!tool) {
    const audit = makeAudit("error", "reports", "read", `Unknown tool: ${toolName}`);
    ctx.onAudit?.(audit);
    return { ok: false, error: audit.error, audit };
  }

  if (!ctx.config.enabled) {
    const audit = makeAudit("denied", tool.module, tool.mode, "Flow-sync MCP Server is disabled in Settings.");
    ctx.onAudit?.(audit);
    return { ok: false, error: audit.error, audit };
  }

  if (!ctx.config.allowedModules[tool.module]) {
    const audit = makeAudit("denied", tool.module, tool.mode, `Module "${tool.module}" is disabled in MCP Settings.`);
    ctx.onAudit?.(audit);
    return { ok: false, error: audit.error, audit };
  }

  if (ctx.config.readOnly && tool.mode === "write") {
    const audit = makeAudit("denied", tool.module, tool.mode, "MCP Server is in Read-Only mode; write tools are blocked.");
    ctx.onAudit?.(audit);
    return { ok: false, error: audit.error, audit };
  }

  try {
    const parsed = z.object(tool.inputSchema).parse(rawArgs || {});
    const data = await tool.handler(parsed, ctx);
    const audit = makeAudit("ok", tool.module, tool.mode);
    ctx.onAudit?.(audit);
    return { ok: true, data, audit };
  } catch (err: any) {
    const message = err?.message || String(err);
    const audit = makeAudit("error", tool.module, tool.mode, message);
    ctx.onAudit?.(audit);
    return { ok: false, error: message, audit };
  }
}
