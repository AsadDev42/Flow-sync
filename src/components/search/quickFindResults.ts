import { workspaceFileReference } from "@/pages/workspaceFileReference";
import type { UserRole } from "@/contexts/WorkspaceContext";
import { isProjectVisible, projectAccess } from "@/lib/projectAccess";

type Project = {
  id: string;
  workspace_id?: string | null;
  name?: string | null;
  is_archived?: boolean | null;
  created_by?: string | null;
  project_members?: Array<{ user_id?: string | null }> | null;
};
type Task = { id: string; workspace_id?: string | null; project_id?: string | null; title?: string | null; assignee_id?: string | null };
type WorkspaceFile = { id: string; name?: string | null; workspace_id?: string | null; storage_path?: string | null; file_url?: string | null };
type WorkspaceScope = { workspaceId: string; userId: string; role: UserRole };

export type QuickFindItem = { kind: "Project" | "Task" | "File"; id: string; title: string; project?: string; to: string };

const MAX_PER_KIND = 6;
const normalize = (text: string) => text.normalize("NFKC").toLocaleLowerCase().trim().replace(/\s+/g, " ");

export function createQuickFindIndex(projects: Project[], tasks: Task[], scope: WorkspaceScope, files: WorkspaceFile[] = []): QuickFindItem[] {
  if (!scope.workspaceId || !scope.userId) return [];
  const assigned = tasks.filter((task) => task.assignee_id === scope.userId && (!task.workspace_id || task.workspace_id === scope.workspaceId)).map((task) => task.project_id ?? "");
  const visible = new Map(projects
    .filter((row) => row.id && row.workspace_id === scope.workspaceId && !!row.name?.trim() && !row.is_archived
      && isProjectVisible(row, scope.userId, projectAccess(scope.role).viewAll, assigned))
    .map((row) => [row.id, row.name!.trim()]));
  const items: QuickFindItem[] = [...visible].map(([id, title]) => ({
    kind: "Project", id, title, to: "/projects?" + new URLSearchParams({ project: id }),
  }));
  // Clients don't have the Tasks list in workspace navigation. Only offer
  // their existing project details instead of a shortcut into another area.
  if (scope.role === "Client") return items;
  for (const task of tasks) {
    const project = task.project_id ? visible.get(task.project_id) : undefined;
    // Legacy task rows can omit workspace_id; a verified current-workspace
    // parent is still required, and an explicitly conflicting scope is denied.
    if (!task.id || !task.title?.trim() || !project || (task.workspace_id && task.workspace_id !== scope.workspaceId)) continue;
    items.push({
      kind: "Task", id: task.id, title: task.title.trim(), project,
      to: "/tasks?" + new URLSearchParams({ task: task.id }),
    });
  }
  for (const file of files) {
    if (!file.id || file.workspace_id !== scope.workspaceId || !file.name?.trim()
      || !workspaceFileReference(scope.workspaceId, file.storage_path, file.file_url)) continue;
    items.push({ kind: "File", id: file.id, title: file.name.trim(),
      to: "/files?" + new URLSearchParams({ file: file.id }) });
  }
  return items;
}

export function searchQuickFind(items: QuickFindItem[], rawQuery: string) {
  const query = normalize(rawQuery);
  if (query.length < 2) return { items: [] as QuickFindItem[], total: 0 };
  const terms = query.split(" ");
  const matches = items.flatMap((item) => {
    const title = normalize(item.title);
    const description = item.project ? title + " " + normalize(item.project) : title;
    const score = title === query ? 0 : title.startsWith(query) ? 1 : title.includes(query) ? 2 : terms.every((term) => description.includes(term)) ? 3 : -1;
    return score < 0 ? [] : [{ item, score }];
  }).sort((a, b) => a.score - b.score || a.item.title.localeCompare(b.item.title) || a.item.id.localeCompare(b.item.id));
  const counts = { Project: 0, Task: 0, File: 0 };
  return { items: matches.map(({ item }) => item).filter((item) => counts[item.kind]++ < MAX_PER_KIND), total: matches.length };
}
