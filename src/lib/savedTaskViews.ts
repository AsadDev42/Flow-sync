import { TASK_STAGES } from "./taskWorkflow";
import { taskDueFilters, type TaskDueFilter } from "./taskStatus";

const scopes = ["all", "mine", "overdue", "review"] as const;
const sorts = ["due-date", "priority", "newest", "oldest"] as const;
const priorities = ["All", "Low", "Medium", "High", "Urgent"] as const;
const statuses = ["All", ...TASK_STAGES] as const;
export const MAX_TASK_VIEWS = 12;
export const MAX_TASK_VIEW_NAME = 40;

export type TaskViewFilters = {
  scope: typeof scopes[number];
  due: TaskDueFilter;
  layout: "list" | "grid";
  project: string;
  assignee: string;
  status: typeof statuses[number];
  priority: typeof priorities[number];
  sort: typeof sorts[number];
};

export type SavedTaskView = TaskViewFilters & { id: string; name: string };
export const taskViewKey = (workspaceId: string, userId: string) =>
  "flowsync:task-views:v1:" + JSON.stringify([workspaceId, userId]);

function allowed<T extends string>(values: readonly T[], value: unknown, fallback: T): T {
  return values.find((item) => item === value) ?? fallback;
}

export function taskViewFilters(value: Record<string, unknown>): TaskViewFilters {
  return {
    scope: allowed(scopes, value.scope, "all"),
    due: allowed(taskDueFilters.map(([id]) => id), value.due, "all"),
    layout: value.layout === "grid" ? "grid" : "list",
    project: typeof value.project === "string" && value.project ? value.project : "All",
    assignee: typeof value.assignee === "string" && value.assignee ? value.assignee : "All",
    status: allowed(statuses, value.status, "All"),
    priority: allowed(priorities, value.priority, "All"),
    sort: allowed(sorts, value.sort, "due-date"),
  };
}

export function readTaskViews(raw: string | null): SavedTaskView[] {
  if (raw === null) return [];
  const rows: unknown = JSON.parse(raw);
  if (!Array.isArray(rows)) throw new Error("Saved views could not be read.");
  const seen = new Set<string>();
  return rows.flatMap((row) => {
    if (!row || typeof row !== "object" || typeof row.id !== "string" || !row.id ||
      typeof row.name !== "string" || !row.name.trim() || seen.has(row.id)) return [];
    seen.add(row.id);
    return [{ ...taskViewFilters(row), id: row.id, name: row.name.trim().slice(0, MAX_TASK_VIEW_NAME) }];
  }).slice(0, MAX_TASK_VIEWS);
}

export function taskViewNameError(value: string, views: SavedTaskView[], id?: string): string | null {
  const name = value.trim();
  if (!name || name.length > MAX_TASK_VIEW_NAME) return "Enter a name from 1 to 40 characters.";
  if (views.some((view) => view.id !== id && view.name.toLowerCase() === name.toLowerCase())) {
    return "A saved view already uses that name.";
  }
  if (!id && views.length >= MAX_TASK_VIEWS) return "Delete a saved view before adding another.";
  return null;
}

export function taskViewAvailability(view: TaskViewFilters, projects: ReadonlySet<string>, assignees: ReadonlySet<string>) {
  if (view.project !== "All" && !projects.has(view.project)) return "The project in this view is no longer available.";
  if (view.assignee !== "All" && view.assignee !== "unassigned" && !assignees.has(view.assignee)) {
    return "The assignee in this view is no longer available.";
  }
  return null;
}

export function taskViewParams(previous: URLSearchParams, view: TaskViewFilters) {
  const result = new URLSearchParams(previous);
  for (const [key, value] of [["scope", view.scope], ["due", view.due], ["project", view.project], ["view", view.layout]]) {
    if (value.toLowerCase() === "all") result.delete(key);
    else result.set(key, value);
  }
  result.delete("task");
  result.delete("new");
  return result;
}
