import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { CheckSquare, ChevronDown, ChevronUp, MoreHorizontal, Pencil, Plus, Sparkles, Trash } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { db } from "@/lib/db";
import type { Subtask } from "@/lib/database.types";
import { isTaskStepComplete, moveTaskStep, nextTaskStepPosition, sortTaskSteps, taskStepCompletionPatch } from "@/lib/taskSteps";

const STEP_LIMIT = 200;

interface TaskStepsProps {
  taskId: string;
  taskTitle: string;
  workspaceId?: string;
  editable: boolean;
  allowAI: boolean;
  onActivity: (action: string) => void;
}

export function TaskSteps({ taskId, taskTitle, workspaceId, editable, allowAI, onActivity }: TaskStepsProps) {
  const headingId = useId();
  const addId = useId();
  const [stepsContainer, setStepsContainer] = useState<HTMLElement | null>(null);
  const [rows, setRows] = useState<Subtask[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [writeError, setWriteError] = useState("");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");
  const [rename, setRename] = useState<{ id: string; title: string } | null>(null);
  const [deleting, setDeleting] = useState<Subtask | null>(null);
  const active = useRef(false);
  const writeLock = useRef(false);
  const canWrite = !!workspaceId && editable;
  const canWriteRef = useRef(canWrite);
  const addInput = useRef<HTMLInputElement>(null);
  const renameInput = useRef<HTMLInputElement>(null);
  const movingFocusToRename = useRef(false);
  const focusAfterWrite = useRef<"add" | "rename" | null>(null);
  const [focusVersion, setFocusVersion] = useState(0);
  canWriteRef.current = canWrite;
  const completed = rows?.filter(isTaskStepComplete).length ?? 0;
  const disabled = busy || loading || !!loadError;

  // Save disables the inputs while writing and reading data back. Focus only
  // after React has committed the enabled inputs, rather than racing a frame.
  useLayoutEffect(() => {
    if (disabled || !canWrite || !focusAfterWrite.current) return;
    const focusTarget = focusAfterWrite.current;
    focusAfterWrite.current = null;
    (focusTarget === "rename" ? renameInput.current ?? addInput.current : addInput.current)?.focus();
  }, [canWrite, disabled, focusVersion]);

  useEffect(() => {
    active.current = true;
    let cancelled = false;
    setLoading(true);
    setLoadError("");
    void db.subtasks.list(taskId, workspaceId).then((value) => {
      if (!cancelled) setRows(sortTaskSteps(value ?? []));
    }).catch(() => {
      if (!cancelled) setLoadError("Couldn’t load steps. Try again.");
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
      active.current = false;
    };
  }, [taskId, workspaceId]);

  async function refresh() {
    setLoading(true);
    setLoadError("");
    try {
      const value = await db.subtasks.list(taskId, workspaceId);
      if (active.current) setRows(sortTaskSteps(value ?? []));
    } catch {
      if (active.current) setLoadError("Couldn’t load steps. Try again.");
    } finally {
      if (active.current) setLoading(false);
    }
  }

  async function save(action: () => Promise<void>, failure: string, focusTarget?: "add" | "rename") {
    if (!canWriteRef.current || !rows || loading || loadError || writeLock.current) return;
    writeLock.current = true;
    setBusy(true);
    setWriteError("");
    try {
      await action();
    } catch {
      if (active.current) setWriteError(failure);
    } finally {
      // Read back even after a partial legacy position repair or AI batch.
      if (active.current) {
        await refresh();
        if (active.current) {
          if (focusTarget) {
            focusAfterWrite.current = focusTarget;
            setFocusVersion((value) => value + 1);
          }
          setBusy(false);
        }
      }
      writeLock.current = false;
    }
  }

  function createStep(title: string, position: number) {
    return db.subtasks.create({ task_id: taskId, workspace_id: workspaceId, title, position, ...taskStepCompletionPatch(false) });
  }

  function focusAdd() {
    requestAnimationFrame(() => { if (active.current) addInput.current?.focus(); });
  }

  function cancelRename() {
    setRename(null);
    focusAdd();
  }

  function add(event: FormEvent) {
    event.preventDefault();
    const title = draft.trim();
    if (!title || !rows) return;
    void save(async () => {
      await createStep(title, nextTaskStepPosition(rows));
      if (active.current) {
        setDraft("");
        onActivity(`Added step: ${title}`);
      }
    }, "Couldn’t add the step. Review the list before trying again.", "add");
  }

  function submitRename(event: FormEvent, row: Subtask) {
    event.preventDefault();
    const title = rename?.title.trim();
    if (!title) return;
    if (title === row.title) { cancelRename(); return; }
    void save(async () => {
      await db.subtasks.update(row.id, taskId, { title }, workspaceId);
      if (active.current) {
        setRename(null);
        onActivity(`Renamed step: ${title}`);
      }
    }, "Couldn’t rename the step. Try again.", "rename");
  }

  function generate() {
    if (!allowAI || !rows) return;
    void save(async () => {
      const { generateAIResponse } = await import("@/lib/ai");
      const response = await generateAIResponse(`Generate 3–5 checklist step titles for the task "${taskTitle}". Return only a JSON array of strings.`, workspaceId || "");
      const parsed: unknown = JSON.parse(response.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/gi, ""));
      if (!Array.isArray(parsed) || parsed.length > 5 || !parsed.length ||
          parsed.some((item) => typeof item !== "string" || !item.trim() || item.trim().length > STEP_LIMIT)) throw new Error("Invalid steps");
      const titles = [...new Set<string>(parsed.map((item: string) => item.trim()))];
      const start = nextTaskStepPosition(rows);
      for (const [index, title] of titles.entries()) {
        if (!active.current || !canWriteRef.current) return;
        await createStep(title, start + index);
      }
      if (active.current) onActivity("Added generated task steps");
    }, "Couldn’t finish generating steps. Check which steps were added before retrying.");
  }

  return (
    <section ref={setStepsContainer} className="space-y-3" aria-labelledby={headingId} aria-busy={busy || loading}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={headingId} className="flex items-center gap-2 text-sm font-medium text-foreground">
          <CheckSquare aria-hidden="true" className="size-4 text-muted-foreground" /> Steps
        </h3>
        {canWrite && allowAI && (
          <Button type="button" variant="ghost" size="sm" className="h-8 px-2 text-xs text-primary" onClick={generate} disabled={disabled}>
            <Sparkles aria-hidden="true" className="size-3.5" /> Generate steps
          </Button>
        )}
      </div>

      {loadError ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-muted-foreground">{loadError}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => void refresh()}>Retry</Button>
        </div>
      ) : rows === null ? (
        <p role="status" className="text-sm text-muted-foreground">Loading steps…</p>
      ) : rows.length ? (
        <>
          <div className="flex items-center gap-3">
            <progress aria-label="Step progress" value={completed} max={rows.length} className="h-2 min-w-0 flex-1 accent-primary" />
            <span role="status" className="shrink-0 text-xs tabular-nums text-muted-foreground">{completed} of {rows.length} complete</span>
          </div>
          <ul aria-label="Task steps" className="space-y-1">
            {rows.map((row, index) => (
              <li key={row.id} className="rounded-lg border border-border/60 px-2 py-1">
                {canWrite && rename?.id === row.id ? (
                  <form className="flex flex-wrap items-center gap-2" onSubmit={(event) => submitRename(event, row)}>
                    <Input ref={renameInput} aria-label="Step name" value={rename.title} maxLength={STEP_LIMIT} disabled={disabled}
                      className="min-w-[8rem] flex-1" onChange={(event) => setRename({ id: row.id, title: event.target.value })}
                      onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); cancelRename(); } }} />
                    <Button type="submit" size="sm" disabled={disabled || !rename.title.trim()}>Save step</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={cancelRename} disabled={disabled}>Cancel</Button>
                  </form>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <label className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-sm">
                      <input type="checkbox" checked={isTaskStepComplete(row)} disabled={!canWrite || disabled}
                        className="size-4 shrink-0 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                        onChange={(event) => {
                          const checked = event.target.checked;
                          void save(async () => {
                            await db.subtasks.update(row.id, taskId, taskStepCompletionPatch(checked), workspaceId);
                            if (active.current) onActivity(`Marked step "${row.title}" as ${checked ? "complete" : "incomplete"}`);
                          }, "Couldn’t update the step. Try again.");
                        }} />
                      <span className={`break-words [overflow-wrap:anywhere] ${isTaskStepComplete(row) ? "line-through text-muted-foreground" : "text-foreground"}`}>{row.title}</span>
                    </label>
                    {canWrite && (
                      // Keep the step menu in the task sheet’s focus boundary.
                      <DropdownMenu modal={false}>
                        <DropdownMenuTrigger asChild>
                          <Button type="button" variant="ghost" size="icon" aria-label={`Actions for step ${row.title}`} disabled={disabled} className="size-9 shrink-0 text-muted-foreground">
                            <MoreHorizontal aria-hidden="true" className="size-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent portalContainer={stepsContainer} align="end" onCloseAutoFocus={(event) => {
                          if (!movingFocusToRename.current) return;
                          movingFocusToRename.current = false;
                          event.preventDefault();
                          requestAnimationFrame(() => { if (active.current) renameInput.current?.focus(); });
                        }}>
                          <DropdownMenuItem onSelect={() => {
                            movingFocusToRename.current = true;
                            setRename({ id: row.id, title: row.title });
                          }}><Pencil aria-hidden="true" className="mr-2 size-4" />Rename</DropdownMenuItem>
                          {([-1, 1] as const).map((direction) => (
                            <DropdownMenuItem key={direction} disabled={direction < 0 ? index === 0 : index === rows.length - 1}
                              onSelect={() => void save(async () => {
                                for (const change of moveTaskStep(rows, row.id, direction)) {
                                  if (!active.current || !canWriteRef.current) break;
                                  await db.subtasks.update(change.id, taskId, { position: change.position }, workspaceId);
                                }
                              }, "Couldn’t finish reordering steps. Review the latest order before retrying.")}>
                              {direction < 0 ? <ChevronUp aria-hidden="true" className="mr-2 size-4" /> : <ChevronDown aria-hidden="true" className="mr-2 size-4" />}
                              {direction < 0 ? "Move up" : "Move down"}
                            </DropdownMenuItem>
                          ))}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onSelect={() => setDeleting(row)}><Trash aria-hidden="true" className="mr-2 size-4" />Delete step</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">No steps yet.</p>
      )}
      {writeError && <p role="alert" className="text-sm text-muted-foreground">{writeError}</p>}
      {canWrite && rows !== null && !loadError && (
        <form className="flex min-w-0 items-center gap-2" onSubmit={add}>
          <label htmlFor={addId} className="sr-only">New step</label>
          <Input ref={addInput} id={addId} value={draft} maxLength={STEP_LIMIT} placeholder="Add a checklist step" onChange={(event) => setDraft(event.target.value)} className="min-w-0 flex-1" disabled={disabled} />
          <Button type="submit" size="sm" className="h-10 shrink-0" disabled={disabled || !draft.trim()}>
            <Plus aria-hidden="true" className="size-4" /> Add step
          </Button>
        </form>
      )}
      {canWrite && (
        <AlertDialog open={!!deleting} onOpenChange={(open) => { if (!open) setDeleting(null); }}>
          <AlertDialogContent onCloseAutoFocus={(event) => { event.preventDefault(); addInput.current?.focus(); }}>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this step?</AlertDialogTitle>
              <AlertDialogDescription>This removes “{deleting?.title}” from this task's checklist.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={() => {
                const row = deleting;
                if (!row) return;
                void save(async () => {
                  await db.subtasks.delete(row.id, taskId, workspaceId);
                  if (active.current) onActivity(`Deleted step: ${row.title}`);
                }, "Couldn’t delete the step. Try again.");
              }}>Delete step</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </section>
  );
}
