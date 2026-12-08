import { demoEmployeeRole } from "./demoEmployee";

export const workspaceRoles = ["Super Admin", "Owner", "Admin", "Manager", "Team Lead", "Member", "Client"] as const;
export type WorkspaceRole = (typeof workspaceRoles)[number];
export const leastPrivilegedWorkspaceRole: WorkspaceRole = "Client";

type MembershipStatus = "Active" | "Suspended" | "Pending" | "Unknown";
type Membership = { workspace_id?: unknown; user_id?: unknown; role?: unknown; status?: unknown };
type VerifiedRole = { workspaceId: string; userId: string; role: WorkspaceRole };
const oldDemoPresence = new Set(["Online", "Working", "In Meeting", "Away", "Offline"]);

export function workspaceMembershipStatus(status: unknown, legacyDemo: boolean): MembershipStatus {
  if (status === "Active" || status === "Suspended" || status === "Pending") return status;
  // Older demo seeds stored presence here; earlier local workspace creation
  // also omitted the status. These exceptions never apply to a live backend.
  if (legacyDemo && (status == null || (typeof status === "string" && oldDemoPresence.has(status)))) return "Active";
  return "Unknown";
}

export function verifyWorkspaceRole(rows: readonly Membership[], workspaceId: string, userId: string, legacyDemo: boolean): VerifiedRole | null {
  if (!workspaceId || !userId) return null;
  const matches = rows.filter(row => row.workspace_id === workspaceId && row.user_id === userId);
  if (matches.length !== 1 || workspaceMembershipStatus(matches[0].status, legacyDemo) !== "Active") return null;
  const role = workspaceRoles.find(candidate => candidate === matches[0].role);
  return role ? { workspaceId, userId, role } : null;
}

export function scopedWorkspaceRole(membership: VerifiedRole | null, workspaceId: string, userId?: string): WorkspaceRole {
  return membership && membership.workspaceId === workspaceId && membership.userId === userId
    ? membership.role
    : leastPrivilegedWorkspaceRole;
}

export function mayLoadPendingInvites(membership: VerifiedRole | null): boolean {
  return !!membership && ["Super Admin", "Owner", "Admin"].includes(membership.role);
}

/** Demo payroll retains suspended members' existing pay. Login suspension is not termination. */
export function payrollRosterIds(rows: readonly Membership[], workspaceId: string, legacyDemo: boolean): Set<string> {
  const seen = new Set<string>();
  const eligible = new Set<string>();
  for (const row of rows) {
    if (row.workspace_id !== workspaceId || typeof row.user_id !== "string" || !row.user_id) continue;
    if (seen.has(row.user_id)) {
      eligible.delete(row.user_id);
      continue;
    }
    seen.add(row.user_id);
    const status = workspaceMembershipStatus(row.status, legacyDemo);
    if ((status === "Active" || status === "Suspended")
      && (workspaceRoles.some(role => role !== "Client" && row.role === role) || (legacyDemo && row.role === demoEmployeeRole))) {
      eligible.add(row.user_id);
    }
  }
  return eligible;
}
