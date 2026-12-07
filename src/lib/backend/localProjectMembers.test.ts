import { beforeEach, describe, expect, it } from "vitest";
import { LocalQueryBuilder } from "./local";
import { listLocalProjectsWithMembers } from "./localProjectMembers";
import { isProjectVisible } from "../projectVisibility";

describe("demo project membership hydration", () => {
  beforeEach(() => localStorage.clear());

  it("uses current relational links and the name, not stale project arrays", async () => {
    const workspace = "ws_flowsync_main";
    const project = "proj_01";
    const person = "usr_asad_01";
    await new LocalQueryBuilder("projects").update({ project_members: [{ user_id: "stale" }] }).eq("id", project);
    await new LocalQueryBuilder("project_members").insert([
      { id: "valid", project_id: project, workspace_id: workspace, user_id: person },
      { id: "duplicate", project_id: project, workspace_id: workspace, user_id: person },
      { id: "foreign", project_id: project, workspace_id: "another-workspace", user_id: "foreign" },
      { id: "legacy", project_id: project, user_id: "usr_sarah_02" },
    ]);
    const projects = await listLocalProjectsWithMembers(workspace);
    const row = projects.find(({ id }) => id === project);
    expect(row?.project_members).toEqual([
      expect.objectContaining({ user_id: person, profiles: expect.objectContaining({ name: "Asad Farooq" }) }),
      expect.objectContaining({ user_id: "usr_sarah_02", profiles: expect.objectContaining({ name: "Sarah Khan" }) }),
    ]);
    expect(projects.filter((p) => isProjectVisible("Client", person, p)).map((p) => p.id)).toEqual([project]);
    expect(projects.filter((p) => isProjectVisible("Client", "stale", p))).toEqual([]);
    await new LocalQueryBuilder("project_members").delete().eq("project_id", project).eq("user_id", person);
    expect((await listLocalProjectsWithMembers(workspace)).filter((p) => isProjectVisible("Client", person, p))).toEqual([]);
    expect(await listLocalProjectsWithMembers("another-workspace")).toEqual([]);
  });
});
