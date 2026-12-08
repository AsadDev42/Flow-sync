import { Link } from "react-router-dom";
import { TaskPlanningFields } from "@/components/TaskPlanningFields";
import { TaskChildTasks } from "@/components/TaskChildTasks";
import { localChildTasks } from "@/lib/backend/local";
import { TaskCommentThread } from "@/components/TaskCommentThread";
import { TaskRelated } from "@/components/TaskRelated";
import { TaskCustomFields } from "@/components/TaskCustomFields";
import { TaskSteps } from "@/components/TaskSteps";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { canDeleteTaskComment, taskAccess } from "@/lib/taskAccess";
import { TaskDependencies } from "@/components/TaskDependencies";
import { backendMode } from "@/lib/backend";
import { TaskMessageSource } from "@/components/TaskMessageSource";
import { useState, useEffect, useRef, useCallback } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { ArrowRight, Clock, MoreHorizontal, Copy, Archive, Trash, AlertCircle, Sparkles, FileText, Pencil, Paperclip, MessageSquare, Plus } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/db";
import { uploadFile, deleteFile, downloadFileBlob } from "@/lib/storage";
import { extractStoragePath, taskAttachmentPath, uniqueFileName } from "@/lib/storagePaths";

import { TASK_STAGES, STAGE_GUIDE, taskStage } from "@/lib/taskWorkflow";
const PRIORITIES = ["Low", "Medium", "High", "Urgent"] as const;
const DEBOUNCE_MS = 500;

interface TaskDetailSheetProps {
  task: any | null;
  onClose: () => void;
  restoreFocus?: (taskId: string) => void;
  onUpdate: (updatedTask: any) => void;
  onDelete: (task: any) => void;
  onDuplicate?: (task: any) => void;
  /** Optional: only rendered in the menu when a caller supplies it. */
  onArchive?: (task: any) => void;
  workspaceMembers: any[];
  activeWorkspace: any;
  userProfile: any;
}

function memberId(m: any): string {
  return m?.profile_id ?? m?.id ?? "";
}
function memberName(m: any): string {
  return m?.profiles?.name || m?.name || m?.profiles?.email || m?.email || "Unknown";
}

export function TaskDetailSheet({
  task,
  onClose,
  restoreFocus,
  onUpdate,
  onDelete,
  onDuplicate,
  onArchive,
  workspaceMembers,
  activeWorkspace,
  userProfile,
}: TaskDetailSheetProps) {
  const { userRole, rolePermissions } = useWorkspace();
  const access = taskAccess(userRole, rolePermissions[userRole]);
  const [comments, setComments] = useState<any[]>([]);
  const [activities, setActivities] = useState<any[]>([]);
  const [attachments, setAttachments] = useState<any[]>([]);
  const [newComment, setNewComment] = useState("");
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [mobilePane, setMobilePane] = useState<"details" | "activity">("details");
  const [changingStage, setChangingStage] = useState(false);
  const [sheetHost, setSheetHost] = useState<HTMLDivElement | null>(null);
  const [taskMenuOpen, setTaskMenuOpen] = useState(false);
  const stageBusy = useRef(false);
  const [dependencyBlock, setDependencyBlock] = useState<{ id: string; blocked: boolean } | null>(null);
  const reportBlocked = useCallback((id: string, blocked: boolean) => {
    setDependencyBlock({ id, blocked });
  }, []);

  // Optimistic local copy of the task being edited. Text fields update this
  // immediately and persist through a ~500ms debounce (B25); picker fields
  // persist immediately. On failure the local + parent state reverts to the
  // last committed value and the real error is toasted.
  const [localTask, setLocalTask] = useState<any>(null);
  const committedRef = useRef<any>(null);
  const pendingTextSaves = useRef<Record<string, { timer: ReturnType<typeof setTimeout>; run: () => Promise<boolean> }>>({});
  const inFlightTextSaves = useRef(new Set<Promise<boolean>>());
  const closingSheet = useRef(false);
  const [savingBeforeClose, setSavingBeforeClose] = useState(false);
  const taskIdRef = useRef<string | null>(null);

  const workspaceId: string | undefined =
    task?.workspace_id || localTask?.workspace_id || activeWorkspace?.id;
  const editScope = task?.id && userProfile?.id && workspaceId && workspaceId === activeWorkspace?.id && access.edit && !task.is_archived
    ? JSON.stringify([workspaceId, task.id, userProfile.id, userRole]) : null;
  const currentEditScope = useRef(editScope);
  currentEditScope.current = editScope;

  useEffect(() => {
    if (task?.id && task.id !== taskIdRef.current) {
      taskIdRef.current = task.id;
      setLocalTask(task);
      committedRef.current = task;
    } else if (task && taskIdRef.current === task.id && !localTask) {
      setLocalTask(task);
      committedRef.current = task;
    }
    if (!task) {
      taskIdRef.current = null;
      setLocalTask(null);
      committedRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task?.id]);

  // Keep optimistic state in step with external changes to non-edited fields.
  useEffect(() => {
    if (task && localTask && task.id === localTask.id) {
      setLocalTask((prev: any) => (prev ? { ...task, title: prev.title, description: prev.description } : task));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task]);

  useEffect(() => {
    return () => {
      Object.values(pendingTextSaves.current).forEach(({ timer }) => clearTimeout(timer));
      pendingTextSaves.current = {};
    };
  }, [editScope]);

  const loadDetails = useCallback(async (taskId: string) => {
    const results = await Promise.allSettled([
      db.taskComments.list(taskId),
      db.taskAttachments.list(taskId),
      db.activity.listForEntity(taskId),
    ]);
    if (taskIdRef.current !== taskId) return;
    const [com, att, act] = results;
    if (com.status === "fulfilled") setComments(com.value || []);
    if (att.status === "fulfilled") setAttachments(att.value || []);
    if (act.status === "fulfilled") setActivities(act.value || []);
    const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult | undefined;
    if (failed) {
      toast.error(failed.reason?.message || "Failed to load some task details");
    }
  }, []);

  useEffect(() => {
    if (task?.id) {
      setMobilePane("details");
      setTaskMenuOpen(false);
      setNewComment("");
      setComments([]);
      setAttachments([]);
      setActivities([]);
      loadDetails(task.id);
    }
  }, [task?.id, loadDetails]);

  if (!task || !localTask || task.id !== localTask.id) return null;
  const inWorkspace = Boolean(userProfile?.id && workspaceId && workspaceId === activeWorkspace?.id);
  const canEditTask = inWorkspace && access.edit && !localTask.is_archived;
  const canDuplicateTask = inWorkspace && access.create && !!onDuplicate;
  const canArchiveTask = canEditTask && !!onArchive;
  const canDeleteTask = inWorkspace && access.remove;
  const canUseTaskAI = canEditTask && (userRole === "Owner" || userRole === "Super Admin" || !!rolePermissions[userRole]?.["Access AI Assistant"]);
  let assigneeOptions = workspaceMembers;
  if (backendMode === "local" && task.parent_task_id) {
    assigneeOptions = [];
    if (workspaceId && workspaceId === task.workspace_id && workspaceId === activeWorkspace?.id) {
      try {
        assigneeOptions = localChildTasks.read({ workspaceId, projectId: task.project_id, taskId: task.id }).people;
      } catch { /* Never show workspace-wide assignment options on a subtask. */ }
    }
  }

  const logActivity = (action: string, details: any = {}) => {
    if (workspaceId) {
      // db.activity.log never throws (it logs internally), fire-and-forget.
      Promise.resolve(db.activity.log(workspaceId, action, "task", task.id, details)).catch(() => {});
    }
  };

  const refreshActivity = async () => {
    try {
      const data = await db.activity.listForEntity(task.id);
      setActivities(data || []);
    } catch {
      /* activity refresh is best-effort */
    }
  };

  /** Immediate save for picker/select fields, with revert + real error toast. */
  const saveFieldNow = async (field: string, value: any, activityAction?: string) => {
    if (!canEditTask) return false;
    const taskId = task.id.toString();
    const previous = committedRef.current ? { ...committedRef.current } : { ...localTask };
    const next = { ...localTask, [field]: value };
    setLocalTask(next);
    onUpdate(next);
    try {
      const saved: any = await db.tasks.update(taskId, { [field]: value });
      if (taskIdRef.current !== taskId) return false;
      const committed = { ...next, ...(saved && typeof saved === "object" ? saved : {}), [field]: value };
      committedRef.current = committed;
      setLocalTask(committed);
      onUpdate(committed);
      if (activityAction) {
        logActivity(activityAction, { [field]: value });
        refreshActivity();
      }
      return true;
    } catch (err: any) {
      if (taskIdRef.current !== taskId) return false;
      committedRef.current = previous;
      setLocalTask(previous);
      onUpdate(previous);
      toast.error(err?.message || `Failed to update ${field}`);
      return false;
    }
  };

  /** Flush queued text edits when the user explicitly closes the sheet. */
  const saveFieldDebounced = (field: string, value: any, activityAction?: string) => {
    if (!canEditTask || !editScope || closingSheet.current) return;
    const next = { ...localTask, [field]: value };
    setLocalTask(next);
    onUpdate(next);
    const previousPending = pendingTextSaves.current[field];
    if (previousPending) clearTimeout(previousPending.timer);
    const stillCurrent = () => currentEditScope.current === editScope && taskIdRef.current === task.id;
    const persist = async () => {
      if (!stillCurrent()) return false;
      const previous = committedRef.current ? { ...committedRef.current } : { ...task };
      try {
        const saved: any = await db.tasks.update(task.id.toString(), { [field]: value });
        if (!stillCurrent()) return false;
        committedRef.current = { ...(committedRef.current || {}), ...(saved && typeof saved === "object" ? saved : {}), [field]: value };
        if (activityAction) {
          logActivity(activityAction, { [field]: value });
          refreshActivity();
        }
        return true;
      } catch (err: any) {
        if (!stillCurrent()) return false;
        committedRef.current = previous;
        setLocalTask((current: any) => current ? { ...current, [field]: previous[field] } : previous);
        onUpdate({ ...next, [field]: previous[field] });
        toast.error(err?.message || `Failed to update ${field}`);
        return false;
      }
    };
    const run = () => {
      const queued = pendingTextSaves.current[field];
      if (queued?.run !== run) return Promise.resolve(true);
      clearTimeout(queued.timer);
      delete pendingTextSaves.current[field];
      const write = persist().finally(() => inFlightTextSaves.current.delete(write));
      inFlightTextSaves.current.add(write);
      return write;
    };
    pendingTextSaves.current[field] = { timer: setTimeout(() => void run(), DEBOUNCE_MS), run };
  };

  const closeSheet = async () => {
    if (stageBusy.current || closingSheet.current) return;
    const pending = Object.values(pendingTextSaves.current);
    if (pending.length || inFlightTextSaves.current.size) {
      closingSheet.current = true;
      setSavingBeforeClose(true);
      const writes = new Set([...inFlightTextSaves.current, ...pending.map(({ run }) => run())]);
      const saved = await Promise.all(writes);
      closingSheet.current = false;
      setSavingBeforeClose(false);
      if (saved.some((ok) => !ok) || taskIdRef.current !== task.id) return;
    }
    taskIdRef.current = null;
    onClose();
  };

  const stage = taskStage(localTask.status);
  const guide = stage ? STAGE_GUIDE[stage] : null;
  const hasDependencyBlock = backendMode === "local" && dependencyBlock?.id === task.id && dependencyBlock.blocked;
  const movesForward = (status: string) => {
    const current = taskStage(localTask.status);
    const target = taskStage(status);
    return target != null && TASK_STAGES.indexOf(target) > (current ? TASK_STAGES.indexOf(current) : -1);
  };

  const moveStage = async (next: string) => {
    if (!canEditTask) return;
    if (hasDependencyBlock && movesForward(next)) {
      toast.error("Finish open dependencies before moving this task forward.");
      return;
    }
    if (stageBusy.current || next === localTask.status) return;
    stageBusy.current = true;
    setChangingStage(true);
    try {
      if (await saveFieldNow("status", next, `Moved task to ${next}`)) toast.success(`Task moved to ${next}`);
    } finally {
      stageBusy.current = false;
      setChangingStage(false);
    }
  };

  // ── Comments ────────────────────────────────────────────────────────────
  const handleAddComment = async () => {
    if (!newComment.trim()) return;
    if (!userProfile?.id) {
      toast.error("You must be signed in to comment");
      return;
    }
    const content = newComment.trim();
    try {
      const data: any = await db.taskComments.create({
        task_id: task.id,
        workspace_id: workspaceId,
        user_id: userProfile.id,
        content,
      });
      const row = Array.isArray(data) ? data[0] : data;
      const displayRow =
        row && typeof row === "object"
          ? { ...row, profiles: row.profiles || { name: userProfile.name, avatar_url: userProfile.avatarUrl } }
          : {
              id: `local-${Date.now()}`,
              task_id: task.id,
              user_id: userProfile.id,
              content,
              created_at: new Date().toISOString(),
              profiles: { name: userProfile.name, avatar_url: userProfile.avatarUrl },
            };
      setComments((prev) => [...prev, displayRow]);
      setNewComment("");
    } catch (err: any) {
      toast.error(err?.message || "Failed to add comment");
    }
  };

  const handleDeleteComment = async (id: string) => {
    const comment = comments.find((entry) => entry.id === id);
    if (!inWorkspace || !comment || !canDeleteTaskComment(comment, userProfile.id, access.moderateComments)) return;
    const previous = comments;
    setComments((prev) => prev.filter((c) => c.id !== id));
    try {
      await db.taskComments.delete(id);
      toast.success("Comment deleted");
    } catch (err: any) {
      setComments(previous);
      toast.error(err?.message || "Failed to delete comment");
    }
  };

  // ── Attachments (B26: repo metadata + ONE storage path scheme) ─────────
  const handleUploadAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = "";
    if (!file || !task || !canEditTask) return;

    setUploadingAttachment(true);
    try {
      if (!userProfile?.id) throw new Error("Not authenticated");
      if (!workspaceId) throw new Error("No workspace selected");
      const storagePath = taskAttachmentPath(workspaceId, task.id, uniqueFileName(file.name));
      const { path, url } = await uploadFile(storagePath, file, { upsert: false, contentType: file.type || undefined });
      const created: any = await db.taskAttachments.create({
        task_id: task.id,
        workspace_id: workspaceId,
        file_name: file.name,
        file_url: url,
        storage_path: path,
        file_size: file.size,
        file_type: file.type || null,
        uploaded_by: userProfile.id,
      });
      const row = Array.isArray(created) ? created[0] : created;
      if (row) {
        setAttachments((prev) => [...prev, { storage_path: path, ...row }]);
      }
      logActivity(`Added attachment: ${file.name}`, { storage_path: path });
      refreshActivity();
      toast.success("Attachment uploaded");
    } catch (err: any) {
      toast.error(err?.message || "Failed to upload attachment");
    } finally {
      setUploadingAttachment(false);
    }
  };

  const handleDownloadAttachment = async (att: any) => {
    try {
      const path = att.storage_path || extractStoragePath(att.file_url);
      if (!path) throw new Error("Attachment storage path is missing");
      const file = await downloadFileBlob(path);
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = att.file_name || "attachment";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch {
      toast.error("Couldn't download this attachment. Please try again.");
    }
  };

  const handleDeleteAttachment = async (att: any) => {
    if (!canEditTask) return;
    const previous = attachments;
    setAttachments((prev) => prev.filter((a) => a.id !== att.id));
    try {
      // Remove the storage object at the stored path first, then the row —
      // never parse a path out of file_url (that is what orphaned objects).
      const storagePath: string | undefined = att.storage_path || undefined;
      if (storagePath) {
        await deleteFile(storagePath);
      }
      await db.taskAttachments.delete(att.id);
      logActivity(`Removed attachment: ${att.file_name}`, { storage_path: storagePath });
      refreshActivity();
      toast.success("Attachment deleted");
    } catch (err: any) {
      setAttachments(previous);
      toast.error(err?.message || "Failed to delete attachment");
    }
  };

  const selectClass =
    "w-full bg-background border border-border rounded-md h-8 px-2 text-foreground focus:outline-none focus:border-primary";

  return (
    <Sheet open={!!task} onOpenChange={(open) => { if (!open) void closeSheet(); }}>
      <SheetContent ref={setSheetHost} onEscapeKeyDown={(event) => {
        if (taskMenuOpen) {
          event.preventDefault();
          setTaskMenuOpen(false);
        }
      }} onCloseAutoFocus={restoreFocus ? (event) => {
        event.preventDefault();
        restoreFocus(task.id);
      } : undefined} className="w-full max-w-none sm:w-[95vw] sm:max-w-4xl border-l border-border bg-background p-0 h-dvh overflow-y-auto md:overflow-clip">
        <SheetTitle className="sr-only">{localTask.title || "Task details"}</SheetTitle>
        <SheetDescription className="sr-only">{canEditTask ? "Edit the task, move it through review, or view its activity." : "View task details and activity."}</SheetDescription>
        {/* On desktop, scroll each column rather than the sheet or a nested subsection.
            This keeps the composer pinned and the entire task reachable on short screens. */}
        <div className="flex min-h-full flex-col md:h-full md:min-h-0 md:flex-row">
          <section aria-label="Task details" className="min-w-0 flex-1 md:min-h-0 md:overflow-y-auto md:overscroll-contain md:border-r border-border/50">
            <div className="border-b border-border/50 p-4 sm:p-6">
              <div className="mb-3 flex items-center justify-between gap-2 pr-8">
                <Badge variant="outline" className="block min-w-0 truncate bg-background border-border text-muted-foreground">
                  {localTask.projects?.name || localTask.project_name || "No Project"}
                </Badge>
                <div className="flex shrink-0 items-center gap-2">
                  {userRole !== "Client" && userProfile?.id && workspaceId && activeWorkspace?.id === workspaceId && (
                    <Button asChild variant="outline" size="sm">
                      <Link to={`/time-tracker?${new URLSearchParams({ task: task.id })}`}>
                        <Clock className="mr-1.5 h-4 w-4" /> Track time
                      </Link>
                    </Button>
                  )}
                  {(canDuplicateTask || canArchiveTask || canDeleteTask) && <DropdownMenu modal={false} open={taskMenuOpen} onOpenChange={setTaskMenuOpen}>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Task options">
                        <MoreHorizontal className="w-4 h-4 text-muted-foreground" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" portalContainer={sheetHost}>
                      {canDuplicateTask && onDuplicate && (
                        <DropdownMenuItem onClick={() => onDuplicate(localTask)}>
                          <Copy className="w-4 h-4 mr-2" /> Duplicate
                        </DropdownMenuItem>
                      )}
                      {canArchiveTask && onArchive && (
                        <DropdownMenuItem onClick={() => onArchive(localTask)}>
                          <Archive className="w-4 h-4 mr-2" /> Archive
                        </DropdownMenuItem>
                      )}
                      {canDeleteTask && (canDuplicateTask || canArchiveTask) && <DropdownMenuSeparator />}
                      {canDeleteTask && <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => onDelete(localTask)}>
                        <Trash className="w-4 h-4 mr-2" /> Delete
                      </DropdownMenuItem>}
                    </DropdownMenuContent>
                  </DropdownMenu>}
                </div>
              </div>

              <input
                type="text"
                value={localTask.title || ""}
                onChange={(e) => saveFieldDebounced("title", e.target.value, "Updated title")}
                className="w-full bg-transparent text-2xl font-bold text-foreground border-none outline-none focus:ring-0 p-0 mb-4"
                aria-label="Task title" readOnly={!canEditTask || savingBeforeClose}
              />
              {savingBeforeClose && <p role="status" className="pb-3 text-xs text-muted-foreground">Saving task changes…</p>}

              <section className="mb-4 rounded-xl border border-border bg-muted/35 p-3" aria-label="Task workflow">
                <ol className="grid grid-cols-4 gap-1.5" aria-label="Workflow stages">
                  {TASK_STAGES.map((item) => <li key={item} aria-current={stage === item ? "step" : undefined}
                    className={`rounded-md px-1 py-2 text-center text-xs ${stage === item ? "bg-primary/15 font-semibold text-primary" : "text-muted-foreground"}`}>{item}</li>)}
                </ol>
                {canEditTask && guide && <p className="mt-2 text-xs text-muted-foreground">{guide.hint}</p>}
                {!canEditTask && <p className="mt-2 text-xs text-muted-foreground">{localTask.is_archived ? "This task is archived." : "You can view this task, but your role cannot edit it."}</p>}
                {canEditTask && <div className="mt-3 flex flex-wrap gap-2">
                  {guide && <Button size="sm" className="min-h-10 rounded-full" disabled={changingStage || (hasDependencyBlock && movesForward(guide.next))} onClick={() => void moveStage(guide.next)}>
                    {changingStage ? "Saving…" : guide.action}<ArrowRight aria-hidden className="ml-1 h-4 w-4" />
                  </Button>}
                  {stage === "In Review" && <Button variant="outline" size="sm" className="min-h-10 rounded-full" disabled={changingStage} onClick={() => void moveStage("In Progress")}>Send back</Button>}
                </div>}
              </section>

              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="space-y-1">
                  <label htmlFor="task-detail-status" className="text-muted-foreground text-xs font-medium">Status</label>
                  <select id="task-detail-status" className={selectClass} disabled={!canEditTask || changingStage}
                    value={stage || localTask.status} onChange={(e) => void moveStage(e.target.value)}>
                    {!stage && <option value={localTask.status}>{localTask.status}</option>}
                    {TASK_STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="task-detail-priority" className="text-muted-foreground text-xs font-medium">Priority</label>
                  <select id="task-detail-priority" disabled={!canEditTask}
                    className={selectClass}
                    value={localTask.priority || "Medium"}
                    onChange={(e) => saveFieldNow("priority", e.target.value, "Updated priority")}
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="task-detail-assignee" className="text-muted-foreground text-xs font-medium">Assignee</label>
                  <select id="task-detail-assignee" disabled={!canEditTask}
                    className={`${selectClass} text-xs`}
                    value={localTask.assignee_id || ""}
                    onChange={(e) => saveFieldNow("assignee_id", e.target.value || null, "Updated assignee")}
                  >
                    <option value="">Unassigned</option>
                    {localTask.assignee_id && !assigneeOptions.some(member => memberId(member) === localTask.assignee_id) &&
                      <option value={localTask.assignee_id} disabled>{task.parent_task_id ? "Former project member" : "Previous assignee"}</option>}
                    {assigneeOptions.map((m) => (
                      <option key={memberId(m)} value={memberId(m)}>{memberName(m)}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="task-detail-due" className="text-muted-foreground text-xs font-medium">Due Date</label>
                  <input id="task-detail-due"
                    type="date" readOnly={!canEditTask}
                    value={localTask.due_date ? new Date(localTask.due_date).toISOString().split("T")[0] : ""}
                    onChange={(e) => saveFieldNow("due_date", e.target.value || null, "Updated due date")}
                    className="flex h-8 w-full rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
                  />
                </div>
              </div>

              {backendMode === "local" && workspaceId && workspaceId === activeWorkspace?.id && task.project_id && (
                <TaskPlanningFields
                  key={JSON.stringify([workspaceId, task.project_id, task.id, userRole])}
                  target={{ workspaceId, projectId: task.project_id, taskId: task.id }}
                  startDate={localTask.planned_start_date}
                  estimateMinutes={localTask.estimate_minutes}
                  editable={canEditTask}
                  onSaved={(patch) => {
                    committedRef.current = { ...committedRef.current, ...patch };
                    const next = { ...localTask, ...patch };
                    setLocalTask(next);
                    onUpdate(next);
                  }}
                />
              )}

              {workspaceId && workspaceId === activeWorkspace?.id && userProfile?.id && (
                <TaskMessageSource key={localTask.id} storedSource={localTask.source_channel_message}
                  workspaceId={workspaceId} userId={userProfile.id} taskId={localTask.id} />
              )}
              {Array.isArray(localTask.tags) && localTask.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-4">
                  {localTask.tags.map((tag: string) => (
                    <Badge key={tag} variant="outline" className="text-[10px] px-1.5 py-0 text-muted-foreground border-border bg-background">
                      {tag}
                    </Badge>
                  ))}
                </div>
              )}
              <div className="mt-4 flex gap-2 md:hidden" aria-label="Task sections">
                <Button variant={mobilePane === "details" ? "secondary" : "ghost"} size="sm" aria-pressed={mobilePane === "details"} onClick={() => setMobilePane("details")}>Details</Button>
                <Button variant={mobilePane === "activity" ? "secondary" : "ghost"} size="sm" aria-pressed={mobilePane === "activity"} onClick={() => setMobilePane("activity")}>Activity & comments</Button>
              </div>
            </div>

            <div className={`${mobilePane === "activity" ? "hidden md:block" : ""} p-4 sm:p-6 space-y-6`}>
              {backendMode === "local" && workspaceId === activeWorkspace?.id && workspaceId && task.project_id && (
                <TaskDependencies key={JSON.stringify([workspaceId, task.project_id, task.id])}
                  workspaceId={workspaceId} projectId={task.project_id} taskId={task.id}
                  reportBlocked={reportBlocked} editable={canEditTask} />
              )}
              {backendMode === "local" && userRole !== "Client" && !!userProfile?.id && workspaceId === activeWorkspace?.id && workspaceId && task.project_id && (
                <TaskRelated key={JSON.stringify([workspaceId, task.project_id, task.id, userProfile.id, userRole])}
                  workspaceId={workspaceId} projectId={task.project_id} taskId={task.id} userId={userProfile.id}
                  viewAll={access.viewAll}
                  editable={canEditTask} />
              )}
              <div className="space-y-3">
                <h3 className="text-sm font-medium text-foreground flex items-center justify-between">
                  <span className="flex items-center gap-2"><AlertCircle className="w-4 h-4 text-muted-foreground" /> Description</span>
                  {canUseTaskAI && <DropdownMenu modal={false}>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="sm" className="h-6 text-xs text-primary hover:text-primary hover:bg-primary/10 px-2"><Sparkles className="w-3 h-3 mr-1" /> AI</Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" portalContainer={sheetHost}>
                      <DropdownMenuItem onClick={async () => {
                        try {
                          toast.info("Generating description...");
                          const { generateAIResponse } = await import("@/lib/ai");
                          const res = await generateAIResponse(`Generate a detailed professional task description for a task titled "${localTask.title}".`, workspaceId || "");
                          await saveFieldNow("description", res, "Updated description (AI)");
                          toast.success("Description updated by AI");
                        } catch (e: any) { toast.error(e?.message || "AI generation failed"); }
                      }}><FileText className="w-4 h-4 mr-2" /> Generate</DropdownMenuItem>
                      <DropdownMenuItem onClick={async () => {
                        try {
                          toast.info("Improving description...");
                          const { generateAIResponse } = await import("@/lib/ai");
                          const res = await generateAIResponse(`Improve and format this task description professionally:\n\n${localTask.description || localTask.title}`, workspaceId || "");
                          await saveFieldNow("description", res, "Updated description (AI)");
                          toast.success("Description improved by AI");
                        } catch (e: any) { toast.error(e?.message || "AI generation failed"); }
                      }}><Pencil className="w-4 h-4 mr-2" /> Improve</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>}
                </h3>
                <Textarea
                  aria-label="Task description" readOnly={!canEditTask || savingBeforeClose}
                  value={localTask.description || ""}
                  onChange={(e) => saveFieldDebounced("description", e.target.value, "Updated description")}
                  placeholder="Add a more detailed description..."
                  className="min-h-[100px] bg-background border-border resize-none focus:border-primary"
                />
              </div>

              <TaskSteps
                key={task.id}
                taskId={task.id}
                taskTitle={localTask.title || task.title}
                workspaceId={workspaceId}
                editable={canEditTask}
                allowAI={canUseTaskAI}
                onActivity={(action) => { logActivity(action); void refreshActivity(); }}
              />

              {backendMode === "local" && workspaceId === task.workspace_id && workspaceId === activeWorkspace?.id && workspaceId && task.project_id && (
                <TaskChildTasks key={JSON.stringify([workspaceId, task.project_id, task.id, userRole])}
                  workspaceId={workspaceId} projectId={task.project_id} taskId={task.id}
                  isChild={!!task.parent_task_id}
                  editable={inWorkspace && access.create && !localTask.is_archived} />
              )}

              {workspaceId && workspaceId === activeWorkspace?.id && task.project_id && (
                <TaskCustomFields
                  workspaceId={workspaceId} projectId={task.project_id} taskId={task.id}
                  role={userRole} canEditTask={canEditTask}
                />
              )}

              <div className="space-y-3">
                <h3 className="text-sm font-medium text-foreground flex items-center gap-2">
                  <Paperclip className="w-4 h-4 text-muted-foreground" /> Attachments
                </h3>
                {attachments.length > 0 && (
                  <div className="grid grid-cols-2 gap-3 mb-3">
                    {attachments.map((att) => (
                      <div key={att.id} className="flex items-center justify-between p-2 rounded-md border border-border bg-background group">
                        <button type="button" aria-label={`Download ${att.file_name}`} onClick={() => void handleDownloadAttachment(att)} className="text-sm text-primary hover:underline truncate mr-2">
                          {att.file_name}
                        </button>
                        {canEditTask && <Button variant="ghost" size="icon" aria-label={`Delete attachment ${att.file_name}`} className="h-6 w-6 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 text-destructive shrink-0" onClick={() => handleDeleteAttachment(att)}>
                          <Trash className="w-3 h-3" />
                        </Button>}
                      </div>
                    ))}
                  </div>
                )}
                {canEditTask && <label className="border-2 border-dashed border-border rounded-xl p-4 flex flex-col items-center justify-center text-center hover:bg-muted/50 transition-colors cursor-pointer group">
                  <input type="file" className="hidden" onChange={handleUploadAttachment} disabled={uploadingAttachment} />
                  {uploadingAttachment ? (
                    <p className="text-sm text-muted-foreground">Uploading...</p>
                  ) : (
                    <>
                      <Plus className="w-6 h-6 text-muted-foreground group-hover:text-foreground mb-2" />
                      <p className="text-sm text-muted-foreground group-hover:text-foreground">Choose a file to attach</p>
                    </>
                  )}
                </label>}
                {!canEditTask && attachments.length === 0 && <p className="text-sm text-muted-foreground">No attachments.</p>}
              </div>
            </div>
          </section>

          <section aria-label="Task activity" className={`${mobilePane === "details" ? "hidden md:flex" : "flex"} w-full md:w-80 md:min-h-0 md:shrink-0 flex-col bg-muted/30`}>
            <div className="shrink-0 p-4 border-b border-border/50">
              <h3 className="text-sm font-medium text-foreground flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-muted-foreground" /> Activity & Comments
              </h3>
            </div>
            <div className="flex-1 p-4 space-y-4 md:min-h-0 md:overflow-y-auto md:overscroll-contain">
              {[...comments, ...activities].sort((a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()).map((item) => {
                const isActivity = !!item.action;
                return (
                  <div key={`${isActivity ? "act" : "com"}-${item.id}`} className={`flex gap-3 group ${isActivity ? "items-center" : ""}`}>
                    {item.profiles?.avatar_url ? (
                      <img src={item.profiles.avatar_url} alt="Avatar" className="w-8 h-8 rounded-full object-cover shrink-0" />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center text-xs font-medium text-secondary-foreground shrink-0">
                        {item.profiles?.name?.substring(0, 2).toUpperCase() || "U"}
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline justify-between mb-1">
                        <div className="flex items-baseline gap-2">
                          <span className="text-sm font-medium text-foreground">{item.profiles?.name || "User"}</span>
                          <span className="text-xs text-muted-foreground">{item.created_at ? new Date(item.created_at).toLocaleDateString() : ""}</span>
                        </div>
                        {!isActivity && inWorkspace && canDeleteTaskComment(item, userProfile.id, access.moderateComments) && (
                          <Button variant="ghost" size="icon" aria-label="Delete comment" className="h-6 w-6 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 text-destructive" onClick={() => handleDeleteComment(item.id)}>
                            <Trash className="w-3 h-3" />
                          </Button>
                        )}
                      </div>
                      {isActivity ? (
                        <p className="text-sm text-muted-foreground italic">{item.action}</p>
                      ) : (
                        <>
                          <p className="text-sm text-muted-foreground bg-background p-3 rounded-xl border border-border whitespace-pre-wrap break-words">{item.content}</p>
                          {backendMode === "local" && userRole !== "Client" && userProfile?.id && workspaceId
                            && workspaceId === activeWorkspace?.id && task.project_id && (
                            <TaskCommentThread target={{ actorId: userProfile.id, workspaceId, projectId: task.project_id, taskId: task.id, commentId: item.id }} />
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="shrink-0 p-4 border-t border-border/50 bg-background">
              <div className="flex gap-3">
                {userProfile?.avatarUrl ? (
                  <img src={userProfile.avatarUrl} alt="Avatar" className="w-8 h-8 rounded-full object-cover shrink-0" />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center text-xs font-medium text-primary shrink-0">
                    {userProfile?.name?.substring(0, 2).toUpperCase() || "ME"}
                  </div>
                )}
                <div className="flex-1">
                  <Textarea
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    placeholder="Write a comment..."
                    className="min-h-[80px] bg-background border-border resize-none mb-2 focus:border-primary text-sm"
                  />
                  <div className="flex justify-end">
                    <Button size="sm" disabled={!newComment.trim()} onClick={handleAddComment}>Post comment</Button>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}
