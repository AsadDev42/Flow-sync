import { useState, useEffect, useRef, useCallback } from "react";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { CheckSquare, MoreHorizontal, Copy, Archive, Trash, AlertCircle, Sparkles, FileText, Pencil, Paperclip, MessageSquare, Plus } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/db";

const STATUSES = ["To Do", "In Progress", "In Review", "Done"] as const;
const PRIORITIES = ["Low", "Medium", "High", "Urgent"] as const;
const DEBOUNCE_MS = 500;

/** The ONE storage path scheme for task attachments (B26). */
function attachmentStoragePath(taskId: string, fileName: string) {
  return `task-attachments/${taskId}/${fileName}`;
}

interface TaskDetailSheetProps {
  task: any | null;
  onClose: () => void;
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
  onUpdate,
  onDelete,
  onDuplicate,
  onArchive,
  workspaceMembers,
  activeWorkspace,
  userProfile,
}: TaskDetailSheetProps) {
  const [subtasks, setSubtasks] = useState<any[]>([]);
  const [comments, setComments] = useState<any[]>([]);
  const [activities, setActivities] = useState<any[]>([]);
  const [attachments, setAttachments] = useState<any[]>([]);
  const [newSubtask, setNewSubtask] = useState("");
  const [newComment, setNewComment] = useState("");
  const [uploadingAttachment, setUploadingAttachment] = useState(false);

  // Optimistic local copy of the task being edited. Text fields update this
  // immediately and persist through a ~500ms debounce (B25); picker fields
  // persist immediately. On failure the local + parent state reverts to the
  // last committed value and the real error is toasted.
  const [localTask, setLocalTask] = useState<any>(null);
  const committedRef = useRef<any>(null);
  const debounceTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const taskIdRef = useRef<string | null>(null);

  const workspaceId: string | undefined =
    task?.workspace_id || localTask?.workspace_id || activeWorkspace?.id;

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
      Object.values(debounceTimers.current).forEach(clearTimeout);
      debounceTimers.current = {};
    };
  }, []);

  const loadDetails = useCallback(async (taskId: string) => {
    const results = await Promise.allSettled([
      db.subtasks.list(taskId),
      db.taskComments.list(taskId),
      db.taskAttachments.list(taskId),
      db.activity.listForEntity(taskId),
    ]);
    const [sub, com, att, act] = results;
    if (sub.status === "fulfilled") setSubtasks(sub.value || []);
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
      setSubtasks([]);
      setComments([]);
      setAttachments([]);
      setActivities([]);
      loadDetails(task.id);
    }
  }, [task?.id, loadDetails]);

  if (!task || !localTask) return null;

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
    const previous = committedRef.current ? { ...committedRef.current } : { ...localTask };
    const next = { ...localTask, [field]: value };
    setLocalTask(next);
    onUpdate(next);
    try {
      const saved: any = await db.tasks.update(task.id.toString(), { [field]: value });
      const committed = { ...next, ...(saved && typeof saved === "object" ? saved : {}), [field]: value };
      committedRef.current = committed;
      setLocalTask(committed);
      onUpdate(committed);
      if (activityAction) {
        logActivity(activityAction, { [field]: value });
        refreshActivity();
      }
    } catch (err: any) {
      committedRef.current = previous;
      setLocalTask(previous);
      onUpdate(previous);
      toast.error(err?.message || `Failed to update ${field}`);
    }
  };

  /** Debounced (~500ms) save for text fields, with revert + real error toast. */
  const saveFieldDebounced = (field: string, value: any, activityAction?: string) => {
    const next = { ...localTask, [field]: value };
    setLocalTask(next);
    onUpdate(next);
    if (debounceTimers.current[field]) clearTimeout(debounceTimers.current[field]);
    debounceTimers.current[field] = setTimeout(async () => {
      const previous = committedRef.current ? { ...committedRef.current } : { ...task };
      try {
        const saved: any = await db.tasks.update(task.id.toString(), { [field]: value });
        const committed = {
          ...(committedRef.current || {}),
          ...(saved && typeof saved === "object" ? saved : {}),
          [field]: value,
        };
        committedRef.current = committed;
        if (activityAction) {
          logActivity(activityAction, { [field]: value });
          refreshActivity();
        }
      } catch (err: any) {
        committedRef.current = previous;
        setLocalTask((prev: any) => (prev ? { ...prev, [field]: previous[field] } : previous));
        onUpdate({ ...next, [field]: previous[field] });
        toast.error(err?.message || `Failed to update ${field}`);
      }
    }, DEBOUNCE_MS);
  };

  const handleMarkComplete = async () => {
    await saveFieldNow("status", localTask.status === "Done" ? "To Do" : "Done", "Updated status");
  };

  // ── Subtasks ────────────────────────────────────────────────────────────
  const handleAddSubtask = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" || !newSubtask.trim()) return;
    const title = newSubtask.trim();
    try {
      const data: any = await db.subtasks.create({
        task_id: task.id,
        workspace_id: workspaceId,
        title,
      });
      const row = Array.isArray(data) ? data[0] : data;
      if (row) setSubtasks((prev) => [...prev, row]);
      setNewSubtask("");
      logActivity(`Added subtask: ${title}`, {});
      refreshActivity();
    } catch (err: any) {
      toast.error(err?.message || "Failed to add subtask");
    }
  };

  const addSubtaskByTitle = async (title: string) => {
    const data: any = await db.subtasks.create({
      task_id: task.id,
      workspace_id: workspaceId,
      title,
    });
    const row = Array.isArray(data) ? data[0] : data;
    if (row) setSubtasks((prev) => [...prev, row]);
    return row;
  };

  const handleToggleSubtask = async (id: string, completed: boolean) => {
    const previous = subtasks;
    setSubtasks((prev) => prev.map((s) => (s.id === id ? { ...s, completed } : s)));
    try {
      await db.subtasks.update(id, { completed });
      const st = subtasks.find((s) => s.id === id);
      if (st) {
        logActivity(`Marked subtask "${st.title}" as ${completed ? "completed" : "incomplete"}`, {});
        refreshActivity();
      }
    } catch (err: any) {
      setSubtasks(previous);
      toast.error(err?.message || "Failed to update subtask");
    }
  };

  const handleDeleteSubtask = async (id: string) => {
    const previous = subtasks;
    setSubtasks((prev) => prev.filter((s) => s.id !== id));
    try {
      await db.subtasks.delete(id);
      toast.success("Subtask deleted");
    } catch (err: any) {
      setSubtasks(previous);
      toast.error(err?.message || "Failed to delete subtask");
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
    if (!file || !task) return;

    setUploadingAttachment(true);
    try {
      if (!userProfile?.id) throw new Error("Not authenticated");
      const storagePath = attachmentStoragePath(task.id, file.name);
      const { error: uploadError } = await db.client.storage
        .from("files")
        .upload(storagePath, file, { upsert: true, contentType: file.type || undefined });
      if (uploadError) throw uploadError;

      const { data: urlData } = db.client.storage.from("files").getPublicUrl(storagePath);
      const created: any = await db.taskAttachments.create({
        task_id: task.id,
        workspace_id: workspaceId,
        file_name: file.name,
        file_url: urlData?.publicUrl || storagePath,
        storage_path: storagePath,
        file_size: file.size,
        file_type: file.type || null,
        uploaded_by: userProfile.id,
      });
      const row = Array.isArray(created) ? created[0] : created;
      if (row) {
        setAttachments((prev) => [...prev, { storage_path: storagePath, ...row }]);
      }
      logActivity(`Added attachment: ${file.name}`, { storage_path: storagePath });
      refreshActivity();
      toast.success("Attachment uploaded");
    } catch (err: any) {
      toast.error(err?.message || "Failed to upload attachment");
    } finally {
      setUploadingAttachment(false);
    }
  };

  const handleDeleteAttachment = async (att: any) => {
    const previous = attachments;
    setAttachments((prev) => prev.filter((a) => a.id !== att.id));
    try {
      // Remove the storage object at the stored path first, then the row —
      // never parse a path out of file_url (that is what orphaned objects).
      const storagePath: string | undefined = att.storage_path || undefined;
      if (storagePath) {
        const { error: removeError } = await db.client.storage.from("files").remove([storagePath]);
        if (removeError) throw removeError;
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
    <Sheet open={!!task} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full sm:max-w-4xl border-l border-border bg-background p-0 overflow-y-auto">
        <div className="flex flex-col h-full md:flex-row">
          <div className="flex-1 flex flex-col border-r border-border/50">
            <div className="p-6 border-b border-border/50">
              <div className="flex items-center justify-between mb-4">
                <Badge variant="outline" className="bg-background border-border text-muted-foreground">
                  {localTask.projects?.name || localTask.project_name || "No Project"}
                </Badge>
                <div className="flex items-center gap-2">
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={handleMarkComplete}>
                    <CheckSquare className={`w-4 h-4 ${localTask.status === "Done" ? "text-accent" : "text-muted-foreground"}`} />
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-8 w-8">
                        <MoreHorizontal className="w-4 h-4 text-muted-foreground" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {onDuplicate && (
                        <DropdownMenuItem onClick={() => onDuplicate(localTask)}>
                          <Copy className="w-4 h-4 mr-2" /> Duplicate
                        </DropdownMenuItem>
                      )}
                      {onArchive && (
                        <DropdownMenuItem onClick={() => onArchive(localTask)}>
                          <Archive className="w-4 h-4 mr-2" /> Archive
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => onDelete(localTask)}>
                        <Trash className="w-4 h-4 mr-2" /> Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>

              <input
                type="text"
                value={localTask.title || ""}
                onChange={(e) => saveFieldDebounced("title", e.target.value, "Updated title")}
                className="w-full bg-transparent text-2xl font-bold text-foreground border-none outline-none focus:ring-0 p-0 mb-4"
                aria-label="Task title"
              />

              <div className="grid grid-cols-2 gap-4 text-sm">
                <div className="space-y-1">
                  <span className="text-muted-foreground text-xs font-medium">Status</span>
                  <select
                    className={selectClass}
                    value={localTask.status || "To Do"}
                    onChange={(e) => saveFieldNow("status", e.target.value, "Updated status")}
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <span className="text-muted-foreground text-xs font-medium">Priority</span>
                  <select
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
                  <span className="text-muted-foreground text-xs font-medium">Assignee</span>
                  <select
                    className={`${selectClass} text-xs`}
                    value={localTask.assignee_id || ""}
                    onChange={(e) => saveFieldNow("assignee_id", e.target.value || null, "Updated assignee")}
                  >
                    <option value="">Unassigned</option>
                    {workspaceMembers.map((m) => (
                      <option key={memberId(m)} value={memberId(m)}>{memberName(m)}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <span className="text-muted-foreground text-xs font-medium">Due Date</span>
                  <input
                    type="date"
                    value={localTask.due_date ? new Date(localTask.due_date).toISOString().split("T")[0] : ""}
                    onChange={(e) => saveFieldNow("due_date", e.target.value || null, "Updated due date")}
                    className="flex h-8 w-full rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
                  />
                </div>
              </div>

              {Array.isArray(localTask.tags) && localTask.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-4">
                  {localTask.tags.map((tag: string) => (
                    <Badge key={tag} variant="outline" className="text-[10px] px-1.5 py-0 text-muted-foreground border-border bg-background">
                      {tag}
                    </Badge>
                  ))}
                </div>
              )}
            </div>

            <div className="p-6 space-y-8 flex-1 overflow-y-auto">
              <div className="space-y-3">
                <h3 className="text-sm font-medium text-foreground flex items-center justify-between">
                  <span className="flex items-center gap-2"><AlertCircle className="w-4 h-4 text-muted-foreground" /> Description</span>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="sm" className="h-6 text-xs text-primary hover:text-primary hover:bg-primary/10 px-2"><Sparkles className="w-3 h-3 mr-1" /> AI</Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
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
                  </DropdownMenu>
                </h3>
                <Textarea
                  value={localTask.description || ""}
                  onChange={(e) => saveFieldDebounced("description", e.target.value, "Updated description")}
                  placeholder="Add a more detailed description..."
                  className="min-h-[100px] bg-background border-border resize-none focus:border-primary"
                />
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-medium text-foreground flex items-center justify-between">
                  <span className="flex items-center gap-2"><CheckSquare className="w-4 h-4 text-muted-foreground" /> Subtasks</span>
                  <Button variant="ghost" size="sm" className="h-6 text-xs text-primary hover:text-primary hover:bg-primary/10 px-2" onClick={async () => {
                    try {
                      toast.info("Generating subtasks...");
                      const { generateAIResponse } = await import("@/lib/ai");
                      const res = await generateAIResponse(`Generate 3-5 subtask titles for the task "${localTask.title}". Return ONLY a JSON array of strings, no markdown formatting, no backticks.`, workspaceId || "");
                      const subtaskTitles = JSON.parse(res.replace(/```json/g, "").replace(/```/g, ""));
                      for (const st of subtaskTitles) {
                        await addSubtaskByTitle(st);
                      }
                      toast.success("Subtasks added by AI");
                    } catch (e: any) { toast.error(e?.message || "AI generation failed"); }
                  }}><Sparkles className="w-3 h-3 mr-1" /> Auto-Generate</Button>
                </h3>
                <div className="space-y-2">
                  {subtasks.map((st) => (
                    <div key={st.id} className="flex items-center gap-2 group">
                      <input
                        type="checkbox"
                        checked={!!st.completed}
                        onChange={(e) => handleToggleSubtask(st.id, e.target.checked)}
                        className="rounded border-border text-primary focus:ring-primary bg-background"
                      />
                      <span className={`flex-1 text-sm ${st.completed ? "line-through text-muted-foreground" : "text-foreground"}`}>
                        {st.title}
                      </span>
                      <Button variant="ghost" size="icon" className="h-6 w-6 opacity-0 group-hover:opacity-100 text-destructive" onClick={() => handleDeleteSubtask(st.id)}>
                        <Trash className="w-3 h-3" />
                      </Button>
                    </div>
                  ))}
                  <div className="flex items-center gap-2">
                    <input type="checkbox" disabled className="rounded border-border text-primary focus:ring-primary bg-background opacity-50" />
                    <input
                      type="text"
                      value={newSubtask}
                      onChange={(e) => setNewSubtask(e.target.value)}
                      onKeyDown={handleAddSubtask}
                      placeholder="Add a subtask and press Enter..."
                      className="flex-1 bg-transparent border-none text-sm focus:outline-none text-foreground"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-medium text-foreground flex items-center gap-2">
                  <Paperclip className="w-4 h-4 text-muted-foreground" /> Attachments
                </h3>
                {attachments.length > 0 && (
                  <div className="grid grid-cols-2 gap-3 mb-3">
                    {attachments.map((att) => (
                      <div key={att.id} className="flex items-center justify-between p-2 rounded-md border border-border bg-background group">
                        <a href={att.file_url} target="_blank" rel="noreferrer" className="text-sm text-primary hover:underline truncate mr-2">
                          {att.file_name}
                        </a>
                        <Button variant="ghost" size="icon" className="h-6 w-6 opacity-0 group-hover:opacity-100 text-destructive shrink-0" onClick={() => handleDeleteAttachment(att)}>
                          <Trash className="w-3 h-3" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
                <label className="border-2 border-dashed border-border rounded-xl p-4 flex flex-col items-center justify-center text-center hover:bg-muted/50 transition-colors cursor-pointer group">
                  <input type="file" className="hidden" onChange={handleUploadAttachment} disabled={uploadingAttachment} />
                  {uploadingAttachment ? (
                    <p className="text-sm text-muted-foreground">Uploading...</p>
                  ) : (
                    <>
                      <Plus className="w-6 h-6 text-muted-foreground group-hover:text-foreground mb-2" />
                      <p className="text-sm text-muted-foreground group-hover:text-foreground">Click to upload or drag and drop</p>
                    </>
                  )}
                </label>
              </div>
            </div>
          </div>

          <div className="w-full md:w-80 flex flex-col bg-muted/30">
            <div className="p-4 border-b border-border/50">
              <h3 className="text-sm font-medium text-foreground flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-muted-foreground" /> Activity & Comments
              </h3>
            </div>
            <div className="flex-1 p-4 overflow-y-auto space-y-4">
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
                    <div className="flex-1">
                      <div className="flex items-baseline justify-between mb-1">
                        <div className="flex items-baseline gap-2">
                          <span className="text-sm font-medium text-foreground">{item.profiles?.name || "User"}</span>
                          <span className="text-xs text-muted-foreground">{item.created_at ? new Date(item.created_at).toLocaleDateString() : ""}</span>
                        </div>
                        {!isActivity && (
                          <Button variant="ghost" size="icon" className="h-6 w-6 opacity-0 group-hover:opacity-100 text-destructive" onClick={() => handleDeleteComment(item.id)}>
                            <Trash className="w-3 h-3" />
                          </Button>
                        )}
                      </div>
                      {isActivity ? (
                        <p className="text-sm text-muted-foreground italic">{item.action}</p>
                      ) : (
                        <p className="text-sm text-muted-foreground bg-background p-3 rounded-xl border border-border whitespace-pre-wrap">{item.content}</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="p-4 border-t border-border/50 bg-background">
              <div className="flex gap-3">
                {userProfile?.avatarUrl ? (
                  <img src={userProfile.avatarUrl} alt="Avatar" className="w-8 h-8 rounded-full object-cover shrink-0" />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center text-xs font-medium text-accent shrink-0">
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
                    <Button size="sm" onClick={handleAddComment}>Comment</Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
