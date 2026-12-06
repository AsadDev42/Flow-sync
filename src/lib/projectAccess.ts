export function projectAccess(role: string, permissions: Record<string, boolean> = {}) {
  const full = ['Super Admin', 'Owner'].includes(role);
  const client = role === 'Client';
  return { viewAll: !['Member', 'Client'].includes(role), create: !client && (full || !!permissions['Create Projects']), edit: !client && (full || !!permissions['Edit Projects']), remove: !client && (full || !!permissions['Delete Projects']), members: !client && (full || !!permissions['Manage Members']), tasks: !client && (full || !!permissions['Create Tasks']) };
}
export function isProjectVisible(project: any, userId: string, viewAll: boolean, assignedProjectIds: string[] = []) {
  return viewAll || project.created_by === userId || project.project_members?.some((m: any) => m.user_id === userId) || assignedProjectIds.includes(project.id);
}
