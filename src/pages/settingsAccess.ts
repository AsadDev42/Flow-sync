/** Client-side settings affordances, not a substitute for server access rules. */
export function settingsAccess(role: string) {
  const isOwner = role === "Owner" || role === "Super Admin";
  const isAdmin = role === "Admin" || isOwner;
  const canAssign = (target: string) => isAdmin &&
    !["Owner", "Super Admin"].includes(target) && (target !== "Admin" || isOwner);
  return { isOwner, isAdmin, canAssign };
}
