import { describe, expect, it } from "vitest";
import type { LeaveRequest } from "./database.types";
import { leaveRequestHandoffPath, linkedLeaveRequest, parseLeaveRequestHandoff } from "./leaveRequestHandoff";

const workspaceId = "sample_ws", requestId = "sample_leave";
const target = { tab: "approvals" as const, workspaceId, requestId };
const current = { workspaceId, actorId: "sample_manager", canReview: true, isAdmin: false };
const row = {
  workspace_id: workspaceId, id: requestId, user_id: "sample_employee", approver_id: current.actorId,
  status: "pending", reason: "Fictional sample note",
} as LeaveRequest;

describe("exact leave handoff", () => {
  it("builds and parses a canonical exact route with the workspace explicit", () => {
    expect(parseLeaveRequestHandoff(leaveRequestHandoffPath(target))).toEqual(target);
    expect(leaveRequestHandoffPath({ ...target, requestId: "" })).toBe("/leave");
    expect(parseLeaveRequestHandoff("/leave?tab=team&request=demo&workspace=demo")).toBeNull();
  });
  it("shows the assigned request to its reviewer, not unrelated reviewers or another workspace", () => {
    expect(linkedLeaveRequest(target, current, [], [row])).toEqual(row);
    expect(linkedLeaveRequest(target, { ...current, actorId: "sample_other" }, [], [row])).toBeNull();
    expect(linkedLeaveRequest(target, { ...current, canReview: false }, [], [row])).toBeNull();
    expect(linkedLeaveRequest(target, { ...current, workspaceId: "sample_other_ws" }, [], [row])).toBeNull();
    expect(linkedLeaveRequest(target, current, [], [{ ...row, workspace_id: "sample_other_ws" }])).toBeNull();
    expect(linkedLeaveRequest(target, current, [], [])).toBeNull();
  });
  it("shows the employee’s own result and never maps a personal link to a review", () => {
    const own = { ...target, tab: "my" as const };
    expect(linkedLeaveRequest(own, { ...current, actorId: row.user_id, canReview: false }, [row], [])).toEqual(row);
    expect(linkedLeaveRequest(own, current, [row], [row])).toBeNull();
    expect(linkedLeaveRequest(target, { ...current, actorId: row.user_id, isAdmin: true }, [row], [row])).toBeNull();
  });
});
