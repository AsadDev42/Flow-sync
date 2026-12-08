import { expect, it } from "vitest";
import { mayLoadPendingInvites, payrollRosterIds, scopedWorkspaceRole, verifyWorkspaceRole, workspaceMembershipStatus } from "./workspaceMembership";

const member = { workspace_id: "office", user_id: "alice", status: "Active", role: "Owner" };

it("recognizes the current account’s active workspace membership", () => {
  const record = verifyWorkspaceRole([member], "office", "alice", false);
  expect(scopedWorkspaceRole(record, "office", "alice")).toBe("Owner");
  expect(mayLoadPendingInvites(record)).toBe(true);
});

it.each(["Suspended", "Pending", "Unknown", undefined])("keeps an unverified workspace role restricted (%s)", status => {
  const record = verifyWorkspaceRole([{ ...member, status }], "office", "alice", false);
  expect(scopedWorkspaceRole(record, "office", "alice")).toBe("Client");
  expect(mayLoadPendingInvites(record)).toBe(false);
});

it("does not carry the selected workspace role across account or workspace changes", () => {
  const record = verifyWorkspaceRole([member], "office", "alice", false);
  expect(scopedWorkspaceRole(record, "warehouse", "alice")).toBe("Client");
  expect(scopedWorkspaceRole(record, "office", "ben")).toBe("Client");
});

it("rejects ambiguous and unrecognized role records", () => {
  expect(verifyWorkspaceRole([member, member], "office", "alice", false)).toBeNull();
  expect(verifyWorkspaceRole([{ ...member, role: "Custom labels are not privileges" }], "office", "alice", false)).toBeNull();
});

it("normalizes only known older demo presence values and leaves explicit suspension intact", () => {
  expect(workspaceMembershipStatus("Online", true)).toBe("Active");
  expect(workspaceMembershipStatus("Online", false)).toBe("Unknown");
  expect(workspaceMembershipStatus("Suspended", true)).toBe("Suspended");
  expect(mayLoadPendingInvites(verifyWorkspaceRole([{ ...member, role: "Member" }], "office", "alice", true))).toBe(false);
});

it("excludes pending, missing, guest, out-of-workspace and duplicate records from new payroll", () => {
  const sample = (user_id: string, status: string, role = "Member") => ({ ...member, user_id, status, role });
  const links = [sample("pending", "Pending"), sample("guest", "Active", "Client"),
    sample("duplicate", "Active"), sample("duplicate", "Active"),
    sample("employee", "Active", "Employee"), sample("suspended", "Suspended"),
    { ...sample("other", "Active"), workspace_id: "elsewhere" }, member];
  expect([...payrollRosterIds(links, "office", true)]).toEqual(["employee", "suspended", "alice"]);
  expect([...payrollRosterIds(links, "office", false)]).toEqual(["suspended", "alice"]);
});
