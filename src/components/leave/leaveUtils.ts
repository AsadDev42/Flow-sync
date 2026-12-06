// Shared leave helpers: colour-token mapping (same vocabulary as reminders),
// status presentation and date/day helpers. Kept out of the component files
// so the page and the dashboard widget can reuse them.

import { REMINDER_COLORS, resolveReminderColorKey, type ReminderColorKey } from "@/components/reminders/reminderUtils";
import type { LeaveRequest } from "@/lib/database.types";

export type { ReminderColorKey };
export const LEAVE_COLOR_KEYS = Object.keys(REMINDER_COLORS) as ReminderColorKey[];
export const LEAVE_COLORS = REMINDER_COLORS;

/** Map a stored leave-type colour key to token classes — never render raw. */
export function leaveColorClasses(stored?: string | null) {
  return REMINDER_COLORS[resolveReminderColorKey(stored)];
}

export type LeaveStatus = LeaveRequest["status"];

export const LEAVE_STATUS_LABEL: Record<LeaveStatus, string> = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

/** Badge variant per status — semantic tokens only. */
export function leaveStatusBadgeVariant(status: LeaveStatus): "secondary" | "default" | "destructive" | "outline" {
  switch (status) {
    case "approved":
      return "default";
    case "rejected":
      return "destructive";
    case "pending":
      return "secondary";
    default:
      return "outline";
  }
}

/** 'YYYY-MM-DD' → local Date (noon, to dodge timezone edge shifts). */
export function parseLeaveDate(key: string): Date {
  return new Date(`${key}T12:00:00`);
}

export function formatLeaveDate(key?: string | null): string {
  if (!key) return "—";
  return parseLeaveDate(key).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
}

export function formatLeaveRange(start: string, end: string): string {
  if (start === end) return formatLeaveDate(start);
  const s = parseLeaveDate(start);
  const e = parseLeaveDate(end);
  const sameYear = s.getFullYear() === e.getFullYear();
  const opts: Intl.DateTimeFormatOptions = sameYear
    ? { day: "numeric", month: "short" }
    : { day: "numeric", month: "short", year: "numeric" };
  return `${s.toLocaleDateString([], opts)} – ${e.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })}`;
}

export function isHalfDay(req: Pick<LeaveRequest, "half_day_start" | "half_day_end" | "start_date" | "end_date">): boolean {
  return !!(req.half_day_start || req.half_day_end);
}

/**
 * Preview day count for the apply form: inclusive calendar days, minus 0.5
 * for each half-day flag. The repo's days_count is authoritative — this is
 * only the live preview shown while picking dates.
 */
export function previewDaysCount(start: string, end: string, halfStart: boolean, halfEnd: boolean): number | null {
  if (!start || !end) return null;
  const ms = parseLeaveDate(end).getTime() - parseLeaveDate(start).getTime();
  if (ms < 0) return null;
  let days = Math.round(ms / 86400000) + 1;
  if (start === end) {
    return halfStart || halfEnd ? 0.5 : 1;
  }
  if (halfStart) days -= 0.5;
  if (halfEnd) days -= 0.5;
  return days;
}

/** A request can be cancelled while pending, or once approved if it hasn't started yet. */
export function canCancelLeave(req: LeaveRequest, todayKey: string): boolean {
  if (req.status === "pending") return true;
  if (req.status === "approved") return req.start_date >= todayKey;
  return false;
}

export function localTodayKey(): string {
  const d = new Date();
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err ?? "Unknown error");
}
