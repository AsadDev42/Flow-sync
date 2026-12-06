export const TASK_STAGES = ["To Do", "In Progress", "In Review", "Done"] as const;
export type TaskStage = (typeof TASK_STAGES)[number];

export const STAGE_GUIDE: Record<TaskStage, { next: TaskStage; action: string; hint: string }> = {
  "To Do": { next: "In Progress", action: "Start work", hint: "Confirm the assignee and due date, then start." },
  "In Progress": { next: "In Review", action: "Send to review", hint: "Add any hand-off notes or files in Activity before sending." },
  "In Review": { next: "Done", action: "Mark done", hint: "Review the work. If it needs changes, send it back to In Progress." },
  Done: { next: "To Do", action: "Reopen task", hint: "This task is complete. Reopen it only if more work is needed." },
};

export function taskStage(status?: string | null): TaskStage | null {
  const key = status?.trim().toLowerCase();
  if (!key) return "To Do";
  if (key === "completed" || key === "complete") return "Done";
  return TASK_STAGES.find((stage) => stage.toLowerCase() === key) ?? null;
}
