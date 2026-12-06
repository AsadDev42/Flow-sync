import { describe, expect, it } from 'vitest';
import { canDeleteTaskComment, taskAccess, visibleTaskScope } from './taskAccess';

describe('task permission boundaries', () => {
  it('keeps clients read-only even if legacy permission settings grant writes', () => {
    expect(taskAccess('Client', { 'Create Tasks': true, 'Edit Tasks': true, 'Delete Tasks': true })).toMatchObject({ create: false, edit: false, remove: false, columns: false, viewAll: false });
    expect(taskAccess('Member', { 'Create Tasks': true })).toMatchObject({ create: true, edit: false, remove: false });
    expect(taskAccess('Super Admin')).toMatchObject({ create: true, edit: true, remove: true, columns: true, viewAll: true });
  });
  it('shows shared project work for creators, members and assignees, excluding unrelated projects', () => {
    const projects = [{ id: 'owned', created_by: 'me' }, { id: 'joined' }, { id: 'assigned' }, { id: 'private' }];
    const tasks = [{ id: 'a', project_id: 'owned' }, { id: 'b', project_id: 'joined' }, { id: 'c', project_id: 'assigned', assignee_id: 'me' }, { id: 'd', project_id: 'private', assignee_id: 'other' }];
    const scoped = visibleTaskScope(projects, tasks, [{ project_id: 'joined', user_id: 'me' }], 'me', false);
    expect(scoped.projects.map(p => p.id)).toEqual(['owned', 'joined', 'assigned']);
    expect(scoped.tasks.map(t => t.id)).toEqual(['a', 'b', 'c']);
    expect(visibleTaskScope(projects, tasks, [], 'admin', true).tasks).toHaveLength(4);
  });
  it('allows comment deletion only by its author or an administrator', () => {
    expect(canDeleteTaskComment({ user_id: 'me' }, 'me', false)).toBe(true);
    expect(canDeleteTaskComment({ user_id: 'other' }, 'me', false)).toBe(false);
    expect(canDeleteTaskComment({ user_id: 'other' }, 'admin', true)).toBe(true);
    expect(canDeleteTaskComment({ user_id: 'other' }, '', true)).toBe(false);
  });
});
