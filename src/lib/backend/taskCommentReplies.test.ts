import { describe, expect, it } from "vitest";
import { scopeTaskCommentReplies, stageTaskCommentReply } from "./taskCommentReplies";

function fixture() {
  const target = { actorId: "actor", workspaceId: "ws", projectId: "p", taskId: "t", commentId: "c" };
  const workspace_members = [
    ["actor", "Member", "Active"], ["reviewer", "Member", "Active"], ["blocked", "Member", "Suspended"],
    ["client", "Client", "Active"], ["guest", "Member", "Active"],
  ].map(([user_id, role, status]) => ({ workspace_id: "ws", user_id, role, status }));
  const project_members = ["actor", "reviewer", "blocked", "client"].map(user_id => ({ project_id: "p", user_id }));
  const tables = {
    workspace_members, project_members,
    profiles: workspace_members.map((p) => ({ id: p.user_id, name: p.user_id.toUpperCase() })),
    projects: [{ id: "p", workspace_id: "ws" }],
    tasks: [{ id: "t", project_id: "p", workspace_id: "ws" }],
    task_comments: [{ id: "c", task_id: "t", workspace_id: "ws" }],
    task_comment_replies: [],
    notifications: [],
  };
  return { target, tables };
}

describe("local task reply scope", () => {
  it("requires the verified actor, exact workspace, project, task and comment", () => {
    const { target, tables } = fixture();
    expect(() => scopeTaskCommentReplies(tables, target, "impersonator", null)).toThrow();
    for (const field of ["workspaceId", "projectId", "taskId", "commentId"]) {
      expect(() => scopeTaskCommentReplies(tables, { ...target, [field]: "other" }, "actor", null)).toThrow();
    }
    tables.task_comments[0].task_id = "other-task";
    expect(() => scopeTaskCommentReplies(tables, target, "actor", null)).toThrow();
  });
  it("blocks clients and restricts ordinary members to visible projects", () => {
    const { target, tables } = fixture();
    expect(() => scopeTaskCommentReplies(tables, target, "actor", "Client")).toThrow();
    tables.workspace_members[0].role = "Client";
    expect(() => scopeTaskCommentReplies(tables, target, "actor", "Super Admin")).toThrow();
    tables.workspace_members[0].role = "Member";
    tables.project_members.shift();
    expect(() => scopeTaskCommentReplies(tables, target, "actor", "Super Admin")).toThrow();
  });
  it("only notifies active eligible people once and sends no comment content", () => {
    const { target, tables } = fixture();
    const staged = stageTaskCommentReply(tables, target, "actor", null,
      "@reviewer @reviewer @guest @client @blocked Internal note");
    expect(staged.notifications).toHaveLength(1);
    expect(staged.notifications[0]).toMatchObject({
      user_id: "reviewer", workspace_id: "ws", content: "Open the task to view the discussion.",
      link: "/tasks?project=p&task=t",
    });
    expect(scopeTaskCommentReplies(tables, target, "actor", null).replies[0]).toEqual(staged.row);
  });
  it("sets archived projects read-only and does not write a reply or notification", () => {
    const { target, tables } = fixture();
    Object.assign(tables.projects[0], { status: "Archived" });
    expect(scopeTaskCommentReplies(tables, target, "actor", null).canPost).toBe(false);
    expect(() => stageTaskCommentReply(tables, target, "actor", null, "@reviewer test")).toThrow(/read-only/);
    expect(tables.task_comment_replies).toHaveLength(0);
    expect(tables.notifications).toHaveLength(0);
  });
});
