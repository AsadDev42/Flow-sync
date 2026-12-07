import { isProjectVisible, projectAccess } from "../projectAccess";
import { resolveMentionedMembers } from "../messageMentions";
import { verifyWorkspaceRole } from "./workspaceMembership";

type RecordRow = Record<string, any>;
type Tables = Record<string, RecordRow[]>;
export type ReplyTarget = { actorId: string; workspaceId: string; projectId: string; taskId: string; commentId: string };
export type TaskCommentReply = { id: string; workspace_id: string; project_id: string; task_id: string; comment_id: string; user_id: string; author_name: string; content: string; created_at: string };
export const taskReplyLimit = 2000;

export function scopeTaskCommentReplies(
  tables: Tables, target: ReplyTarget, sessionUserId: string, preview: string | null,
) {
  const { actorId, workspaceId, projectId, taskId, commentId } = target;
  const unavailable = () => new Error("Replies are not available for this comment.");
  if (!actorId || actorId !== sessionUserId || !workspaceId || !projectId || !taskId || !commentId) throw unavailable();
  function unique(list: RecordRow[] | undefined, id: string) {
    const rows = (list ?? []).filter(row => row.id === id);
    if (rows.length !== 1) throw unavailable();
    return rows[0];
  }
  const project = unique(tables.projects, projectId);
  const task = unique(tables.tasks, taskId);
  const comment = unique(tables.task_comments, commentId);
  const workspaceMembers = tables.workspace_members ?? [];
  const membership = verifyWorkspaceRole(workspaceMembers, workspaceId, actorId, true);
  if (!membership || preview === "Client" || membership.role === "Client"
    || project.workspace_id !== workspaceId || task.workspace_id !== workspaceId || task.project_id !== projectId
    || comment.workspace_id !== workspaceId || comment.task_id !== taskId) throw unavailable();

  const members = (tables.project_members ?? []).filter(row => row.project_id === projectId && (row.workspace_id == null || row.workspace_id === workspaceId));
  const assigned = (tables.tasks ?? []).some(row => row.project_id === projectId && row.workspace_id === workspaceId && !row.is_archived && row.assignee_id === actorId);
  if (!isProjectVisible({ ...project, project_members: members }, actorId,
    preview !== "Member" && projectAccess(membership.role).viewAll, assigned ? [projectId] : [])) throw unavailable();

  const pinned = new Set<string>([...members.map(row => row.user_id), project.created_by, task.assignee_id]);
  const active = [...pinned].filter(id => {
    if (typeof id !== "string" || id === actorId) return false;
    const recipient = verifyWorkspaceRole(workspaceMembers, workspaceId, id, true);
    return recipient != null && recipient.role !== "Client";
  });
  const profiles = new Map((tables.profiles ?? []).map(row => [row.id, typeof row.name === "string" ? row.name.trim().replace(/\s+/gu, " ") : ""]));
  const names = new Map(active.map(id => [id, profiles.get(id) ?? ""]).filter((pair): pair is [string, string] => !!pair[1]));
  const replies = ((tables.task_comment_replies ?? []) as TaskCommentReply[]).filter(row =>
    row.workspace_id === workspaceId && row.project_id === projectId && row.task_id === taskId && row.comment_id === commentId);
  return { replies, names, authorName: profiles.get(actorId) || "Team member",
    canPost: !task.is_archived && !project.is_archived && String(project.status).toLowerCase() !== "archived" };
}

export function stageTaskCommentReply(tables: Tables, target: ReplyTarget, sessionUserId: string, preview: string | null, value: string) {
  const { replies, names, authorName, canPost } = scopeTaskCommentReplies(tables, target, sessionUserId, preview);
  if (!canPost) throw new Error("Archived tasks and projects are read-only.");
  const content = value.trim();
  if (!content || content.length > taskReplyLimit) throw new Error(`Write a reply of up to ${taskReplyLimit} characters.`);
  if (replies.length >= 100) throw new Error("This demo thread has reached its reply limit.");
  const { actorId, workspaceId, projectId, taskId, commentId } = target;
  const row: TaskCommentReply = {
    id: crypto.randomUUID(), project_id: projectId, workspace_id: workspaceId, task_id: taskId, comment_id: commentId,
    user_id: actorId, author_name: authorName, content, created_at: new Date().toISOString(),
  };
  const notifications = [...resolveMentionedMembers(content, names)].map(userId => ({
    id: crypto.randomUUID(), workspace_id: workspaceId, user_id: userId, type: "task",
    title: "You were mentioned in a task reply", content: "Open the task to view the discussion.",
    link: `/tasks?project=${encodeURIComponent(projectId)}&task=${encodeURIComponent(taskId)}`,
    is_read: false, created_at: row.created_at,
  }));
  tables.task_comment_replies = [...(tables.task_comment_replies ?? []), row];
  tables.notifications = [...(tables.notifications ?? []), ...notifications];
  return { row, notifications };
}
