type TaskDates = { status?: string; due_date?: string | null };

export function isDoneTask(task: TaskDates) {
  return ["done", "completed"].includes(task.status?.toLowerCase() ?? "");
}

export function isOverdueTask(task: TaskDates, now = new Date()) {
  if (!task.due_date || isDoneTask(task)) return false;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(task.due_date);
  const due = dateOnly
    ? new Date(+dateOnly[1], +dateOnly[2] - 1, +dateOnly[3], 23, 59, 59, 999)
    : new Date(task.due_date);
  return Number.isFinite(due.getTime()) && due.getTime() < now.getTime();
}


export const taskDueFilters = [
  ["all", "Any due date"], ["today", "Due today"], ["upcoming", "Due after today"],
  ["overdue", "Past due"], ["without-date", "No due date"],
] as const;
export type TaskDueFilter = typeof taskDueFilters[number][0];

export function taskDateLocal(value: string): Date {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return dateOnly ? new Date(+dateOnly[1], +dateOnly[2] - 1, +dateOnly[3]) : new Date(value);
}

export function matchesTaskDueFilter(task: TaskDates, filter: TaskDueFilter, now = new Date()): boolean {
  if (filter === "all") return true;
  if (filter === "without-date") return !task.due_date;
  if (filter === "overdue") return isOverdueTask(task, now);
  if (!task.due_date) return false;
  const due = taskDateLocal(task.due_date);
  if (filter === "today") return due.toDateString() === now.toDateString();
  return due.getTime() >= new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
}


export function localDateKey(date: Date): string {
  if (Number.isNaN(date.getTime())) return "";
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}
