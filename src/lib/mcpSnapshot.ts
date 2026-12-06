const VALID_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_PROJECTS = 1000;
const MAX_TASKS = 5000;

type WorkspaceRow = { id: string; name: string };
type ProjectRow = { id: string; workspace_id: string; name: string; status?: string | null };
type TaskRow = { id: string; workspace_id?: string | null; project_id?: string | null; title: string; status?: string | null; priority?: string | null; due_date?: string | null };

function text(value: unknown, max: number, fallback: string) {
  return (typeof value === "string" ? value.trim().slice(0, max) : "") || fallback;
}

function isoDay(value?: string | null) {
  const day = typeof value === "string" ? value.slice(0, 10) : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined;
  const date = new Date(day + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day ? day : undefined;
}

/** An allow-list, not a generic database export. Never adds private content or credentials. */
export function makeMcpSnapshot(workspace: WorkspaceRow, sourceProjects: ProjectRow[], sourceTasks: TaskRow[]) {
  if (!VALID_ID.test(workspace.id)) throw new Error("A valid sample workspace is required.");
  const workspaceId = workspace.id;
  const projectIds = new Set<string>();
  const projects = sourceProjects.flatMap((row) => {
    if (row.workspace_id !== workspaceId || !VALID_ID.test(row.id) || projectIds.has(row.id)) return [];
    projectIds.add(row.id);
    return [{ id: row.id, workspaceId, name: text(row.name, 180, "Untitled project"), status: text(row.status, 40, "Planning") }];
  });
  const taskIds = new Set<string>();
  const tasks = sourceTasks.flatMap((row) => {
    if (!row.project_id || !projectIds.has(row.project_id) || (row.workspace_id && row.workspace_id !== workspaceId) ||
      !VALID_ID.test(row.id) || taskIds.has(row.id)) return [];
    taskIds.add(row.id);
    const priority = text(row.priority, 40, "");
    const dueDate = isoDay(row.due_date);
    return [{
      id: row.id, workspaceId, projectId: row.project_id,
      title: text(row.title, 180, "Untitled task"), status: text(row.status, 40, "To Do"),
      ...(priority ? { priority } : {}), ...(dueDate ? { dueDate } : {}),
    }];
  });
  if (projects.length > MAX_PROJECTS || tasks.length > MAX_TASKS) throw new Error("This workspace is too large for a local MCP snapshot.");
  const snapshot = {
    format: "flowsync-workspace-v1" as const,
    workspace: { id: workspaceId, name: text(workspace.name, 180, "Sample workspace") },
    projects,
    tasks,
  };
  if (new TextEncoder().encode(JSON.stringify(snapshot)).length > MAX_BYTES) throw new Error("This snapshot exceeds the 4 MiB limit.");
  return snapshot;
}
