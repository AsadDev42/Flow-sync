import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { backendMode } from "@/lib/backend";
import { localTaskCustomFields, type TaskFieldsSnapshot, type TaskFieldTarget } from "@/lib/backend/localTaskCustomFields";
import { supportsTaskFieldManagement, taskFieldTypes, type TaskFieldType } from "@/lib/taskCustomFields";

type Props = TaskFieldTarget & {
  /** Use the current rendered role and Tasks' existing edit capability. This can only restrict session access. */
  role: string;
  canEditTask: boolean;
};

const typeLabels: Record<TaskFieldType, string> = { text: "Text", number: "Number", date: "Date" };
const message = (error: unknown) => error instanceof Error ? error.message : "Something went wrong. Please try again.";

export function TaskCustomFields(props: Props) {
  if (backendMode !== "local" || !props.workspaceId || !props.projectId || !props.taskId) return null;
  // Scope local form drafts to the actual record/role; never show a draft from a previous task.
  return <FieldsPanel key={JSON.stringify([props.workspaceId, props.projectId, props.taskId, props.role])} {...props} />;
}

function FieldsPanel({ workspaceId, projectId, taskId, role, canEditTask }: Props) {
  const [snapshot, setSnapshot] = useState<TaskFieldsSnapshot | null>(null);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [manageOpen, setManageOpen] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState<TaskFieldType>("text");
  const [rename, setRename] = useState<{ id: string; value: string } | null>(null);

  useEffect(() => {
    let ignore = false;
    localTaskCustomFields.read({ workspaceId, projectId, taskId }).then(
      value => { if (!ignore) setSnapshot(value); },
      failure => { if (!ignore) setError(message(failure)); },
    );
    return () => { ignore = true; };
  }, [workspaceId, projectId, taskId, reload]);

  const target = { workspaceId, projectId, taskId };
  const canManage = !!snapshot?.canManage && supportsTaskFieldManagement(role);
  const canEdit = !!snapshot?.canEdit && canEditTask && role !== "Client";
  const activeFields = snapshot?.definitions.filter(field => !field.archived) ?? [];

  async function perform(action: () => Promise<void>, success: string, after?: () => void) {
    if (busy) return;
    setBusy(true); setError(""); setFeedback("");
    let saved = false;
    try {
      await action();
      saved = true;
      after?.();
      setSnapshot(await localTaskCustomFields.read(target));
      setFeedback(success);
    } catch (failure) {
      setError(saved ? "Saved, but the panel could not refresh. Close and reopen the task." : message(failure));
    } finally { setBusy(false); }
  }

  function create(event: FormEvent) {
    event.preventDefault();
    void perform(() => localTaskCustomFields.create(target, name, type), "Project field added.", () => setName(""));
  }

  return (
    <section aria-label="Custom task fields" className="space-y-3 rounded-xl border border-border p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">Custom fields</h3>
          <p className="text-xs text-muted-foreground">Fields are shared by tasks in this project. Sample data stays in this browser.</p>
        </div>
        {canManage && <Button type="button" variant="outline" size="sm" aria-expanded={manageOpen} onClick={() => { setManageOpen(open => !open); setRename(null); }}>
          {manageOpen ? "Done managing" : "Manage project fields"}
        </Button>}
      </div>
      {error && <p role="alert" className="text-sm text-foreground">{error}</p>}
      <p role="status" className={feedback ? "text-xs text-muted-foreground" : "sr-only"}>{feedback}</p>
      {!snapshot && (error
        ? <Button type="button" variant="outline" size="sm" onClick={() => { setError(""); setReload(value => value + 1); }}>Retry</Button>
        : <p className="text-xs text-muted-foreground">Loading fields…</p>)}
      {snapshot && !activeFields.length && <p className="text-sm text-muted-foreground">No custom fields yet.</p>}

      {snapshot && activeFields.map(field => {
        const saved = snapshot.values[field.id] == null ? "" : String(snapshot.values[field.id]);
        const draft = drafts[field.id] ?? saved;
        const inputId = `task-field-value-${field.id}`;
        return canEdit ? (
          <form key={field.id} className="space-y-1" onSubmit={event => {
            event.preventDefault();
            void perform(() => localTaskCustomFields.save(target, field.id, draft), `${field.name} saved.`, () => {
              setDrafts(old => { const next = { ...old }; delete next[field.id]; return next; });
            });
          }}>
            <Label htmlFor={inputId} className="break-words">{field.name}</Label>
            <div className="flex flex-wrap gap-2">
              <Input id={inputId} value={draft} disabled={busy} className="min-w-0 flex-1 basis-32"
                type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
                step={field.type === "number" ? "any" : undefined} maxLength={field.type === "text" ? 500 : undefined}
                onChange={event => setDrafts(old => ({ ...old, [field.id]: event.target.value }))} />
              <Button variant="outline" size="sm" type="submit" disabled={busy || draft === saved} aria-label={`Save ${field.name}`}>Save</Button>
            </div>
          </form>
        ) : (
          <div key={field.id} className="min-w-0">
            <p className="break-words text-sm font-medium">{field.name}</p>
            <p className="break-words text-sm text-muted-foreground">{saved || "Not set"}</p>
          </div>
        );
      })}

      {canManage && manageOpen && snapshot && (
        <div className="space-y-3 border-t border-border pt-3">
          <h4 className="text-sm font-semibold">Fields for this project</h4>
          <form onSubmit={create} className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 grow basis-32 space-y-1">
              <Label htmlFor="new-task-field-name">Field name</Label>
              <Input id="new-task-field-name" value={name} disabled={busy} maxLength={60} required onChange={event => setName(event.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="new-task-field-type">Type</Label>
              <select id="new-task-field-type" className="block h-10 rounded-md border border-input bg-background px-2 text-sm"
                value={type} disabled={busy} onChange={event => {
                  const next = taskFieldTypes.find(item => item === event.target.value);
                  if (next) setType(next);
                }}>
                {taskFieldTypes.map(option => <option key={option} value={option}>{typeLabels[option]}</option>)}
              </select>
            </div>
            <Button type="submit" disabled={busy || !name.trim()}>Add field</Button>
          </form>
          {snapshot.definitions.map(field => (
            <div key={field.id} className="flex flex-wrap items-center gap-2 rounded-md border border-border p-2">
              <p className="min-w-0 flex-1 break-words text-sm">{field.name} <span className="text-xs text-muted-foreground">· {typeLabels[field.type]}{field.archived ? " · Archived" : ""}</span></p>
              {rename?.id === field.id ? (
                <form className="flex w-full flex-wrap items-center gap-2" onSubmit={event => {
                  event.preventDefault();
                  void perform(() => localTaskCustomFields.update(target, field.id, { name: rename.value }), "Project field renamed.", () => setRename(null));
                }}>
                  <Label className="sr-only" htmlFor={`rename-field-${field.id}`}>New name for {field.name}</Label>
                  <Input id={`rename-field-${field.id}`} className="min-w-0 flex-1 basis-32" maxLength={60}
                    value={rename.value} disabled={busy} onChange={event => setRename({ id: field.id, value: event.target.value })} />
                  <Button variant="outline" size="sm" type="submit" disabled={busy || !rename.value.trim()}>Save name</Button>
                  <Button variant="ghost" size="sm" type="button" disabled={busy} onClick={() => setRename(null)}>Cancel</Button>
                </form>
              ) : <>
                <Button type="button" variant="ghost" size="sm" disabled={busy} aria-label={`Rename ${field.name}`}
                  onClick={() => setRename({ id: field.id, value: field.name })}>Rename</Button>
                <Button type="button" variant="outline" size="sm" disabled={busy} aria-label={`${field.archived ? "Restore" : "Archive"} ${field.name}`}
                  onClick={() => void perform(() => localTaskCustomFields.update(target, field.id, { archived: !field.archived }),
                    field.archived ? "Project field restored." : "Project field archived. Its saved values are kept.")}>
                  {field.archived ? "Restore" : "Archive"}
                </Button>
              </>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
