import type { UserRole } from "@/contexts/WorkspaceContext";

const PROJECT_MANAGERS = new Set<UserRole>(["Super Admin", "Owner", "Admin", "Manager", "Team Lead"]);

/** Display guidance only. Production authorization must be enforced by the data service. */
export function canManageProjects(role: UserRole) {
  return PROJECT_MANAGERS.has(role);
}

export function isProjectVisible(
  role: UserRole,
  userId: string | undefined,
  project: { project_members?: Array<{ user_id?: string | null }> | null },
) {
  return role !== "Client" || (!!userId && !!project.project_members?.some((member) => member.user_id === userId));
}
