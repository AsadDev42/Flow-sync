export type RelatedEdge = [string, string];

export interface RelationTask {
  id: string;
  title: string;
  workspace_id?: string | null;
  project_id: string;
  is_archived?: boolean;
  is_private?: boolean;
  visibility?: string | null;
}

export function relationKey(workspaceId: string, projectId: string) {
  return `flowsync:task-related:v1:${JSON.stringify([workspaceId, projectId])}`;
}

export function relatedEdge(a: string, b: string): RelatedEdge {
  return a < b ? [a, b] : [b, a];
}

export function parseRelated(raw: string | null): RelatedEdge[] {
  const data: unknown = JSON.parse(raw ?? "[]");
  if (!Array.isArray(data)) throw new Error("Invalid related tasks");
  const unique = new Map<string, RelatedEdge>();
  for (const pair of data) {
    if (!Array.isArray(pair) || pair.length !== 2 ||
        typeof pair[0] !== "string" || typeof pair[1] !== "string" ||
        !pair[0] || !pair[1] || pair[0] === pair[1]) continue;
    const edge = relatedEdge(pair[0], pair[1]);
    unique.set(JSON.stringify(edge), edge);
  }
  return [...unique.values()];
}

export function eligibleRelationTasks(rows: RelationTask[], workspaceId: string, projectId: string) {
  return new Map(rows.filter((row) => (row.workspace_id === workspaceId || row.workspace_id == null) && row.project_id === projectId &&
    !row.is_archived && !row.is_private && row.visibility !== "private" && typeof row.id === "string" && typeof row.title === "string").map((row) => [row.id, row]));
}

export function relatedTasks(edges: RelatedEdge[], taskId: string, eligible: ReadonlyMap<string, RelationTask>) {
  if (!eligible.has(taskId)) return [];
  return edges.flatMap(([a, b]) => {
    const task = eligible.get(a === taskId ? b : b === taskId ? a : "");
    return task ? [task] : [];
  });
}

export function setTaskRelationship(edges: RelatedEdge[], taskId: string, targetId: string,
  eligible: ReadonlyMap<string, RelationTask>, add: boolean) {
  if (taskId === targetId || !eligible.has(taskId) || !eligible.has(targetId)) {
    throw new Error("Choose another available task in this project.");
  }
  const next = relatedEdge(taskId, targetId);
  const others = edges.filter(([a, b]) => a !== next[0] || b !== next[1]);
  return add ? [...others, next] : others;
}
