import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { backendMode, db as backendDb } from "@/lib/backend";
import { verifyWorkspaceRole } from "@/lib/backend/workspaceMembership";
import { db } from "@/lib/db";
import { isProjectVisible } from "@/lib/projectAccess";
import { taskAccess } from "@/lib/taskAccess";

type ProjectOption = { id: string; name: string };

export default function AssistantTaskDestination({ userId, onConfirm }: {
  userId: string | null;
  onConfirm: (projectId: string) => Promise<boolean | void>;
}) {
  const { activeWorkspace, userRole, rolePermissions } = useWorkspace();
  const workspaceId = activeWorkspace?.id;
  const id = useId();
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [options, setOptions] = useState<ProjectOption[]>([]);
  const [selected, setSelected] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const pending = useRef(false);
  const generation = useRef(0);
  const permissions = rolePermissions[userRole];
  const canCreate = taskAccess(userRole, permissions).create;

  async function loadProjects(): Promise<ProjectOption[]> {
    // Hosted Assistant writes remain unavailable until its verified account flow exists.
    if (!workspaceId || !userId || !canCreate || backendMode !== "local") return [];
    const { data, error: membershipError } = await backendDb.from("workspace_members")
      .select("workspace_id,user_id,role,status").eq("workspace_id", workspaceId).eq("user_id", userId);
    if (membershipError) throw membershipError;
    const verified = verifyWorkspaceRole(data ?? [], workspaceId, userId, true);
    if (!verified || !taskAccess(verified.role, rolePermissions[verified.role]).create) return [];
    const rows = await db.projects.list(workspaceId);
    return (rows ?? []).filter(p => p.workspace_id === workspaceId && !p.is_archived &&
      isProjectVisible(p, userId, taskAccess(userRole, permissions).viewAll))
      .map(p => ({ id: p.id, name: p.name }));
  }

  useEffect(() => {
    const token = ++generation.current;
    setState("loading");
    setOptions([]);
    setSelected("");
    setError("");
    void loadProjects().then(next => {
      if (token !== generation.current) return;
      setOptions(next);
      setState("ready");
    }).catch(() => { if (token === generation.current) setState("failed"); });
    return () => { generation.current++; };
    // Role permissions are included so a revoked UI permission cannot leave options active.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, userId, userRole, permissions, canCreate, attempt]);

  async function confirm() {
    if (!selected || pending.current) return;
    pending.current = true;
    setSaving(true);
    setError("");
    const token = generation.current;
    try {
      const next = await loadProjects();
      if (token !== generation.current) return;
      if (!next.some(project => project.id === selected)) {
        setOptions(next);
        setSelected("");
        setError("That project is no longer available for new tasks. Choose an available project.");
        return;
      }
      const saved = await onConfirm(selected);
      if (saved === false && token === generation.current) setError("Task was not saved. Please try again.");
    } catch {
      if (token === generation.current) setError("Couldn’t check the destination. Please try again.");
    } finally {
      pending.current = false;
      if (token === generation.current) setSaving(false);
    }
  }

  return <div className="min-w-0 w-full space-y-2 text-sm">
    {state === "failed" ? <Button type="button" variant="outline" size="sm" onClick={() => setAttempt(value => value + 1)}>Retry loading projects</Button> :
      <>
        <label className="block font-medium" htmlFor={id}>Destination project</label>
        <select id={id} value={selected} disabled={saving || state === "loading" || !options.length}
          onChange={event => { setSelected(event.target.value); setError(""); }}
          className="h-9 w-full rounded-md border border-input bg-background px-2">
          <option value="">{state === "loading" ? "Loading projects…" : "Choose a project"}</option>
          {options.map(project => <option value={project.id} key={project.id}>{project.name}</option>)}
        </select>
        {state === "ready" && !options.length && <p role="status" className="text-muted-foreground">There are no available projects for a new task.</p>}
      </>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    <Button type="button" size="sm" disabled={!selected || saving} onClick={confirm}>{saving ? "Creating…" : "Create task"}</Button>
  </div>;
}
