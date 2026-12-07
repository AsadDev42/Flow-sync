import { useEffect, useState } from "react";
import { ArrowUpRight, GitBranch, Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { localChildTasks, subscribeLocalBus } from "@/lib/backend/local";

type Props = Parameters<typeof localChildTasks.read>[0] & { editable: boolean; isChild: boolean };

export function TaskChildTasks({ workspaceId, projectId, taskId, editable, isChild }: Props) {
  const target = { workspaceId, projectId, taskId };
  const [snapshot, setSnapshot] = useState<ReturnType<typeof localChildTasks.read> | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [name, setName] = useState("");
  const [assignee, setAssignee] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const refresh = () => {
      try { setSnapshot(localChildTasks.read({ workspaceId, projectId, taskId })); }
      catch { setSnapshot(null); }
    };
    refresh();
    return subscribeLocalBus((event) => {
      const row = event.new ?? event.old;
      if (row?.workspace_id === workspaceId && ((event.table === "tasks" || event.table === "project_members") &&
        row.project_id === projectId || event.table === "workspace_members")) refresh();
    });
  }, [workspaceId, projectId, taskId, editable]);

  if (!snapshot) return null;
  const taskLink = (id: string) => "/tasks?" + new URLSearchParams({ project: projectId, task: id }).toString();
  if (isChild) {
    return snapshot.parent ? (
      <Link className="inline-flex max-w-full items-center gap-2 rounded-md text-sm font-medium text-primary hover:underline focus-visible:outline-primary"
        to={taskLink(snapshot.parent.id)}><GitBranch aria-hidden className="h-4 w-4 shrink-0" />
        <span className="min-w-0 break-all">Back to parent task: {snapshot.parent.title}</span>
      </Link>
    ) : <p className="text-sm text-muted-foreground">The parent task is no longer available.</p>;
  }
  const canAdd = editable && snapshot.canAdd;
  const done = snapshot.children.filter(child => ["done", "complete", "completed"].includes(child.status.toLowerCase())).length;
  return (
    <section aria-label="Subtasks" className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-medium"><GitBranch aria-hidden className="h-4 w-4 text-muted-foreground" /> Subtasks</h3>
        {canAdd && !expanded && <Button size="sm" variant="ghost" onClick={() => setExpanded(true)}>
          <Plus aria-hidden className="mr-1 h-4 w-4" /> Add subtask
        </Button>}
      </div>
      <p className="text-xs text-muted-foreground">{snapshot.children.length
        ? `${done} of ${snapshot.children.length} done`
        : "No subtasks yet. Subtasks can have their own assignee and status."}</p>
      {snapshot.children.length > 0 && <ul className="divide-y divide-border rounded-lg border border-border">
        {snapshot.children.map(child => <li key={child.id}>
          <Link to={taskLink(child.id)} className="flex items-center gap-3 rounded-md px-3 py-2.5 hover:bg-muted/50 focus-visible:outline-primary">
            <span className="min-w-0 flex-1 space-y-0.5">
              <span className="block break-words text-sm font-medium">{child.title}</span>
              <span className="block break-words text-xs text-muted-foreground">
                {child.status} · {snapshot.people.find(person => person.id === child.assigneeId)?.name
                  || (child.assigneeId ? "Former project member" : "Unassigned")}
              </span>
            </span>
            <ArrowUpRight aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
          </Link>
        </li>)}
      </ul>}
      {canAdd && expanded && <form className="space-y-2 rounded-lg border border-border p-3" onSubmit={event => {
        event.preventDefault();
        try {
          localChildTasks.create(target, name, assignee || null);
          setName(""); setAssignee(""); setError(""); setExpanded(false);
        } catch (failure) { setError(failure instanceof Error ? failure.message : "Couldn't add subtask."); }
      }}>
        <label className="block text-sm font-medium" htmlFor="child-task-name">Subtask name</label>
        <Input id="child-task-name" autoFocus value={name} onChange={event => setName(event.target.value)} required maxLength={160} />
        <label className="block text-sm font-medium" htmlFor="child-task-assignee">Subtask assignee</label>
        <select id="child-task-assignee" value={assignee} onChange={event => setAssignee(event.target.value)}
          className="h-10 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground focus-visible:outline-primary">
          <option value="">Unassigned</option>
          {snapshot.people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
        </select>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" type="submit" disabled={!name.trim()}>Create subtask</Button>
          <Button size="sm" type="button" variant="outline" onClick={() => { setExpanded(false); setError(""); }}>Cancel</Button>
        </div>
      </form>}
    </section>
  );
}
