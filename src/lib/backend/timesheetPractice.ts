import type { TimeEntry } from "@/lib/database.types";
import { createBrowserLocalTimesheets } from "./localTimesheets";

export const PRACTICE_WORKSPACE = "flowsync-fictional-timesheet-walkthrough";
export const PRACTICE_EMPLOYEE = "fictional-timesheet-employee";
export const PRACTICE_REVIEWER = "fictional-timesheet-reviewer";

export function lastMonday(date = new Date(), previous = false): string {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  day.setDate(day.getDate() - (day.getDay() + 6) % 7 - (previous ? 7 : 0));
  return [day.getFullYear(), String(day.getMonth() + 1).padStart(2, "0"), String(day.getDate()).padStart(2, "0")].join("-");
}

export function practiceTimesheets(asReviewer: boolean, week: string, note: string) {
  return createBrowserLocalTimesheets({
    factory: typeof indexedDB === "undefined" ? undefined : indexedDB,
    databaseName: "flowsync-fictional-timesheet-walkthrough-v1",
    readSessionUser: async () => asReviewer ? PRACTICE_REVIEWER : PRACTICE_EMPLOYEE,
    readMembership: async (workspaceId, memberId) => {
      if (workspaceId !== PRACTICE_WORKSPACE) return null;
      if (memberId === PRACTICE_REVIEWER) return { role: "Manager", active: true };
      if (memberId === PRACTICE_EMPLOYEE) return { role: "Member", active: true, managerId: PRACTICE_REVIEWER };
      return null;
    },
    readEntries: async (workspaceId, memberId) => workspaceId === PRACTICE_WORKSPACE && memberId === PRACTICE_EMPLOYEE ? [{
      id: `fictional-week-${week}`, workspace_id: workspaceId, user_id: memberId,
      start_time: `${week}T09:00:00.000Z`, end_time: `${week}T10:00:00.000Z`,
      description: note.trim() || "Prepared the sample project handoff", paused_seconds: 600,
    } as TimeEntry] : [],
  });
}
