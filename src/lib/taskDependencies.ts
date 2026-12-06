export type TaskDependency = { taskId: string; waitsForId: string };

export const dependencyStorageKey = (workspaceId: string, projectId: string) =>
  "flowsync:task-dependencies:v1:" + JSON.stringify([workspaceId, projectId]);

export function parseTaskDependencies(raw: string | null): TaskDependency[] {
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("Saved dependencies could not be read.");
  return parsed.filter((edge): edge is TaskDependency => Boolean(edge &&
    typeof edge.taskId === "string" && typeof edge.waitsForId === "string" &&
    edge.taskId && edge.waitsForId && edge.taskId !== edge.waitsForId));
}

export function validateTaskDependency(
  edges: TaskDependency[], next: TaskDependency, eligible: ReadonlySet<string>,
): string | null {
  if (next.taskId === next.waitsForId) return "A task cannot wait for itself.";
  if (!eligible.has(next.taskId) || !eligible.has(next.waitsForId)) {
    return "Choose a task in this project.";
  }
  if (edges.some((edge) => edge.taskId === next.taskId && edge.waitsForId === next.waitsForId)) {
    return "This dependency already exists.";
  }
  const adjacency = new Map<string, string[]>();
  for (const edge of edges) {
    if (!eligible.has(edge.taskId) || !eligible.has(edge.waitsForId)) continue;
    const links = adjacency.get(edge.taskId) ?? [];
    links.push(edge.waitsForId);
    adjacency.set(edge.taskId, links);
  }
  const pending = [next.waitsForId];
  const seen = new Set<string>();
  while (pending.length) {
    const id = pending.pop()!;
    if (id === next.taskId) return "This dependency would create a loop.";
    if (seen.has(id)) continue;
    seen.add(id);
    pending.push(...(adjacency.get(id) ?? []));
  }
  return null;
}
