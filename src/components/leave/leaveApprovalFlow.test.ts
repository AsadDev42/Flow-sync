import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { LocalQueryBuilder } from "@/lib/backend/local";
import { canActOnLeaveRequest, leaveApprovalDestination, leaveApprovalText } from "./leaveApprovalFlow";

const pending = { status: "pending", user_id: "sample-member", approver_id: "sample-manager", approver_name: "Sample Manager" } as const;

describe("leave hand-off presentation", () => {
  it("shows the persisted approver to the member and makes the assigned request actionable", () => {
    expect(leaveApprovalText(pending)).toBe("Assigned to Sample Manager for review.");
    expect(leaveApprovalText(pending, "sample-manager")).toBe("You’re the assigned reviewer.");
    expect(canActOnLeaveRequest(pending, "sample-manager", false)).toBe(true);
    expect(canActOnLeaveRequest(pending, "different-manager", false)).toBe(false);
  });

  it("keeps admin triage available for a colleague without offering self approval", () => {
    const fallback = { ...pending, approver_id: pending.user_id, approver_name: "Sample Member" };
    expect(canActOnLeaveRequest(fallback, "sample-admin", true)).toBe(true);
    expect(canActOnLeaveRequest(fallback, pending.user_id, true)).toBe(false);
    expect(leaveApprovalDestination(fallback)).toBe("unassigned");
    expect(leaveApprovalText(fallback)).toContain("No separate reviewer is assigned");
  });

  it("distinguishes a missing directory name from an unassigned request", () => {
    const unresolved = { ...pending, approver_name: null };
    expect(leaveApprovalDestination(unresolved)).toBe("unlisted");
    expect(leaveApprovalText(unresolved)).toContain("A reviewer is assigned");
    expect(leaveApprovalDestination({ ...pending, approver_id: null })).toBe("unassigned");
  });

  it("does not keep a finished request in the decision queue", () => {
    for (const status of ["approved", "rejected", "cancelled"] as const) {
      expect(canActOnLeaveRequest({ ...pending, status }, "sample-manager", false)).toBe(false);
      expect(leaveApprovalText({ ...pending, status })).toBeNull();
    }
  });
});

describe("saved demo leave routing", () => {
  beforeEach(() => localStorage.clear());

  it.each([
    { caseName: "manager before owner and admin", manager: "sample-manager", fallback: ["Owner", "Admin"], expected: "sample-manager" },
    { caseName: "owner before admin", manager: null, fallback: ["Admin", "Owner"], expected: "sample-Owner" },
    { caseName: "admin when there is no owner", manager: null, fallback: ["Admin"], expected: "sample-Admin" },
    { caseName: "self fallback recorded as needing a separate reviewer", manager: null, fallback: [], expected: "sample-member" },
  ])("persists $caseName", async ({ manager, fallback, expected }) => {
    const workspaceId = "sample-leave-routing-workspace";
    const requester = { workspace_id: workspaceId, user_id: pending.user_id, role: "Member", manager_id: manager };
    const managerRoster = manager ? [{ workspace_id: workspaceId, user_id: manager, role: "Manager" }] : [];
    await new LocalQueryBuilder("workspace_members").insert([
      requester,
      ...managerRoster,
      ...fallback.map((role) => ({ workspace_id: workspaceId, user_id: `sample-${role}`, role })),
    ]);
    const [annual] = await db.leaveTypes.ensureDefaults(workspaceId, pending.user_id);
    const created = await db.leaveRequests.create({
      workspace_id: workspaceId,
      user_id: pending.user_id,
      leave_type_id: annual.id,
      start_date: "2027-01-04",
      end_date: "2027-01-04",
    });
    const saved = await db.leaveRequests.list(workspaceId, { approverId: expected });
    expect(created.status).toBe("pending");
    expect(saved).toHaveLength(1);
    expect(saved[0].id).toBe(created.id);
    expect(saved[0].approver_id).toBe(expected);
    if (expected === pending.user_id) expect(leaveApprovalDestination(saved[0])).toBe("unassigned");
  });
});
