import { isProjectVisible, projectAccess } from './projectAccess';

/** UI capabilities complement, and never replace, backend authorization. */
export function taskAccess(role: string, permissions: Record<string, boolean> = {}) {
  const full = ['Super Admin', 'Owner'].includes(role);
  const writable = role !== 'Client';
  return {
    create: writable && (full || !!permissions['Create Tasks']),
    edit: writable && (full || !!permissions['Edit Tasks']),
    remove: writable && (full || !!permissions['Delete Tasks']),
    columns: writable && (full || !!permissions['Edit Tasks']),
    moderateComments: ['Super Admin', 'Owner', 'Admin'].includes(role),
    viewAll: projectAccess(role, permissions).viewAll,
  };
}

export function visibleTaskScope(projects: any[], tasks: any[], memberships: any[], userId: string, viewAll: boolean) {
  const assigned = tasks.filter(t => t.assignee_id === userId).map(t => t.project_id);
  const visibleProjects = projects.filter(p => isProjectVisible({
    ...p,
    project_members: [...(p.project_members || []), ...memberships.filter(m => m.project_id === p.id)],
  }, userId, viewAll, assigned));
  const ids = new Set(visibleProjects.map(p => p.id));
  return { projects: visibleProjects, tasks: tasks.filter(t => ids.has(t.project_id)) };
}

export function canDeleteTaskComment(comment: any, userId: string, moderate: boolean) {
  return !!userId && (moderate || comment?.user_id === userId);
}
