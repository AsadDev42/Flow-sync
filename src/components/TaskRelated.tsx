import { useCallback, useEffect, useId, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isProjectVisible } from "@/lib/projectAccess";
import { db } from "@/lib/db";
import { eligibleRelationTasks, parseRelated, relatedTasks, relationKey, setTaskRelationship, type RelatedEdge, type RelationTask } from "@/lib/taskRelated";

export function TaskRelated({ workspaceId, projectId, taskId, userId, viewAll, editable }: {
  workspaceId: string; projectId: string; taskId: string; userId: string; viewAll: boolean; editable: boolean;
}) {
  const key = relationKey(workspaceId, projectId);
  const headingId = useId();
  const searchId = useId();
  const [tasks, setTasks] = useState<Map<string, RelationTask> | null>(null);
  const [edges, setEdges] = useState<RelatedEdge[]>([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);

  const loadEligible = useCallback(async () => {
    const projects = await db.projects.list(workspaceId);
    const matches = (projects ?? []).filter((project: any) => project.id === projectId);
    const project = matches.length === 1 ? matches[0] : null;
    // A related link is never a sharing grant. Require actual project access,
    // rather than treating an assignment to one task as access to its peers.
    if (!project || project.is_archived || !isProjectVisible(project, userId, viewAll)) return new Map<string, RelationTask>();
    const rows: RelationTask[] | null = await db.tasks.list(projectId);
    return eligibleRelationTasks(rows ?? [], workspaceId, projectId);
  }, [workspaceId, projectId, userId, viewAll]);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      try {
        setEdges(parseRelated(localStorage.getItem(key)));
        setLoadError("");
      } catch {
        setEdges([]);
        setLoadError("Could not read saved links in this browser.");
      }
    };
    refresh();
    const sync = (event: StorageEvent) => { if (event.key === key || event.key === null) refresh(); };
    window.addEventListener("storage", sync);
    setTasks(null);
    void loadEligible().then((eligible) => {
      if (active) setTasks(eligible);
    }).catch(() => {
      if (active) setLoadError("Could not load available project tasks.");
    });
    return () => { active = false; window.removeEventListener("storage", sync); };
  }, [key, loadEligible, attempt]);

  const linked = tasks ? relatedTasks(edges, taskId, tasks) : [];
  const linkedIds = new Set(linked.map((task) => task.id));
  const term = query.trim().toLocaleLowerCase();
  const matches = term && tasks ? [...tasks.values()].filter((candidate) =>
    candidate.id !== taskId && !linkedIds.has(candidate.id) && candidate.title.toLocaleLowerCase().includes(term)) : [];
  const change = async (target: RelationTask, add: boolean) => {
    if (!editable || !tasks?.has(taskId)) return;
    setError("");
    setNotice("");
    try {
      const fresh = await loadEligible();
      const next = setTaskRelationship(parseRelated(localStorage.getItem(key)), taskId, target.id, fresh, add);
      localStorage.setItem(key, JSON.stringify(next));
      setTasks(fresh);
      setEdges(next);
      if (add) setQuery("");
      setNotice(add ? "Related task linked." : "Related task unlinked.");
    } catch {
      setError("Could not save this link. Check that both tasks are still available in this project and try again.");
    }
  };

  return <section className="space-y-3 rounded-xl border border-border p-3" aria-labelledby={headingId}>
    <h3 id={headingId} className="text-sm font-semibold">Related tasks</h3>
    <p className="text-xs text-muted-foreground">Demo links stay in this browser. They don’t block work or change task status.</p>
    {loadError ? <>
      <p role="alert" className="text-sm text-destructive">{loadError}</p>
      <Button type="button" size="sm" variant="outline" onClick={() => setAttempt((n) => n + 1)}>Retry related tasks</Button>
    </> : !tasks ? <p role="status" className="text-sm text-muted-foreground">Loading related tasks…</p> : !tasks.has(taskId) ? null : <>
      {linked.length ? <ul className="space-y-1">
        {linked.map((item) => <li key={item.id} className="flex min-w-0 items-center gap-2 rounded-md border border-border px-2 py-1">
          <Link className="min-w-0 flex-1 break-words text-sm text-primary underline-offset-4 hover:underline"
            to={`/tasks?${new URLSearchParams({ project: projectId, task: item.id })}`}>{item.title}</Link>
          {editable && <Button size="sm" type="button" variant="ghost" aria-label={`Unlink ${item.title}`} onClick={() => void change(item, false)}>Unlink</Button>}
        </li>)}
      </ul> : <p className="text-sm text-muted-foreground">No related tasks.</p>}
      {editable && <>
        <label className="block text-xs font-medium" htmlFor={searchId}>Find a task in this project</label>
        <Input id={searchId} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by task title" />
        {!!term && (matches.length ? <>
          <ul className="space-y-1">
            {matches.slice(0, 8).map((item) => <li key={item.id}>
              <Button type="button" variant="outline" size="sm" className="h-auto min-h-9 w-full justify-start whitespace-normal text-left"
                onClick={() => void change(item, true)}>Link {item.title}</Button>
            </li>)}
          </ul>
          {matches.length > 8 && <p className="text-xs text-muted-foreground">Showing the first 8 matches. Search a more specific title to narrow results.</p>}
        </> : <p className="text-xs text-muted-foreground">No unlinked tasks match your search.</p>)}
      </>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <p role="status" className="sr-only">{notice}</p>
    </>}
  </section>;
}
