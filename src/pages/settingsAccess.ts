/** Client-side settings affordances, not a substitute for server access rules. */
const owner = (role: string) => role === "Owner" || role === "Super Admin";
const admin = (role: string) => role === "Admin" || owner(role);

/** A demo preview may hide permissions but never grant beyond verified membership. */
export function settingsAccess(role: string, previewRole?: string) {
  const isOwner = owner(role) && (previewRole === undefined || owner(previewRole));
  const isAdmin = admin(role) && (previewRole === undefined || admin(previewRole));
  const canAssign = (target: string) => isAdmin &&
    !["Owner", "Super Admin"].includes(target) && (target !== "Admin" || isOwner);
  return { isOwner, isAdmin, canAssign };
}

export function permittedSettingsTab(tab: string, access: Pick<ReturnType<typeof settingsAccess>, "isOwner" | "isAdmin">) {
  if (tab === "permissions") return access.isOwner;
  if (["general", "workspace", "appearance"].includes(tab)) return access.isAdmin;
  return true;
}
