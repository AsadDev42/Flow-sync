import { Link, useSearchParams } from "react-router-dom";
import { isOverdueTask as isOverdue } from "@/lib/taskStatus";
import { useState, useEffect, useMemo, useCallback } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, Search, MoreHorizontal, CheckSquare, Clock, ArrowRight, Pencil, Trash, RotateCcw } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { db } from "@/lib/db";
import { TaskDetailSheet } from "@/components/TaskDetailSheet";

const STATUSES = ["To Do", "In Progress", "In Review", "Done"] as const;
const PRIORITIES = ["Low", "Medium", "High", "Urgent"] as const;
const PRIORITY_ORDER: Record<string, number> = { Urgent: 0, High: 1, Medium: 2, Low: 3 };

const selectClass =
  "flex h-10 rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

function priorityChipClass(priority: string) {
  switch (priority) {
    case "Urgent":
      return "text-destructive border-destructive/30 bg-destructive/10";
    case "High":
      return "text-destructive border-destructive/20 bg-destructive/5";
    case "Medium":
      return "text-secondary-foreground border-border bg-secondary";
    default:
      return "text-muted-foreground border-border bg-muted";
  }
}

function statusChipClass(status: string) {
  switch (status) {
    case "Done":
      return "bg-accent/15 text-accent-foreground border-accent/30";
    case "In Progress":
      return "bg-primary/10 text-primary border-primary/20";
    case "In Review":
      return "bg-secondary text-secondary-foreground border-border";
    default:
      return "bg-muted text-muted-foreground border-border";
  }
}

function formatDueDate(dueDate: any): string {
  if (!dueDate) return "—";
  const d = new Date(dueDate);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export default function Tasks() {
  const { activeWorkspace, userProfile, teamMembers } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const scope = params.get("scope") || "all";
  const projectFilter = params.get("project") || "All";
  const setFilter = (key: "scope" | "project", value: string) => {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      if (value.toLowerCase() === "all") next.delete(key);
      else next.set(key, value);
      return next;
    });
  };
  const [tasks, setTasks] = useState<any[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [taskToDelete, setTaskToDelete] = useState<any>(null);
  const [selectedTask, setSelectedTask] = useState<any>(null);

  // Filtering and sorting
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [priorityFilter, setPriorityFilter] = useState("All");
  const [assigneeFilter, setAssigneeFilter] = useState("All");
  const [sortBy, setSortBy] = useState("due-date");

  const loadTasks = useCallback(async () => {
    if (!activeWorkspace?.id) {
      setTasks([]);
      setProjects([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const [taskData, projectData] = await Promise.all([
        db.tasks.listWorkspaceTasks(activeWorkspace.id),
        db.projects.list(activeWorkspace.id),
      ]);
      setTasks(taskData || []);
      setProjects(projectData || []);
    } catch (err: any) {
      const message = err?.message || "Failed to load tasks";
      setLoadError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace?.id]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  // ── Create ──────────────────────────────────────────────────────────────
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newTask, setNewTask] = useState({
    title: "",
    project: "",
    status: "To Do",
    priority: "Medium",
    due: "",
    description: "",
    assignee: "",
    tags: "",
  });

  const openTaskForm = (open: boolean) => {
    if (open && projectFilter !== "All" && projects.some((project) => project.id === projectFilter)) {
      setNewTask((draft) => ({ ...draft, project: projectFilter }));
    }
    setIsAddOpen(open);
  };

  const handleAddTask = async () => {
    if (!newTask.title.trim()) {
      toast.error("Please enter a task title");
      return;
    }
    if (!newTask.project) {
      toast.error("Please select a project. If you don't have any projects, create one first.");
      return;
    }
    if (!activeWorkspace?.id) {
      toast.error("No active workspace");
      return;
    }
    setCreating(true);
    try {
      const tags = newTask.tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      const created: any = await db.tasks.create({
        workspace_id: activeWorkspace.id,
        project_id: newTask.project,
        title: newTask.title.trim(),
        description: newTask.description || null,
        status: newTask.status,
        priority: newTask.priority,
        assignee_id: newTask.assignee || null,
        due_date: newTask.due || null,
        tags,
      });
      const project = projects.find((p) => p.id === newTask.project);
      const assignee = teamMembers.find((m) => m.id === newTask.assignee);
      setTasks((prev) => [
        {
          ...created,
          projects: created?.projects || (project ? { name: project.name } : null),
          profiles: created?.profiles || (assignee ? { name: assignee.name } : null),
        },
        ...prev,
      ]);
      setIsAddOpen(false);
      setNewTask({ title: "", project: "", status: "To Do", priority: "Medium", due: "", description: "", assignee: "", tags: "" });
      toast.success("Task created successfully");
    } catch (e: any) {
      toast.error(e?.message || "Failed to create task");
    } finally {
      setCreating(false);
    }
  };

  // ── Update helpers ──────────────────────────────────────────────────────
  const handleToggleDone = async (task: any, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const newStatus = task.status === "Done" ? "To Do" : "Done";
    const previous = tasks;
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, status: newStatus } : t)));
    try {
      await db.tasks.update(task.id.toString(), { status: newStatus });
      toast.success(`Task marked as ${newStatus}`);
    } catch (err: any) {
      setTasks(previous);
      toast.error(err?.message || "Failed to update task status");
    }
  };

  const handleDuplicate = async (task: any) => {
    if (!activeWorkspace?.id) return;
    try {
      const created: any = await db.tasks.create({
        workspace_id: task.workspace_id || activeWorkspace.id,
        project_id: task.project_id,
        title: `${task.title} (Copy)`,
        description: task.description || null,
        status: task.status,
        priority: task.priority,
        assignee_id: task.assignee_id || null,
        due_date: task.due_date || null,
        tags: Array.isArray(task.tags) ? task.tags : [],
      });
      setTasks((prev) => [{ ...created, projects: created?.projects || task.projects || null, profiles: created?.profiles || task.profiles || null }, ...prev]);
      toast.success("Task duplicated");
    } catch (e: any) {
      toast.error(e?.message || "Failed to duplicate task");
    }
  };

  // ── Delete (optimistic, with rollback) ──────────────────────────────────
  const handleDelete = async () => {
    if (!taskToDelete) return;
    const target = taskToDelete;
    const previous = tasks;
    setTasks((prev) => prev.filter((t) => t.id !== target.id));
    if (selectedTask?.id === target.id) setSelectedTask(null);
    setTaskToDelete(null);
    try {
      await db.tasks.delete(target.id.toString());
      toast.success("Task deleted");
    } catch (e: any) {
      setTasks(previous);
      toast.error(e?.message || "Failed to delete task");
    }
  };

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks
      .filter((t) => {
        const matchesSearch =
          !q ||
          (t.title || "").toLowerCase().includes(q) ||
          (t.description && t.description.toLowerCase().includes(q));
        const matchesStatus = statusFilter === "All" || t.status === statusFilter;
        const matchesPriority = priorityFilter === "All" || t.priority === priorityFilter;
        const matchesProject = projectFilter === "All" || t.project_id === projectFilter;
        const matchesAssignee =
          assigneeFilter === "All" ||
          (assigneeFilter === "unassigned" ? !t.assignee_id : t.assignee_id === assigneeFilter);
        const assignedToMe = !!userProfile?.id && t.assignee_id === userProfile.id;
        const matchesScope = scope === "mine" ? assignedToMe
          : scope === "overdue" ? assignedToMe && isOverdue(t) : true;
        return matchesSearch && matchesStatus && matchesPriority && matchesProject && matchesAssignee && matchesScope;
      })
      .sort((a, b) => {
        if (sortBy === "newest") return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
        if (sortBy === "oldest") return new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
        if (sortBy === "priority") return (PRIORITY_ORDER[a.priority] ?? 99) - (PRIORITY_ORDER[b.priority] ?? 99);
        // due-date: tasks without a due date sort last
        const aDue = a.due_date ? new Date(a.due_date).getTime() : Number.POSITIVE_INFINITY;
        const bDue = b.due_date ? new Date(b.due_date).getTime() : Number.POSITIVE_INFINITY;
        return aDue - bDue;
      });
  }, [tasks, searchQuery, statusFilter, priorityFilter, projectFilter, assigneeFilter, sortBy, scope, userProfile?.id]);

  // Sheet members in the shape TaskDetailSheet has always consumed.
  const sheetMembers = teamMembers.map((m) => ({
    profile_id: m.id,
    profiles: { name: m.name, email: m.email },
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-foreground mb-2">Tasks</h1>
          <p className="text-muted-foreground">Find work assigned to you or see what the whole workspace is doing.</p>
          <div className="mt-4 flex flex-wrap items-center gap-2" aria-label="Task views">
            {[["all", "All tasks"], ["mine", "Assigned to me"], ["overdue", "My overdue"]].map(([value, label]) => (
              <Button key={value} size="sm" variant={scope === value ? "default" : "outline"} aria-pressed={scope === value} className="rounded-full" onClick={() => setFilter("scope", value)}>{label}</Button>
            ))}
            <Button variant="ghost" size="sm" className="rounded-full" asChild><Link to="/kanban">Task board <ArrowRight className="ml-1 h-4 w-4" /></Link></Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="Search tasks..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="pl-9" />
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={selectClass} aria-label="Filter by status">
            <option value="All">All Statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className={selectClass} aria-label="Filter by priority">
            <option value="All">All Priorities</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          <select value={projectFilter} onChange={(e) => setFilter("project", e.target.value)} className={selectClass} aria-label="Filter by project">
            <option value="All">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <select value={assigneeFilter} onChange={(e) => setAssigneeFilter(e.target.value)} className={selectClass} aria-label="Filter by assignee">
            <option value="All">All Assignees</option>
            <option value="unassigned">Unassigned</option>
            {teamMembers.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className={selectClass} aria-label="Sort tasks">
            <option value="due-date">Due Date</option>
            <option value="priority">Priority</option>
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
          </select>
          <Dialog open={isAddOpen} onOpenChange={openTaskForm}>
            <DialogTrigger asChild>
              <Button className="bg-primary hover:bg-primary/90 text-primary-foreground">
                <Plus className="w-4 h-4 mr-2" /> New Task
              </Button>
            </DialogTrigger>
            <DialogContent className="text-foreground max-w-2xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle className="text-xl font-semibold text-foreground">Create New Task</DialogTitle>
                <p className="text-sm text-muted-foreground">Add a new task, assign it to a project, and set priorities.</p>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-6 pt-4">
                <div className="col-span-2 space-y-2">
                  <Label htmlFor="task-title">Task Title <span className="text-destructive">*</span></Label>
                  <Input id="task-title" value={newTask.title} onChange={(e) => setNewTask({ ...newTask, title: e.target.value })} placeholder="e.g. Update Homepage Hero Section" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="task-project">Project <span className="text-destructive">*</span></Label>
                  <select id="task-project" value={newTask.project} onChange={(e) => setNewTask({ ...newTask, project: e.target.value })} className={`${selectClass} w-full`}>
                    <option value="">Select a project...</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <Label>Status</Label>
                  <select value={newTask.status} onChange={(e) => setNewTask({ ...newTask, status: e.target.value })} className={`${selectClass} w-full`}>
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <Label>Priority</Label>
                  <select value={newTask.priority} onChange={(e) => setNewTask({ ...newTask, priority: e.target.value })} className={`${selectClass} w-full`}>
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <Label>Due Date</Label>
                  <Input type="date" value={newTask.due} onChange={(e) => setNewTask({ ...newTask, due: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label>Assignee</Label>
                  <select value={newTask.assignee} onChange={(e) => setNewTask({ ...newTask, assignee: e.target.value })} className={`${selectClass} w-full`}>
                    <option value="">Unassigned</option>
                    {teamMembers.map((m) => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2 space-y-2">
                  <Label>Tags <span className="text-muted-foreground text-xs">(comma separated)</span></Label>
                  <Input value={newTask.tags} onChange={(e) => setNewTask({ ...newTask, tags: e.target.value })} placeholder="e.g. design, urgent, frontend" />
                </div>
                <div className="col-span-2 space-y-2">
                  <Label>Task Description</Label>
                  <Textarea value={newTask.description} onChange={(e) => setNewTask({ ...newTask, description: e.target.value })} className="min-h-[100px]" placeholder="Add detailed instructions, links, or notes here..." />
                </div>
              </div>
              <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-border">
                <Button variant="outline" onClick={() => setIsAddOpen(false)}>Cancel</Button>
                <Button onClick={handleAddTask} disabled={creating} className="bg-primary hover:bg-primary/90 text-primary-foreground px-8">
                  {creating ? "Creating..." : "Create Task"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="grid grid-cols-12 gap-4 p-4 text-sm font-medium text-muted-foreground border-b border-border bg-muted/40">
          <div className="col-span-4">Task Name</div>
          <div className="col-span-2">Project</div>
          <div className="col-span-2">Status</div>
          <div className="col-span-1">Assignee</div>
          <div className="col-span-2">Due Date</div>
          <div className="col-span-1 text-right">Actions</div>
        </div>

        <div className="divide-y divide-border">
          {loading ? (
            <div className="p-4 space-y-4" aria-label="Loading tasks">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex items-center gap-4">
                  <Skeleton className="h-5 w-5 rounded" />
                  <Skeleton className="h-4 flex-1" />
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-6 w-20 rounded-full" />
                  <Skeleton className="h-4 w-20" />
                </div>
              ))}
            </div>
          ) : loadError ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-destructive">{loadError}</p>
              <Button variant="outline" size="sm" onClick={loadTasks}>
                <RotateCcw className="w-4 h-4 mr-2" /> Retry
              </Button>
            </div>
          ) : filteredTasks.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground">No tasks found.</div>
          ) : (
            <AnimatePresence>
              {filteredTasks.map((task, i) => (
                <motion.div
                  key={task.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  transition={{ type: "spring", stiffness: 400, damping: 32, delay: Math.min(i * 0.03, 0.15) }}
                  onClick={() => setSelectedTask(task)}
                  className="grid grid-cols-12 gap-4 p-4 items-center hover:bg-muted/50 transition-colors group cursor-pointer"
                >
                  <div className="col-span-4 flex items-center gap-3 min-w-0">
                    <Button
                      variant="ghost"
                      size="icon"
                      className={`w-5 h-5 rounded border shrink-0 ${task.status === "Done" ? "bg-accent border-accent text-accent-foreground" : "border-border hover:border-accent text-transparent hover:text-accent/50"}`}
                      onClick={(e) => handleToggleDone(task, e)}
                      aria-label={task.status === "Done" ? "Mark task as To Do" : "Mark task as Done"}
                    >
                      <CheckSquare className="w-3 h-3" />
                    </Button>
                    <div className="min-w-0">
                      <p className={`font-medium truncate ${task.status === "Done" ? "text-muted-foreground line-through" : "text-foreground"}`}>
                        {task.title}
                      </p>
                      <div className="flex items-center gap-2 mt-1 flex-wrap">
                        <Badge variant="outline" className={`text-[10px] px-1.5 py-0 ${priorityChipClass(task.priority)}`}>
                          {task.priority}
                        </Badge>
                        {Array.isArray(task.tags) &&
                          task.tags.map((tag: string) => (
                            <Badge key={tag} variant="outline" className="text-[10px] px-1.5 py-0 text-muted-foreground border-border bg-background">
                              {tag}
                            </Badge>
                          ))}
                      </div>
                    </div>
                  </div>

                  <div className="col-span-2 text-sm text-muted-foreground truncate">
                    {task.projects?.name || "No Project"}
                  </div>

                  <div className="col-span-2">
                    <Badge variant="outline" className={`font-normal ${statusChipClass(task.status)}`}>
                      {task.status}
                    </Badge>
                  </div>

                  <div className="col-span-1 text-sm text-muted-foreground truncate">
                    {task.profiles?.name || "—"}
                  </div>

                  <div className="col-span-2 flex items-center gap-1 text-sm text-muted-foreground">
                    <Clock className="w-3 h-3 shrink-0" />
                    <span className={isOverdue(task) ? "text-destructive" : ""}>{formatDueDate(task.due_date)}</span>
                  </div>

                  <div className="col-span-1 flex justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground" onClick={(e) => e.stopPropagation()}>
                          <MoreHorizontal className="w-4 h-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-48">
                        <DropdownMenuItem onClick={(e) => { e.stopPropagation(); setSelectedTask(task); }}>
                          <ArrowRight className="w-4 h-4 mr-2" /> Open Task
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={(e) => { e.stopPropagation(); setSelectedTask(task); }}>
                          <Pencil className="w-4 h-4 mr-2" /> Edit Task
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={(e) => { e.stopPropagation(); handleToggleDone(task); }}>
                          <CheckSquare className="w-4 h-4 mr-2" /> Mark {task.status === "Done" ? "To Do" : "Done"}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={(e) => { e.stopPropagation(); setTaskToDelete(task); }}>
                          <Trash className="w-4 h-4 mr-2" /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          )}
        </div>
      </Card>

      <TaskDetailSheet
        task={selectedTask}
        onClose={() => setSelectedTask(null)}
        onUpdate={(updatedTask: any) => {
          setSelectedTask(updatedTask);
          setTasks((prev) => prev.map((t) => (t.id === updatedTask.id ? { ...t, ...updatedTask } : t)));
        }}
        onDelete={(task: any) => {
          setSelectedTask(null);
          setTaskToDelete(task);
        }}
        onDuplicate={handleDuplicate}
        workspaceMembers={sheetMembers}
        activeWorkspace={activeWorkspace}
        userProfile={userProfile}
      />

      <AlertDialog open={!!taskToDelete} onOpenChange={(open) => !open && setTaskToDelete(null)}>
        <AlertDialogContent className="text-foreground">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Task</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete "{taskToDelete?.title}"? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive hover:bg-destructive/90 text-destructive-foreground">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
