import { isProjectVisible } from "@/lib/projectVisibility";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { db } from "@/lib/db";
import { backendMode } from "@/lib/backend";
import { savePersonalSource, type MessageTaskSource } from "./messageTaskSource";

interface Props {
  source: MessageTaskSource;
  onClose: () => void;
}

export function MessageTaskDialog({ source, onClose }: Props) {
  const navigate = useNavigate();
  const { activeWorkspace, userProfile, userRole } = useWorkspace();
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [eligibleMembers, setEligibleMembers] = useState<{ id: string; name: string }[]>([]);
  const [title, setTitle] = useState("");
  const [project, setProject] = useState("");
  const [assignee, setAssignee] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const workspaceRef = useRef(activeWorkspace?.id);
  workspaceRef.current = activeWorkspace?.id;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  // The shared provenance field exists only in demo storage. A production
  // backend needs a migration and tested source permissions before sharing it.
  const tabOnlySource = source.scope === "personal" || backendMode !== "local";
  const storedSource: MessageTaskSource = tabOnlySource ? { ...source, scope: "personal" } : source;

  useEffect(() => {
    let cancelled = false;
    // Don't trust the global member cache: it can still contain the previous workspace.
    db.client.from("workspace_members").select("user_id, status, profiles(id, name)")
      .eq("workspace_id", source.workspaceId).then(({ data, error }: any) => {
        if (cancelled || error) return;
        setEligibleMembers((data ?? []).flatMap((row: any) => {
          const profile = row.profiles;
          const status = row.status?.toLowerCase();
          // Historic local seeds used presence labels in workspace membership rows.
          const active = status === "active" || (backendMode === "local" && ["online", "offline", "working", "away", "in meeting"].includes(status));
          return active && typeof row.user_id === "string" &&
            profile?.id === row.user_id && typeof profile.name === "string"
            ? [{ id: row.user_id, name: profile.name }] : [];
        }));
      }, () => { /* an unavailable assignee list does not prevent creating an unassigned task */ });
    db.projects.list(source.workspaceId).then((rows) => {
      if (cancelled) return;
      const items = (rows ?? []).filter((row: any) => row.workspace_id === source.workspaceId && !row.is_archived && isProjectVisible(userRole, userProfile?.id, row));
      setProjects(items);
      if (items.length === 1) setProject(items[0].id);
    }).catch(() => {
      if (!cancelled) setError("Couldn’t load projects. Close this dialog and try again.");
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [source.workspaceId, userRole, userProfile?.id]);

  if (source.workspaceId !== activeWorkspace?.id) return null;
  const canCreate = !loading && !!title.trim() && projects.some((entry) => entry.id === project) &&
    (!assignee || eligibleMembers.some((entry) => entry.id === assignee));

  async function createTask(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canCreate || inFlight.current || workspaceRef.current !== source.workspaceId) return;
    inFlight.current = true;
    setSaving(true);
    setError("");
    try {
      const { data: { user } } = await db.client.auth.getUser();
      if (!user?.id || workspaceRef.current !== source.workspaceId) throw new Error("Workspace changed");
      const task = await db.tasks.create({
        workspace_id: source.workspaceId,
        project_id: project,
        title: title.trim(),
        status: "To Do",
        priority: "Medium",
        assignee_id: assignee || null,
        created_by: user.id,
        ...(!tabOnlySource ? { source_channel_message: storedSource } : {}),
      });
      if (!task?.id) throw new Error("Task was not returned");
      const taskPath = `/tasks?${new URLSearchParams({ project, task: task.id })}`;
      // Demo-only. Production needs a server-side assignment event, not a
      // client-side permission to write to another user's inbox.
      if (backendMode === "local" && assignee && task.assignee_id === assignee && assignee !== user.id) {
        try {
          const { data: memberships, error: membershipError } = await db.client.from("workspace_members")
            .select("user_id, status").eq("workspace_id", source.workspaceId).eq("user_id", assignee);
          if (!membershipError && memberships?.some((row) => row.user_id === assignee && row.status?.toLowerCase() === "active")) {
            await db.notifications.create({
              workspace_id: source.workspaceId,
              user_id: assignee,
              type: "task",
              title: "A task was assigned to you",
              content: task.title,
              link: taskPath,
              is_read: false,
            });
          }
        } catch {
          // The task already exists. Never offer to recreate it because an alert failed.
        }
      }
      const personalLinkSaved = !tabOnlySource || savePersonalSource(storedSource, user.id, task.id);
      if (!mounted.current || workspaceRef.current !== source.workspaceId) return;
      onClose();
      toast.success("Task created", personalLinkSaved ? {} : { description: "This tab could not save a private source link." });
      navigate(taskPath);
    } catch {
      if (mounted.current) setError("Couldn’t create the task. Check your workspace and try again.");
    } finally {
      inFlight.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !inFlight.current) onClose(); }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100vw-1.5rem)] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Create task from message</DialogTitle>
          <DialogDescription>
            {tabOnlySource
              ? source.scope === "personal"
                ? "Only the title and choices you enter will be shared with the project. This private source link stays in this browser tab."
                : "Only the title and choices you enter will be shared with the project. The source link stays in this browser tab."
              : "The task links back to this channel message without copying its contents."}
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={createTask}>
          <div className="space-y-2">
            <Label htmlFor="message-task-title">Task title</Label>
            <Input id="message-task-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={180} placeholder="What needs to be done?" required autoFocus />
          </div>
          <div className="space-y-2">
            <Label htmlFor="message-task-project">Project</Label>
            <select id="message-task-project" className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm" value={project} onChange={(event) => setProject(event.target.value)} disabled={loading || saving} required>
              <option value="">{loading ? "Loading projects…" : "Choose a project"}</option>
              {projects.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
            </select>
            {!loading && !error && !projects.length && <p className="text-sm text-muted-foreground">No active projects. <Link className="font-semibold text-primary underline" to="/projects">Open Projects</Link> to create one.</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="message-task-assignee">Assignee (optional)</Label>
            <select id="message-task-assignee" className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm" value={assignee} onChange={(event) => setAssignee(event.target.value)} disabled={saving}>
              <option value="">Unassigned</option>
              {eligibleMembers.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
            </select>
          </div>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button type="submit" className="rounded-full" disabled={!canCreate || saving}>{saving ? "Creating…" : "Create task"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
