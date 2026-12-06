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
