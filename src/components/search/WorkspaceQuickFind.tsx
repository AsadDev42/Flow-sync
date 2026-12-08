import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CheckSquare, FileText, Folder, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useWorkspace, type UserRole } from "@/contexts/WorkspaceContext";
import { db } from "@/lib/db";
import { backendMode } from "@/lib/backend";
import { createQuickFindIndex, searchQuickFind, type QuickFindItem } from "./quickFindResults";

type Scope = { workspaceId: string; userId: string; role: UserRole };

export function WorkspaceQuickFind() {
  const { activeWorkspace, userProfile, userRole } = useWorkspace();
  if (!activeWorkspace?.id || !userProfile?.id) return null;
  const scope = { workspaceId: activeWorkspace.id, userId: userProfile.id, role: userRole };
  return <ScopedQuickFind key={JSON.stringify([scope.workspaceId, scope.userId, scope.role])} {...scope} />;
}

function ScopedQuickFind({ workspaceId, userId, role }: Scope) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [filesUnavailable, setFilesUnavailable] = useState(false);
  const searchFiles = backendMode === "local" && role !== "Client";
  const [index, setIndex] = useState<{ state: "loading" | "error" | "ready"; items: QuickFindItem[] }>({
    state: "loading", items: [],
  });
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setFilesUnavailable(false);
    setIndex({ state: "loading", items: [] });
    Promise.all([
      db.projects.list(workspaceId),
      role === "Client" ? Promise.resolve([]) : db.tasks.listWorkspaceTasks(workspaceId),
      searchFiles ? db.files.list(workspaceId).then(rows => Array.isArray(rows) ? rows : null, () => null) : Promise.resolve([]),
    ]).then(([projects, tasks, files]) => {
      if (active) {
        setFilesUnavailable(files === null);
        setIndex({ state: "ready", items: createQuickFindIndex(projects ?? [], tasks ?? [], { workspaceId, userId, role }, files ?? []) });
      }
    }).catch(() => {
      if (active) setIndex({ state: "error", items: [] });
    });
    return () => { active = false; };
  }, [open, workspaceId, userId, role, attempt, searchFiles]);

  function changeOpen(value: boolean) {
    setOpen(value);
    if (!value) { setQuery(""); setIndex({ state: "loading", items: [] }); }
  }

  const { items, total } = searchQuickFind(index.items, query);
  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" aria-label="Search workspace" title="Quick find"
          className="h-10 w-10 min-w-0 shrink-0 justify-center rounded-xl px-0 text-muted-foreground hover:text-foreground md:w-full md:justify-start md:gap-2.5 md:px-3.5">
          <Search aria-hidden="true" className="h-5 w-5 shrink-0" />
          <span className="hidden min-w-0 flex-1 truncate text-left md:block">Search workspace</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] w-[calc(100%-1.5rem)] overflow-y-auto rounded-2xl p-4 sm:p-6"
        onOpenAutoFocus={(event) => { if (input.current) { event.preventDefault(); input.current.focus(); } }}>
        <DialogHeader>
          <DialogTitle>Quick find</DialogTitle>
          <DialogDescription>{role === "Client" ? "Find a project in this workspace." : searchFiles ? "Find a project, task, or file name in this workspace." : "Find a project or task in this workspace."}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="workspace-quick-find">Search by name</Label>
          <Input ref={input} id="workspace-quick-find" type="search" placeholder={role === "Client" ? "Project name" : searchFiles ? "Project, task, or file name" : "Project or task name"}
            autoComplete="off" maxLength={120} value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
        {index.state === "error" ? <div className="space-y-2">
          <p role="status" className="text-sm text-muted-foreground">Couldn’t load this workspace’s results.</p>
          <Button type="button" variant="outline" size="sm" onClick={() => setAttempt((value) => value + 1)}>Retry</Button>
        </div> : <div className="space-y-2">
          <p role="status" className="text-sm text-muted-foreground">
            {index.state === "loading" ? "Loading projects and tasks…" : query.trim().length < 2 ? "Enter at least 2 characters."
              : total === 0 ? "No matches. Try a different name."
              : items.length < total ? `Showing ${items.length} of ${total} matches. Type more to narrow your search.`
              : `${total} ${total === 1 ? "match" : "matches"}`}
          </p>
          {filesUnavailable && <p className="text-sm text-muted-foreground">
            File names couldn’t load. <Button type="button" size="sm" variant="ghost" onClick={() => setAttempt(value => value + 1)}>Retry search</Button>
          </p>}
          {!!items.length && <ul aria-label="Quick find results" className="divide-y divide-border rounded-xl border border-border">
            {items.map((item) => {
              const Icon = item.kind === "Project" ? Folder : item.kind === "File" ? FileText : CheckSquare;
              return <li key={item.kind + ":" + item.id}>
                <Link to={item.to} onClick={() => changeOpen(false)} className="flex min-h-11 items-center gap-3 px-3 py-2 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary">
                  <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-foreground">{item.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">{item.kind}{item.project ? ` · ${item.project}` : ""}</span>
                  </span>
                </Link>
              </li>;
            })}
          </ul>}
        </div>}
      </DialogContent>
    </Dialog>
  );
}
