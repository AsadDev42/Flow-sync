import type { SopDocument } from "./database.types";
import { localDateKey } from "./time";

export type SopReviewInput =
  | { intent: "plan"; ownerId: string; dueOn: string }
  | { intent: "review"; dueOn: string };

export function isSopReviewDate(value: string): boolean {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day, 12);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

export function sopReviewStatus(doc: SopDocument, today = localDateKey(new Date())) {
  const date = doc.review_due_on;
  if (!doc.review_owner_id || !date || !isSopReviewDate(date)) return "not-scheduled";
  if (date < today) return "overdue";
  if (date === today) return "due-today";
  if ((doc.version ?? 1) !== doc.reviewed_version) return "needs-review";
  return "reviewed";
}

export const sopReviewLabels = {
  "not-scheduled": "Review not scheduled",
  "overdue": "Review overdue",
  "due-today": "Review due today",
  "needs-review": "Needs review",
  "reviewed": "Reviewed",
} as const;

export function canPlanSopReview(role: string) {
  return ["Super Admin", "Owner", "Admin", "Manager"].includes(role);
}

export function formatSopReviewDate(value: string): string {
  if (!isSopReviewDate(value)) return "Unknown date";
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day, 12).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}
