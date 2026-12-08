import { useEffect, useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import { taskStage } from "@/lib/taskWorkflow";
import { dependencyStorageKey, parseTaskDependencies, validateTaskDependency, type TaskDependency } from "@/lib/taskDependencies";

type ProjectTask = {
  id: string; title: string; status?: string | null;
  workspace_id: string; project_id: string; is_archived?: boolean;
};

export function TaskDependencies({ taskId, workspaceId, projectId, reportBlocked, editable }: {
  taskId: string; workspaceId: string; projectId: string;
  reportBlocked: (taskId: string, blocked: boolean) => void;
  editable: boolean;
}) {
  const storageKey = dependencyStorageKey(workspaceId, projectId);
  const selectId = useId();
  const headingId = useId();
  const [tasks, setTasks] = useState<ProjectTask[]>([]);
  const [edges, setEdges] = useState<TaskDependency[]>([]);
  const [selection, setSelection] = useState("");
  const [direction, setDirection] = useState<"waiting" | "blocking">("waiting");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      try {
        setEdges(parseTaskDependencies(localStorage.getItem(storageKey)));
      } catch {
        setLoadError("Saved dependencies could not be read in this browser.");
      }
    };
    setLoadError("");
    setLoading(true);
    refresh();
    const sync = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) refresh();
    };
    window.addEventListener("storage", sync);
    void db.tasks.list(projectId).then((rows: ProjectTask[] | null) => {
      if (!active) return;
      setTasks((rows ?? []).filter((row) => row.project_id === projectId &&
        row.workspace_id === workspaceId && !row.is_archived && typeof row.id === "string"));
    }).catch(() => {
      if (active) setLoadError("Could not load tasks in this project.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; window.removeEventListener("storage", sync); };
  }, [projectId, workspaceId, storageKey, attempt]);

  const eligible = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);
  const visible = edges.filter((edge) => eligible.has(edge.taskId) && eligible.has(edge.waitsForId));
  const waiting = visible.filter((edge) => edge.taskId === taskId);
  const blocking = visible.filter((edge) => edge.waitsForId === taskId);
  const blocked = waiting.some((edge) => taskStage(eligible.get(edge.waitsForId)?.status) !== "Done");
  useEffect(() => { reportBlocked(taskId, blocked); }, [taskId, blocked, reportBlocked]);

  const store = (next: TaskDependency[]) => {
    localStorage.setItem(storageKey, JSON.stringify(next));
    setEdges(next);
  };
  const add = () => {
    if (!editable || !selection) return;
    setError("");
    try {
      const current = parseTaskDependencies(localStorage.getItem(storageKey));
      const next = direction === "waiting" ? { taskId, waitsForId: selection } : { taskId: selection, waitsForId: taskId };
      const problem = validateTaskDependency(current, next, new Set(eligible.keys()));
      if (problem) { setError(problem); return; }
      store([...current, next]);
      setSelection("");
    } catch {
      setError("Could not save the dependency in this browser.");
    }
  };
  const remove = (target: TaskDependency) => {
    if (!editable) return;
    setError("");
    try {
      const current = parseTaskDependencies(localStorage.getItem(storageKey));
      store(current.filter((edge) => edge.taskId !== target.taskId || edge.waitsForId !== target.waitsForId));
    } catch {
      setError("Could not remove the dependency in this browser.");
    }
  };

  const renderList = (list: TaskDependency[], mode: "waiting" | "blocking") => list.length > 0 ? (
    <ul className="space-y-1">
      {list.map((edge) => {
        const other = eligible.get(mode === "waiting" ? edge.waitsForId : edge.taskId)!;
        const params = new URLSearchParams({ project: projectId, task: other.id });
        return <li key={other.id} className="flex min-w-0 items-center gap-2 rounded-md border border-border px-2 py-1">
          <Link className="min-w-0 flex-1 break-words text-sm text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            to={`/tasks?${params}`}>{other.title}</Link>
          {mode === "waiting" && <span className="shrink-0 text-xs text-muted-foreground">{taskStage(other.status) === "Done" ? "Done" : "Open"}</span>}
          {editable && <Button size="sm" variant="ghost" type="button" onClick={() => remove(edge)} aria-label={`Remove ${mode} link to ${other.title}`}>Remove</Button>}
        </li>;
      })}
    </ul>
  ) : <p className="text-xs text-muted-foreground">None</p>;

  return <section className="space-y-3 rounded-xl border border-border p-3" aria-labelledby={headingId}>
    <h3 id={headingId} className="text-sm font-semibold">Dependencies</h3>
    <p className="text-xs text-muted-foreground">Demo only. These links stay in this browser and apply to the task detail workflow.</p>
    {loading ? <p role="status" className="text-sm text-muted-foreground">Loading project tasks…</p> : loadError ? <>
      <p role="alert" className="text-sm text-destructive">{loadError}</p>
      <Button size="sm" variant="outline" type="button" onClick={() => setAttempt((n) => n + 1)}>Retry dependencies</Button>
    </> : <>
      <div className="space-y-1"><h4 className="text-xs font-medium">Waiting on</h4>{renderList(waiting, "waiting")}</div>
      <div className="space-y-1"><h4 className="text-xs font-medium">Blocking</h4>{renderList(blocking, "blocking")}</div>
      {blocked && <p role="status" className="text-sm font-medium text-destructive">Finish the open dependencies before moving this task forward.</p>}
      {editable && <><div className="space-y-2">
        <label className="block text-xs font-medium" htmlFor={`${selectId}-direction`}>Dependency direction</label>
        <select id={`${selectId}-direction`} value={direction}
          className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
          onChange={(e) => { setDirection(e.target.value === "blocking" ? "blocking" : "waiting"); setError(""); }}>
          <option value="waiting">This task waits on another task</option>
          <option value="blocking">Another task waits on this task</option>
        </select>
        <label className="block text-xs font-medium" htmlFor={selectId}>Project task</label>
        <select id={selectId} value={selection} onChange={(e) => { setSelection(e.target.value); setError(""); }}
          className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
          <option value="">Choose a task</option>
          {tasks.filter((row) => row.id !== taskId).map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}
        </select>
      </div>
      <Button variant="outline" size="sm" type="button" onClick={add} disabled={!selection}>Add dependency</Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}</>}
    </>}
  </section>;
}
