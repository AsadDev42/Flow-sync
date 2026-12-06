import { isDoneTask, isOverdueTask, matchesTaskDueFilter } from "@/lib/taskStatus";

type SummaryTask = { workspace_id?: string | null; assignee_id?: string | null; status?: string; is_archived?: boolean; due_date?: string | null };

export function countMyTasks(tasks: SummaryTask[], workspaceId: string, userId: string, now = new Date()) {
  const records = workspaceId && userId
    ? tasks.filter((task) => task.workspace_id === workspaceId && task.assignee_id === userId && !task.is_archived && !isDoneTask(task))
    : [];
  return {
    open: records.length,
    overdue: records.filter((task) => isOverdueTask(task, now)).length,
    dueToday: records.filter((task) => matchesTaskDueFilter(task, "today", now)).length,
  };
}
