import { beforeEach, describe, expect, it } from "vitest";
import { localProjectDiscussion } from "./local";

const key = "flowsync_local_db_v1";
const browserActor = "usr_asad_01";
const target = { workspaceId: "ws_test", projectId: "project_1" };
const membership = (user_id: string, role: string, status = "Active") => ({ user_id, role, status, workspace_id: "ws_test" });
const projectPerson = (user_id: string) => ({ project_id: "project_1", user_id, workspace_id: "ws_test" });

beforeEach(() => {
  sessionStorage.clear();
  localStorage.setItem(key, JSON.stringify({
    projects: [{ id: "project_1", workspace_id: "ws_test", status: "Active" }],
    workspace_members: [membership(browserActor, "Super Admin"), membership("sarah", "Member"), membership("bob", "Manager"),
      membership("ali", "Member", "Suspended"), membership("client", "Client")],
    project_members: [projectPerson("sarah"), projectPerson("ali"), projectPerson("client")],
    tasks: [],
    profiles: [{ id: browserActor, name: "Test author" }, { id: "sarah", name: "Sarah Khan" }, { id: "bob", name: "Bob Lane" },
      { id: "ali", name: "Ali Khan" }, { id: "client", name: "Restricted client" }],
  }));
});

describe("browser-local project discussion", () => {
  it("only mentions active internal members scoped to the project and alerts once", () => {
    expect(localProjectDiscussion.read(target).members).toEqual([{ id: "sarah", name: "Sarah Khan" }]);
    const comment = localProjectDiscussion.post(target, "@Sarah Khan, check this. @Sarah Khan @Bob Lane @Ali Khan @Restricted client");
    const result = JSON.parse(localStorage.getItem(key)!);
    expect(result.notifications).toHaveLength(1);
    expect(result.notifications[0]).toMatchObject({
      user_id: "sarah", workspace_id: "ws_test", type: "mention",
      link: `/projects/project_1?tab=discussion&comment=${comment.id}`, content: "Open the project discussion to view this comment.",
    });
    expect(localProjectDiscussion.read(target).comments).toEqual([comment]);
  });

  it("honors Client/Member previews and excludes unrelated projects", () => {
    expect(() => localProjectDiscussion.read({ ...target, workspaceId: "different" })).toThrow("not available");
    const preview = "flowsync.demo.role.ws_test";
    sessionStorage.setItem(preview, "Client");
    expect(() => localProjectDiscussion.post(target, "A comment")).toThrow("not available");
    sessionStorage.setItem(preview, "Member");
    expect(() => localProjectDiscussion.read(target)).toThrow("not available");
    const result = JSON.parse(localStorage.getItem(key)!);
    result.project_members.push(projectPerson(browserActor));
    localStorage.setItem(key, JSON.stringify(result));
    expect(localProjectDiscussion.read(target).canPost).toBe(true);
  });

  it("keeps archived projects read-only and leaves persisted data unchanged", () => {
    localProjectDiscussion.post(target, "Keep this update");
    const result = JSON.parse(localStorage.getItem(key)!);
    result.projects[0].is_archived = true;
    localStorage.setItem(key, JSON.stringify(result));
    expect(localProjectDiscussion.read(target)).toMatchObject({ canPost: false, comments: [{ body: "Keep this update" }] });
    expect(() => localProjectDiscussion.post(target, "Unaccepted update")).toThrow("read-only");
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(result);
  });
});
