import { isProjectVisible } from "@/lib/projectAccess";

type Member = { project_id: string; user_id: string; workspace_id?: string | null };
type Project = { id: string; workspace_id?: string | null; name?: string; is_archived?: boolean; created_by?: string; project_members?: Array<{ user_id: string }> | null };
type Task = { id: string; workspace_id?: string | null; project_id?: string; title?: string; assignee_id?: string; is_archived?: boolean };
export type ReferenceScope = { userId: string; workspaceId: string; targetId: string; viewAll: boolean };
export type TaskReference = { taskId: string; sourceId: string };
export type ReferenceChoice = TaskReference & { title: string; projectName: string; href: string };
export const referenceLimit = 50;

export function referenceKey(scope: Pick<ReferenceScope, "workspaceId" | "userId" | "targetId">) {
  return "flowsync.project-task-references:" + JSON.stringify([scope.workspaceId, scope.userId, scope.targetId]);
}

export function readTaskReferences(store: Storage, scope: ReferenceScope): TaskReference[] {
  const raw = store.getItem(referenceKey(scope));
  let value: unknown;
  try { value = JSON.parse(raw ?? "[]"); } catch { return []; }
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((item) => {
    if (!item || typeof item.taskId !== "string" || !item.taskId || typeof item.sourceId !== "string" || !item.sourceId
      || item.sourceId === scope.targetId || seen.has(item.taskId)) return [];
    seen.add(item.taskId);
    return [{ taskId: item.taskId, sourceId: item.sourceId }];
  }).slice(0, referenceLimit);
}

export function writeTaskReference(store: Storage, scope: ReferenceScope, reference: TaskReference, remove: boolean) {
  const current = readTaskReferences(store, scope);
  if (!remove && current.some((item) => item.taskId === reference.taskId)) return current;
  if (!remove && current.length >= referenceLimit) throw new Error("Link limit reached. Remove a reference first.");
  const next = remove ? current.filter((item) => item.taskId !== reference.taskId)
    : [...current, { taskId: reference.taskId, sourceId: reference.sourceId }];
  store.setItem(referenceKey(scope), JSON.stringify(next));
  return next;
}

export function resolveTaskReferenceChoices(projects: Project[], tasks: Task[], memberships: Member[], scope: ReferenceScope): ReferenceChoice[] {
  if (!scope.userId || !scope.workspaceId || !scope.targetId) return [];
  const relatedTasks = tasks.filter((task) => task.workspace_id === scope.workspaceId && !task.is_archived);
  const assignedProjectIds = relatedTasks.filter((task) => task.assignee_id === scope.userId && task.project_id)
    .map((task) => task.project_id!);
  const memberProjectIds = new Set(memberships.filter((m) => m.user_id === scope.userId
    && (!m.workspace_id || m.workspace_id === scope.workspaceId)).map((m) => m.project_id));
  const visibleProjects = new Map(projects.filter((p) => p.workspace_id === scope.workspaceId && !p.is_archived && p.name?.trim()
    && (memberProjectIds.has(p.id) || isProjectVisible(p, scope.userId, scope.viewAll, assignedProjectIds))).map((p) => [p.id, p.name!.trim()]));
  if (!visibleProjects.has(scope.targetId)) return [];
  return relatedTasks.flatMap((task): ReferenceChoice[] => {
    const sourceId = task.project_id;
    if (!task.id || !sourceId || sourceId === scope.targetId || !task.title?.trim()) return [];
    const projectName = visibleProjects.get(sourceId);
    if (!projectName) return [];
    return [{ taskId: task.id, sourceId, title: task.title.trim(), projectName,
      href: "/tasks?" + new URLSearchParams({ project: sourceId, task: task.id }) }];
  }).sort((a, b) => a.title.localeCompare(b.title) || a.taskId.localeCompare(b.taskId));
}

export function resolveSavedTaskReferences(references: TaskReference[], choices: ReferenceChoice[]) {
  const byTask = new Map(choices.map((choice) => [choice.taskId, choice]));
  return references.flatMap((reference) => {
    const current = byTask.get(reference.taskId);
    // Never resolve a moved task through its former project’s share context.
    return current?.sourceId === reference.sourceId ? [current] : [];
  });
}
