/** Explicit Workspace settings save values. Appearance never changes the workspace name. */
export interface WorkspaceGeneralValues {
  name?: string;
  appearance?: Record<string, string>;
  brandColor: string;
  accentColor: string;
  color: string;
}

export function workspaceSettingsRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export function canSaveWorkspaceGeneral(role: string | undefined) {
  return role === "Owner" || role === "Super Admin" || role === "Admin";
}
