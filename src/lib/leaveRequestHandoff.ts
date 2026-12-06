import type { LeaveRequest } from "./database.types";

export interface LeaveRequestTarget {
  tab: "approvals" | "my";
  requestId: string;
  workspaceId: string;
}

const safeId = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}(?![\s\S])/;
const exactPath = /^\/leave\?tab=(approvals|my)&request=([A-Za-z0-9][A-Za-z0-9_-]{0,127})&workspace=([A-Za-z0-9][A-Za-z0-9_-]{0,127})(?![\s\S])/;

export function leaveRequestHandoffPath(target: LeaveRequestTarget): string {
  const { tab, requestId, workspaceId } = target;
  if ((tab !== "approvals" && tab !== "my") || !safeId.test(requestId) || !safeId.test(workspaceId)) return "/leave";
  return `/leave?tab=${tab}&request=${requestId}&workspace=${workspaceId}`;
}

export function parseLeaveRequestHandoff(path: string): LeaveRequestTarget | null {
  const match = exactPath.exec(path);
  return match ? { tab: match[1] as LeaveRequestTarget["tab"], requestId: match[2], workspaceId: match[3] } : null;
}

/** Visibility for this link only; backend authorization still applies. */
export function linkedLeaveRequest(
  target: LeaveRequestTarget | null,
  current: { workspaceId?: string; actorId?: string; canReview: boolean; isAdmin: boolean },
  own: readonly LeaveRequest[],
  availableToReview: readonly LeaveRequest[],
): LeaveRequest | null {
  if (!target || !current.actorId || target.workspaceId !== current.workspaceId) return null;
  const request = (target.tab === "my" ? own : availableToReview)
    .find((row) => row.id === target.requestId && row.workspace_id === target.workspaceId);
  if (!request) return null;
  if (target.tab === "my") return request.user_id === current.actorId ? request : null;
  if (!current.canReview || request.user_id === current.actorId) return null;
  return current.isAdmin || request.approver_id === current.actorId ? request : null;
}
