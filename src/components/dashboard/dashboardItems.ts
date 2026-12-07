import { isDoneTask, isOverdueTask } from "@/lib/taskStatus";

type Project = { status?: string; due_date?: string | null; is_archived?: boolean };

export function projectsNeedingAttention<T extends Project>(projects: T[], now = new Date()) {
  return projects.flatMap((project) => {
    const status = project.status?.trim().toLowerCase();
    if (project.is_archived || isDoneTask(project) || status === "archived") return [];
    const reason = status === "on hold" ? "On hold" : isOverdueTask(project, now) ? "Past due" : null;
    return reason ? [{ project, reason }] : [];
  }).sort((a, b) => Number(b.reason === "Past due") - Number(a.reason === "Past due"));
}

type AssignedTask = { assignee_id?: string | null; status?: string; is_archived?: boolean };
export function openAssignmentsByMember(tasks: AssignedTask[]) {
  const totals = new Map<string, number>();
  for (const task of tasks) {
    if (task.assignee_id && !task.is_archived && !isDoneTask(task)) {
      totals.set(task.assignee_id, (totals.get(task.assignee_id) ?? 0) + 1);
    }
  }
  return totals;
}

type ProjectTask = { project_id?: string | null; status?: string | null; is_archived?: boolean };

export function dashboardProjectProgress(projectIds: Iterable<string>, tasks: readonly ProjectTask[]) {
  const counts = new Map<string, { done: number; total: number; percent: number }>();
  for (const id of projectIds) counts.set(id, { done: 0, total: 0, percent: 0 });
  for (const task of tasks) {
    const count = !task.is_archived && task.project_id ? counts.get(task.project_id) : undefined;
    if (!count) continue;
    count.total += 1;
    if ((task.status ?? "").toLowerCase() === "done") count.done += 1;
  }
  for (const count of counts.values()) {
    count.percent = count.total ? Math.round(100 * count.done / count.total) : 0;
  }
  return counts;
}
