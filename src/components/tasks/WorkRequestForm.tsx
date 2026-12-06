import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ClipboardList } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { db } from "@/lib/db";

type Project = { id: string; name: string };
const requestTypes = {
  bug: { label: "Bug report", hint: "What happened, and what were you expecting?" },
  creative: { label: "Creative brief", hint: "What needs making, for whom, and what should it achieve?" },
  support: { label: "Help request", hint: "What do you need help with, and what have you tried?" },
};

export function WorkRequestForm({ workspaceId, projects, preferredProject, onCreated }: {
  workspaceId: string; projects: Project[]; preferredProject: string; onCreated: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<keyof typeof requestTypes>("bug");
  const [projectId, setProjectId] = useState("");
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [created, setCreated] = useState<{ id: string; title: string } | null>(null);
  const busy = useRef(false);

  function changeOpen(next: boolean) {
    if (busy.current) return;
    if (next) {
      setKind("bug");
      setProjectId(projects.some(p => p.id === preferredProject) ? preferredProject : "");
      setTitle("");
      setDetails("");
      setCreated(null);
      setError("");
    }
    setOpen(next);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    if (!workspaceId || !projects.some(project => project.id === projectId) || !title.trim() || !details.trim()) {
      setError("Choose a project and add a title and details.");
      return;
    }
    setError("");
    setSending(true);
    busy.current = true;
    try {
      const row = await db.tasks.create({
        workspace_id: workspaceId, project_id: projectId, title: title.trim(),
        description: `${requestTypes[kind].label}\n\n${details.trim()}`,
        status: "To Do", priority: "Medium",
      });
      if (!row?.id) throw new Error("The saved task could not be opened.");
      setCreated({ id: row.id, title: title.trim() });
      onCreated();
    } catch {
      setError("Could not confirm that the request was saved. Check the task list before trying again.");
    } finally {
      busy.current = false;
      setSending(false);
    }
  }

  const selectClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger asChild>
      <Button type="button" variant="outline" size="sm" className="rounded-full"><ClipboardList aria-hidden className="mr-1.5 size-4" /> Submit a request</Button>
    </DialogTrigger>
    <DialogContent className="max-h-[90dvh] w-[calc(100%-1.5rem)] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{created ? "Request received" : "Submit a work request"}</DialogTitle>
        <DialogDescription>{created ? "A task was added to the project." : "This sample form adds one task to the project you choose."}</DialogDescription>
      </DialogHeader>
      {created ? <div className="space-y-4">
        <p className="break-words text-sm font-medium">{created.title}</p>
        <DialogFooter><Button asChild><Link onClick={() => changeOpen(false)} to={`/tasks?task=${encodeURIComponent(created.id)}`}>Open request task</Link></Button></DialogFooter>
      </div> : <form onSubmit={submit} className="space-y-3">
        <div className="space-y-1.5"><Label htmlFor="work-request-kind">Request type</Label>
          <select id="work-request-kind" className={selectClass} value={kind} onChange={event => setKind(event.target.value as keyof typeof requestTypes)}>
            {Object.entries(requestTypes).map(([value, type]) => <option key={value} value={value}>{type.label}</option>)}
          </select>
        </div>
        <div className="space-y-1.5"><Label htmlFor="work-request-project">Project</Label>
          <select id="work-request-project" className={selectClass} required value={projectId} onChange={event => setProjectId(event.target.value)}>
            <option value="">Choose a project</option>
            {projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>
        </div>
        <div className="space-y-1.5"><Label htmlFor="work-request-title">Request title</Label><Input id="work-request-title" required maxLength={120} value={title} onChange={event => setTitle(event.target.value)} /></div>
        <div className="space-y-1.5"><Label htmlFor="work-request-details">Details</Label>
          <Textarea id="work-request-details" required maxLength={4000} placeholder={requestTypes[kind].hint} value={details} onChange={event => setDetails(event.target.value)} />
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter><Button type="submit" disabled={sending}>{sending ? "Submitting…" : "Submit request"}</Button></DialogFooter>
      </form>}
    </DialogContent>
  </Dialog>;
}
