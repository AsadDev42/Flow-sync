import { LocalQueryBuilder } from "./local";
import type { Project } from "../database.types";

type LinkRow = { id: string; project_id: string; user_id: string; workspace_id?: string | null };
type MemberProfile = { id: string; name: string; avatar_url: string | null };

/** Treat the demo's project_members table as authoritative. The local
 * adapter does not implement embedded selects; cached project rows may
 * contain an old copy of the membership list. */
export async function listLocalProjectsWithMembers(workspaceId: string) {
  const { data, error } = await new LocalQueryBuilder("projects")
    .select("*").eq("workspace_id", workspaceId).order("created_at", { ascending: false });
  if (error) throw error;
  const projects = (data ?? []) as Project[];
  if (!projects.length) return projects;

  const { data: rows, error: membersError } = await new LocalQueryBuilder("project_members")
    .select("*").in("project_id", projects.map((p) => p.id));
  if (membersError) throw membersError;
  // Older local links stored only the project ID. It refers to a project
  // already selected in this workspace. Still reject explicit scope conflicts.
  const links = ((rows ?? []) as LinkRow[]).filter((row) =>
    row.user_id && (row.workspace_id == null || row.workspace_id === workspaceId),
  );
  const userIds = [...new Set(links.map((row) => row.user_id))];
  const profileById = new Map<string, MemberProfile>();
  if (userIds.length) {
    const { data: profiles, error: profileError } = await new LocalQueryBuilder("profiles")
      .select("*").in("id", userIds);
    if (profileError) throw profileError;
    for (const { id, name, avatar_url } of (profiles ?? []) as MemberProfile[]) {
      profileById.set(id, { id, name, avatar_url });
    }
  }
  const byProject = new Map<string, Map<string, LinkRow & { profiles: MemberProfile | null }>>();
  for (const link of links) {
    if (!byProject.has(link.project_id)) byProject.set(link.project_id, new Map());
    const members = byProject.get(link.project_id)!;
    if (!members.has(link.user_id)) {
      members.set(link.user_id, { ...link, profiles: profileById.get(link.user_id) ?? null });
    }
  }
  return projects.map((project) => ({
    ...project,
    project_members: [...(byProject.get(project.id)?.values() ?? [])],
  }));
}
