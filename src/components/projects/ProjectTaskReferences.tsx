import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Link2 } from "lucide-react";
import { db } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  readTaskReferences, referenceKey, referenceLimit, resolveSavedTaskReferences, resolveTaskReferenceChoices,
  writeTaskReference, type ReferenceChoice, type ReferenceScope, type TaskReference,
} from "./projectTaskReferences";

type Result = { state: "loading" | "error"; choices: ReferenceChoice[] } | { state: "ready"; choices: ReferenceChoice[] };

async function loadChoices(scope: ReferenceScope) {
  const { workspaceId, userId, viewAll } = scope;
  const [projects, tasks, memberships] = await Promise.all([
    db.projects.list(workspaceId), db.tasks.listWorkspaceTasks(workspaceId),
    viewAll ? Promise.resolve({ data: [], error: null }) : db.client.from("project_members")
      .select("project_id, user_id, workspace_id").eq("workspace_id", workspaceId).eq("user_id", userId),
  ]);
  if (memberships.error || !Array.isArray(projects) || !Array.isArray(tasks)) throw new Error("Could not load task references.");
  return resolveTaskReferenceChoices(projects, tasks, memberships.data ?? [], scope);
}

export default function ProjectTaskReferences(scope: ReferenceScope) {
  const { workspaceId, userId, targetId, viewAll } = scope;
  const scopeKey = referenceKey(scope);
  const [result, setResult] = useState<Result>({ state: "loading", choices: [] });
  const [saved, setSaved] = useState<TaskReference[]>([]);
  const [query, setQuery] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let active = true;
    const current = { workspaceId, userId, targetId, viewAll };
    async function refresh() {
      try {
        const refs = readTaskReferences(localStorage, current);
        const choices = await loadChoices(current);
        if (active) { setSaved(refs); setResult({ state: "ready", choices }); }
      } catch {
        if (active) setResult({ state: "error", choices: [] });
      }
    }
    function whenStorageChanges(event: StorageEvent) {
      if (event.key === scopeKey || event.key === null) void refresh();
    }
    void refresh();
    window.addEventListener("storage", whenStorageChanges);
    return () => { active = false; window.removeEventListener("storage", whenStorageChanges); };
  }, [workspaceId, userId, targetId, viewAll, scopeKey, attempt]);

  const visible = useMemo(() => resolveSavedTaskReferences(saved, result.choices), [saved, result]);
  const savedIds = new Set(saved.map((item) => item.taskId));
  const terms = query.trim().toLowerCase().split(/\s+/);
  const matches = query.trim().length >= 2 ? result.choices.filter((choice) => !savedIds.has(choice.taskId)
    && terms.every((term) => `${choice.title} ${choice.projectName}`.toLowerCase().includes(term))) : [];
  async function update(reference: TaskReference, remove: boolean) {
    if (busy || result.state !== "ready") return;
    setBusy(true);
    setNotice("");
    try {
      if (!remove) {
        const freshChoices = await loadChoices(scope);
        setResult({ state: "ready", choices: freshChoices });
        if (!resolveSavedTaskReferences([reference], freshChoices).length) throw new Error("That task is no longer available to link.");
      }
      setSaved(writeTaskReference(localStorage, scope, reference, remove));
      setQuery("");
      setNotice(remove ? "Reference removed. The original task is unchanged." : "Reference added. The original task is unchanged.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not update this reference.");
    } finally {
      setBusy(false);
    }
  }

  return <Card className="space-y-4 p-4 sm:p-5">
    <div className="space-y-1">
      <h2 className="flex items-center gap-2 text-base font-semibold"><Link2 aria-hidden="true" className="h-4 w-4" /> Linked tasks</h2>
      <p className="text-sm text-muted-foreground">Link to work in another project without copying it. Links are saved for you in this demo browser only and do not change project access or progress.</p>
    </div>
    {result.state === "loading" ? <p role="status" className="text-sm text-muted-foreground">Loading task references…</p>
      : result.state === "error" ? <div className="space-y-2">
        <p role="status" className="text-sm text-muted-foreground">Could not load task references.</p>
        <Button type="button" size="sm" variant="outline" onClick={() => { setResult({ state: "loading", choices: [] }); setAttempt((value) => value + 1); }}>Retry</Button>
      </div> : <>
        {visible.length ? <ul aria-label="Linked tasks" className="divide-y rounded-lg border border-border">
          {visible.map((reference) => <li key={reference.taskId} className="flex flex-wrap items-center gap-2 px-3 py-2">
            <Link to={reference.href} className="flex min-w-0 flex-1 items-center gap-2 rounded px-1 py-1 text-sm focus-visible:ring-2 focus-visible:ring-ring">
              <span className="min-w-0 break-words"><span className="block font-medium">{reference.title}</span><span className="block text-xs text-muted-foreground">From {reference.projectName}</span></span>
              <ArrowUpRight aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />
            </Link>
            <Button type="button" variant="ghost" size="sm" disabled={busy} aria-label={`Unlink ${reference.title}`} onClick={() => void update(reference, true)}>Unlink</Button>
          </li>)}
        </ul> : <p className="text-sm text-muted-foreground">No linked tasks available.</p>}
        {visible.length < saved.length && <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-muted-foreground">Some saved references are no longer available.</p>
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => {
            try {
              for (const item of saved) if (!visible.some((row) => row.taskId === item.taskId)) writeTaskReference(localStorage, scope, item, true);
              setSaved(readTaskReferences(localStorage, scope)); setNotice("Unavailable references cleared.");
            } catch { setNotice("Could not clear unavailable references."); }
          }}>Clear unavailable</Button>
        </div>}
        <div className="space-y-2 border-t border-border pt-4">
          <Label htmlFor="link-existing-task">Find an existing task</Label>
          <Input id="link-existing-task" type="search" value={query} maxLength={100} onChange={(event) => setQuery(event.target.value)} placeholder="Search by task or project name" />
          {query.trim().length >= 2 && (!matches.length ? <p className="text-sm text-muted-foreground">No available matches.</p>
            : <ul aria-label="Available tasks to link" className="divide-y rounded-lg border border-border">
              {matches.slice(0, 6).map((choice) => <li key={choice.taskId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className="min-w-0 break-words text-sm font-medium">{choice.title}<span className="block text-xs font-normal text-muted-foreground">{choice.projectName}</span></span>
                <Button type="button" size="sm" variant="outline" disabled={busy || saved.length >= referenceLimit} aria-label={`Link ${choice.title}`} onClick={() => void update(choice, false)}>Link task</Button>
              </li>)}
            </ul>)}
          {saved.length >= referenceLimit && <p className="text-sm text-muted-foreground">Link limit reached. Remove a reference first.</p>}
          <p role="status" className="text-sm text-muted-foreground">{notice}</p>
        </div>
      </>}
  </Card>;
}
