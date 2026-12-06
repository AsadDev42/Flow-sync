import type { LeaveRequest } from "@/lib/database.types";

type ApprovalRequest = Pick<LeaveRequest, "status" | "user_id" | "approver_id" | "approver_name">;

export function canActOnLeaveRequest(request: ApprovalRequest, reviewerId: string | undefined, isAdmin: boolean) {
  return Boolean(reviewerId && request.user_id !== reviewerId && request.status === "pending"
    && (request.approver_id === reviewerId || isAdmin));
}

export function leaveApprovalDestination(request: Pick<ApprovalRequest, "user_id" | "approver_id" | "approver_name">) {
  if (!request.approver_id || request.approver_id === request.user_id) return "unassigned";
  return request.approver_name?.trim() ? "named" : "unlisted";
}

/** Presentation-only. A backend approval must still enforce identity and permissions. */
export function leaveApprovalText(request: ApprovalRequest, reviewerId?: string) {
  if (request.status !== "pending") return null;
  if (reviewerId && request.user_id !== reviewerId && request.approver_id === reviewerId) {
    return "You’re the assigned reviewer.";
  }
  const destination = leaveApprovalDestination(request);
  if (destination === "named") return `Assigned to ${request.approver_name?.trim()} for review.`;
  if (destination === "unlisted") return "A reviewer is assigned, but their name isn’t available. Ask a workspace admin if you need help.";
  return "No separate reviewer is assigned. Ask a workspace admin to review the request.";
}
