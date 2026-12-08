import { subscribeLocalBus } from "@/lib/backend/local";
import { SavedTaskViews } from "@/components/tasks/SavedTaskViews";
import { taskViewAvailability, taskViewFilters, taskViewKey, taskViewParams, type TaskViewFilters } from "@/lib/savedTaskViews";
import { WorkRequestForm } from "@/components/tasks/WorkRequestForm";
import { taskAccess } from "@/lib/taskAccess";
import { isProjectVisible as canOpenProject } from "@/lib/projectAccess";
import { backendMode } from "@/lib/backend";
import { isProjectVisible } from "@/lib/projectVisibility";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { addTaskTemplateNotes, taskTemplates } from "@/lib/taskTemplates";
import { taskStage } from "@/lib/taskWorkflow";
import { isOverdueTask as isOverdue, localDateKey, matchesTaskDueFilter, taskDateLocal, taskDueFilters, type TaskDueFilter } from "@/lib/taskStatus";
import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, Search, SlidersHorizontal, MoreHorizontal, LayoutGrid, List, CheckSquare, Clock, ArrowRight, Pencil, Trash, RotateCcw } from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { db } from "@/lib/db";
import { TaskDetailSheet } from "@/components/TaskDetailSheet";

const STATUSES = ["To Do", "In Progress", "In Review", "Done"] as const;
type TaskLayout = "list" | "grid";
const TASK_LAYOUT_KEY = "flowsync:tasks-layout";

function readTaskLayout(): TaskLayout {
  try { return localStorage.getItem(TASK_LAYOUT_KEY) === "grid" ? "grid" : "list"; }
  catch { return "list"; }
}

const PRIORITIES = ["Low", "Medium", "High", "Urgent"] as const;
const PRIORITY_ORDER: Record<string, number> = { Urgent: 0, High: 1, Medium: 2, Low: 3 };

const selectClass =
  "flex h-10 rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

function priorityChipClass(priority: string) {
  switch (priority) {
    case "Urgent":
      return "text-destructive dark:text-red-300 border-destructive/30 bg-destructive/10";
    case "High":
      return "text-destructive dark:text-red-300 border-destructive/20 bg-destructive/5";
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
  const d = taskDateLocal(dueDate);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export default function Tasks() {
  const reduceMotion = useReducedMotion();
  const { activeWorkspace, userProfile, userRole, rolePermissions, teamMembers } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const scope = params.get("scope") || "all";
  const [preferredLayout, setPreferredLayout] = useState(readTaskLayout);
  const linkedLayout = params.get("view");
  const layout = linkedLayout === "grid" || linkedLayout === "list" ? linkedLayout : preferredLayout;
  const gridView = layout === "grid";
  const chooseLayout = (next: TaskLayout) => {
    setPreferredLayout(next);
    try { localStorage.setItem(TASK_LAYOUT_KEY, next); } catch { /* URL still preserves the choice. */ }
    setParams((previous) => {
      const updated = new URLSearchParams(previous);
      updated.set("view", next);
      return updated;
    }, { replace: true });
  };
  const projectFilter = params.get("project") || "All";
  const dateParam = params.get("due");
  const dueFilter = taskDueFilters.find(([id]) => id === dateParam)?.[0] ?? "all";
  const setFilter = (key: "scope" | "project" | "due", value: string) => {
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
  const [loadedCreationScope, setLoadedCreationScope] = useState<string | null>(null);
  const [loadedWorkspaceId, setLoadedWorkspaceId] = useState<string | null>(null);
  const activeWorkspaceId = activeWorkspace?.id;
  const requestAccess = taskAccess(userRole, rolePermissions[userRole]);
  const creationScope = JSON.stringify([activeWorkspaceId, userProfile?.id, userRole, requestAccess.create, requestAccess.viewAll]);
  const currentCreationScope = useRef(creationScope);
  currentCreationScope.current = creationScope;
  const linkedTaskId = params.get("task");
  const taskSearchInput = useRef<HTMLInputElement>(null);
  const taskTitleButtons = useRef(new Map<string, HTMLButtonElement>());
  const suppressReturnFocus = useRef(false);
  const restoreTaskFocus = useCallback((id: string) => {
    if (suppressReturnFocus.current) {
      suppressReturnFocus.current = false;
      return;
    }
    const opener = taskTitleButtons.current.get(id);
    (opener?.isConnected ? opener : taskSearchInput.current)?.focus({ preventScroll: true });
  }, []);
  const selectedTask = loadedWorkspaceId === activeWorkspaceId && linkedTaskId
    ? tasks.find((task) => task.id === linkedTaskId && (projectFilter === "All" || projectFilter === task.project_id))
    : null;

  function openTask(task: any) {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set("task", task.id);
      return next;
    }, { replace: true });
  }

  function closeTask() {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.delete("task");
      return next;
    }, { replace: true });
  }

  // Filtering and sorting
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [priorityFilter, setPriorityFilter] = useState("All");
  const [assigneeFilter, setAssigneeFilter] = useState("All");
  const [sortBy, setSortBy] = useState("due-date");
  const [showFilters, setShowFilters] = useState(false);
  const [visibleTaskLimit, setVisibleTaskLimit] = useState(30);
  const savedViewAllowed = !loading && !loadError && loadedWorkspaceId === activeWorkspaceId && activeWorkspaceId && userProfile?.id;
  const currentView = taskViewFilters({
    scope, due: dueFilter, layout, project: projectFilter, status: statusFilter,
    priority: priorityFilter, assignee: assigneeFilter, sort: sortBy,
  });
  const canApplySavedView = (view: TaskViewFilters) => taskViewAvailability(
    view, new Set(projects.map((project) => project.id)), new Set(teamMembers.map((member) => member.id)),
  );
  const applySavedView = (view: TaskViewFilters) => {
    setParams((previous) => taskViewParams(previous, view));
    setSearchQuery("");
    setStatusFilter(view.status);
    setPriorityFilter(view.priority);
    setAssigneeFilter(view.assignee);
    setSortBy(view.sort);
    setShowFilters(view.status !== "All" || view.priority !== "All" || view.assignee !== "All" || view.sort !== "due-date");
  };

  useEffect(() => {
    setVisibleTaskLimit(30);
  }, [scope, projectFilter, searchQuery, statusFilter, priorityFilter, assigneeFilter, sortBy, dueFilter, activeWorkspace?.id]);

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
      if (currentCreationScope.current !== creationScope) return;
      const visibleProjects = (projectData ?? []).filter((item: any) => isProjectVisible(userRole, userProfile?.id, item));
      const visibleIds = new Set(visibleProjects.map((item: any) => item.id));
      setTasks((taskData ?? []).filter((item: any) => userRole !== "Client" || visibleIds.has(item.project_id)));
      setProjects(visibleProjects);
      setLoadedWorkspaceId(activeWorkspace.id);
      setLoadedCreationScope(creationScope);
    } catch (err: any) {
      if (currentCreationScope.current !== creationScope) return;
      const message = err?.message || "Failed to load tasks";
      setLoadError(message);
      toast.error(message);
    } finally {
      if (currentCreationScope.current === creationScope) setLoading(false);
    }
  }, [activeWorkspace?.id, userRole, userProfile?.id, creationScope]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  useEffect(() => {
    if (backendMode !== "local" || !loadedWorkspaceId || loadedWorkspaceId !== activeWorkspaceId) return;
    return subscribeLocalBus(({ table, eventType, new: row }) => {
      if (table !== "tasks" || eventType !== "INSERT" || !row?.parent_task_id ||
        row.workspace_id !== activeWorkspaceId || !projects.some(project => project.id === row.project_id)) return;
      setTasks(previous => previous.some(task => task.id === row.id) ? previous : [row, ...previous]);
    });
  }, [activeWorkspaceId, loadedWorkspaceId, projects]);

  // ── Create ──────────────────────────────────────────────────────────────
  const [isAddOpen, setIsAddOpen] = useState(false);
  const linkedCreate = params.get("new") === "1";
  const assignedProjects = tasks.filter(task => task.assignee_id === userProfile?.id).map(task => task.project_id);
  const requestProjects = projects.filter(project => !project.is_archived &&
    !!project.id && canOpenProject(project, userProfile.id, requestAccess.viewAll, assignedProjects));
  const projectOrigin = params.get("from") === "project";
  const creationReady = !loading && !loadError && loadedCreationScope === creationScope;
  const activeProject = creationReady ? requestProjects.find((p) => p.id === projectFilter) : undefined;
  const scopedCreate = linkedCreate && projectOrigin;
  const eligibleToCreate = creationReady && requestAccess.create && !!userProfile?.id;
  const requestedProjectFocus = params.get("projectFocus");
  const projectFocus = requestedProjectFocus === "mine" || requestedProjectFocus === "overdue" || requestedProjectFocus === "review"
    ? requestedProjectFocus
    : null;
  const returnProject = creationReady && projectOrigin
    ? projects.find((project) => project.id === projectFilter &&
      canOpenProject(project, userProfile.id, requestAccess.viewAll, assignedProjects))
    : undefined;
  const projectReturn = returnProject
    ? `/projects/${encodeURIComponent(returnProject.id)}?tab=tasks${projectFocus ? `&focus=${projectFocus}` : ""}`
    : "/projects";
  const formOpen = eligibleToCreate && (isAddOpen || (linkedCreate && (!projectOrigin || !!activeProject)));
  const clearLinkedCreate = () => {
    if (!linkedCreate) return;
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.delete("new");
      return next;
    }, { replace: true });
  };
  const [creating, setCreating] = useState(false);
  const taskSubmission = useRef(false);
  const taskDraftTouched = useRef(false);
  const taskTitleInput = useRef<HTMLInputElement>(null);
  const [showCreateDetails, setShowCreateDetails] = useState(false);
  const [taskTemplateId, setTaskTemplateId] = useState("");
  const taskTemplate = taskTemplates.find((template) => template.id === taskTemplateId);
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

  const directCreateScope = scopedCreate && eligibleToCreate ? activeProject?.id : undefined;
  useEffect(() => {
    if (!linkedCreate || !eligibleToCreate) return;
    if (scopedCreate && !directCreateScope) return;
    setNewTask((draft) => ({
      ...draft,
      project: directCreateScope || activeProject?.id || draft.project,
      assignee: directCreateScope ? userProfile.id : draft.assignee,
    }));
  }, [linkedCreate, eligibleToCreate, scopedCreate, directCreateScope, activeProject?.id, userProfile.id]);

  const hasTemplateNotes = !!taskTemplate && newTask.description.includes(taskTemplate.notes);

  const openTaskForm = (open: boolean) => {
    if (taskSubmission.current) return;
    if (open && !eligibleToCreate) return;
    if (open) {
      const assignable = teamMembers.some((member) => member.id === assigneeFilter
        && !member.inviteId && member.status !== "Pending" && member.status !== "Suspended");
      if (taskDraftTouched.current) {
        if (activeProject) setNewTask((draft) => ({ ...draft, project: projectFilter }));
      } else {
        // Only inherit exact filters; a past-date bucket or a completed-only
        // view must not silently create overdue or already-completed work.
        const status = statusFilter !== "All" && statusFilter !== "Done" ? statusFilter : "To Do";
        const priority = priorityFilter !== "All" ? priorityFilter : "Medium";
        const due = dueFilter === "today" ? localDateKey(new Date()) : "";
        const assignee = assignable ? assigneeFilter : "";
        setNewTask((draft) => ({
          ...draft, status, priority, due, assignee, project: activeProject?.id || draft.project,
        }));
        if (status !== "To Do" || priorityFilter !== "All" || due || assignee) setShowCreateDetails(true);
      }
    }
    if (!open && scopedCreate) {
      navigate(projectReturn, { replace: true });
      return;
    }
    if (!open) clearLinkedCreate();
    setIsAddOpen(open);
  };

  const handleAddTask = async () => {
    if (taskSubmission.current || !eligibleToCreate) return;
    if (!newTask.title.trim()) {
      toast.error("Please enter a task title");
      return;
    }
    const createProjectId = scopedCreate ? directCreateScope : newTask.project;
    if (!createProjectId || !requestProjects.some((p) => p.id === createProjectId)) {
      toast.error("Please select a project. If you don't have any projects, create one first.");
      return;
    }
    if (!activeWorkspace?.id) {
      toast.error("No active workspace");
      return;
    }
    taskSubmission.current = true;
    setCreating(true);
    try {
      // Recheck project scope on submit. A project may have been archived,
      // removed, or unassigned while the create dialog was already open.
      const teamProjects = await db.projects.list(activeWorkspace.id);
      const target = teamProjects?.find((p) => p.id === createProjectId && p.workspace_id === activeWorkspace.id);
      let assigned = assignedProjects;
      if (!requestAccess.viewAll && target && !canOpenProject(target, userProfile.id, false)) {
        assigned = ((await db.tasks.list(createProjectId)) ?? []).filter((task) => task.assignee_id === userProfile.id).map((task) => task.project_id);
      }
      if (currentCreationScope.current !== creationScope) return;
      if (!target || target.is_archived || !canOpenProject(target, userProfile.id, requestAccess.viewAll, assigned)) {
        toast.error("This project is no longer available for new tasks.");
        return;
      }
      const tags = newTask.tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      const created: any = await db.tasks.create({
        workspace_id: activeWorkspace.id,
        project_id: createProjectId,
        title: newTask.title.trim(),
        description: newTask.description || null,
        status: newTask.status,
        priority: newTask.priority,
        assignee_id: newTask.assignee || null,
        due_date: newTask.due || null,
        tags,
      });
      if (currentCreationScope.current !== creationScope) return;
      const project = target;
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
      if (scopedCreate && created?.id) {
        const destination = new URLSearchParams({ project: createProjectId, task: created.id, from: "project" });
        if (projectFocus) destination.set("projectFocus", projectFocus);
        setParams(destination, { replace: true });
      } else {
        clearLinkedCreate();
      }
      setTaskTemplateId("");
      setShowCreateDetails(false);
      taskDraftTouched.current = false;
      setNewTask({ title: "", project: "", status: "To Do", priority: "Medium", due: "", description: "", assignee: "", tags: "" });
      toast.success("Task created successfully");
    } catch (e: any) {
      toast.error(e?.message || "Failed to create task");
    } finally {
      taskSubmission.current = false;
      setCreating(false);
    }
  };

  // Seeded legacy tasks inherit their workspace from the loaded project.
  const taskInCurrentWorkspace = (task: any) => Boolean(activeWorkspaceId && loadedWorkspaceId === activeWorkspaceId &&
    (task.workspace_id || projects.find((project) => project.id === task.project_id)?.workspace_id) === activeWorkspaceId);

  // ── Update helpers ──────────────────────────────────────────────────────
  const handleToggleDone = async (task: any, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!requestAccess.edit || task.is_archived || !taskInCurrentWorkspace(task)) return;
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
    if (!requestAccess.create || !activeWorkspace?.id || !taskInCurrentWorkspace(task)) return;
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
    if (!requestAccess.remove || !taskToDelete || !taskInCurrentWorkspace(taskToDelete)) return;
    const target = taskToDelete;
    const previous = tasks;
    setTasks((prev) => prev.filter((t) => t.id !== target.id));
    if (selectedTask?.id === target.id) closeTask();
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
    const now = new Date();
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
          : scope === "overdue" ? assignedToMe && isOverdue(t)
          : scope === "review" ? taskStage(t.status) === "In Review" : true;
        return matchesSearch && matchesStatus && matchesPriority && matchesProject && matchesAssignee && matchesScope && matchesTaskDueFilter(t, dueFilter, now);
      })
      .sort((a, b) => {
        if (sortBy === "newest") return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
        if (sortBy === "oldest") return new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
        if (sortBy === "priority") return (PRIORITY_ORDER[a.priority] ?? 99) - (PRIORITY_ORDER[b.priority] ?? 99);
        // due-date: tasks without a due date sort last
        const aDue = a.due_date ? taskDateLocal(a.due_date).getTime() : Number.POSITIVE_INFINITY;
        const bDue = b.due_date ? taskDateLocal(b.due_date).getTime() : Number.POSITIVE_INFINITY;
        return aDue - bDue;
      });
  }, [tasks, searchQuery, statusFilter, priorityFilter, projectFilter, assigneeFilter, sortBy, scope, dueFilter, userProfile?.id]);

  // Sheet members in the shape TaskDetailSheet has always consumed.
  const sheetMembers = teamMembers.map((m) => ({
    profile_id: m.id,
    profiles: { name: m.name, email: m.email },
  }));

  const shownTaskCount = Math.min(filteredTasks.length, visibleTaskLimit);
  const projectName = projects.find((project) => project.id === projectFilter)?.name;
  const reviewCount = tasks.filter((task) => taskStage(task.status) === "In Review" && (projectFilter === "All" || task.project_id === projectFilter)).length;
  const advancedCount = Number(statusFilter !== "All") + Number(priorityFilter !== "All") + Number(assigneeFilter !== "All") + Number(sortBy !== "due-date");
  const hasNarrowingFilters = dueFilter !== "all" || Boolean(searchQuery.trim()) || statusFilter !== "All" || priorityFilter !== "All" || assigneeFilter !== "All";
  const hasTaskFilters = hasNarrowingFilters || projectFilter !== "All";
  const clearTaskFilters = () => {
    setSearchQuery("");
    setStatusFilter("All");
    setPriorityFilter("All");
    setAssigneeFilter("All");
    setFilter("due", "all");
  };
  const emptyMine = !hasTaskFilters && scope === "mine";
  const emptyOverdue = !hasTaskFilters && scope === "overdue";
  const emptyWorkspace = !hasTaskFilters && scope === "all";
  const selectScope = (next: string) => {
    if (next === "review") setStatusFilter("All");
    setFilter("scope", next);
  };

  return (
    <div className="mx-auto max-w-[1600px] space-y-4 pb-6">
      <header className="space-y-3 rounded-2xl border border-border bg-card p-3 sm:space-y-4 sm:p-5">
        <div>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">{scope === "mine" || scope === "overdue" ? "My Tasks" : "Tasks"}</h1>
              {projectName && <p className="truncate text-xs font-medium text-muted-foreground sm:text-sm">{projectName}</p>}
            </div>
          <Dialog open={formOpen} onOpenChange={openTaskForm}>
            <DialogTrigger asChild>
              <Button className="shrink-0 rounded-full" aria-label="New Task" disabled={!eligibleToCreate || scopedCreate}>
                <Plus className="mr-1 h-4 w-4" /> New task
              </Button>
            </DialogTrigger>
            <DialogContent
              onOpenAutoFocus={(event) => {
                if (!taskTitleInput.current) return;
                event.preventDefault();
                taskTitleInput.current.focus();
              }}
              className={`max-h-[90dvh] w-[calc(100%-1.5rem)] overflow-y-auto rounded-2xl p-4 text-foreground sm:p-6 ${showCreateDetails ? "max-w-2xl" : "max-w-md"}`}>
              <DialogHeader>
                <DialogTitle className="text-xl font-semibold text-foreground">Create New Task</DialogTitle>
                <DialogDescription>{directCreateScope ? `Add a task to ${activeProject?.name}.` : "Give the task a name and pick a project."}</DialogDescription>
              </DialogHeader>
              <form onChange={() => { taskDraftTouched.current = true; }} onSubmit={(event) => { event.preventDefault(); void handleAddTask(); }}>
                <div className="grid gap-4 pt-1">
                  <div className="space-y-2">
                    <Label htmlFor="task-title">Task Title <span className="text-destructive">*</span></Label>
                    <Input ref={taskTitleInput} id="task-title" value={newTask.title} onChange={(e) => setNewTask({ ...newTask, title: e.target.value })} placeholder="e.g. Update Homepage Hero Section" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="task-project">Project <span className="text-destructive">*</span></Label>
                    <select id="task-project" value={directCreateScope || newTask.project} disabled={scopedCreate} onChange={(e) => setNewTask({ ...newTask, project: e.target.value })} className={`${selectClass} w-full`}>
                      <option value="">Select a project...</option>
                      {requestProjects.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                {!linkedCreate && statusFilter === "Done" && newTask.status !== "Done" && (
                  <p className="mt-2 text-xs text-muted-foreground">This view shows completed tasks. A new open task won’t appear under this filter.</p>
                )}
                <Button type="button" variant="ghost" className="mt-3 -ml-2"
                  aria-controls="task-create-details" aria-expanded={showCreateDetails}
                  onClick={() => setShowCreateDetails((open) => !open)}>
                  {showCreateDetails ? "Fewer details" : "More details"}
                </Button>
                <div id="task-create-details" className={showCreateDetails ? "mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5" : "hidden"}>
                  <fieldset className="min-w-0 space-y-2 rounded-xl border border-border bg-muted/25 p-3 sm:col-span-2" aria-label="Task template">
                    <div className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                      <div className="space-y-1.5">
                        <Label htmlFor="task-template">Start with</Label>
                        <select id="task-template" className={selectClass + " w-full"} value={taskTemplateId} onChange={(event) => setTaskTemplateId(event.target.value)} aria-describedby="task-template-help" disabled={creating}>
                          <option value="">Blank task</option>
                          {taskTemplates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
                        </select>
                      </div>
                      {taskTemplate && (
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={creating || hasTemplateNotes}
                          onClick={() => setNewTask((draft) => ({ ...draft, description: addTaskTemplateNotes(draft.description, taskTemplate.notes) }))}
                        >
                          {hasTemplateNotes ? "Starter notes added" : "Add starter notes"}
                        </Button>
                      )}
                    </div>
                    <p id="task-template-help" className="text-xs leading-relaxed text-muted-foreground">
                      {taskTemplate ? taskTemplate.summary + " This adds notes below what you wrote." : "Write your own notes, or choose a template for a head start."}
                    </p>
                    <span role="status" className="sr-only">{hasTemplateNotes ? "Starter notes added to Task Description. You can edit them before creating the task." : ""}</span>
                  </fieldset>
                  <div className="space-y-2">
                    <Label htmlFor="task-status">Status</Label>
                    <select id="task-status" value={newTask.status} onChange={(e) => setNewTask({ ...newTask, status: e.target.value })} className={`${selectClass} w-full`}>
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="task-priority">Priority</Label>
                    <select id="task-priority" value={newTask.priority} onChange={(e) => setNewTask({ ...newTask, priority: e.target.value })} className={`${selectClass} w-full`}>
                      {PRIORITIES.map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="task-due">Due Date</Label>
                    <Input id="task-due" type="date" value={newTask.due} onChange={(e) => setNewTask({ ...newTask, due: e.target.value })} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="task-assignee">Assignee</Label>
                    <select id="task-assignee" value={newTask.assignee} onChange={(e) => setNewTask({ ...newTask, assignee: e.target.value })} className={`${selectClass} w-full`}>
                      <option value="">Unassigned</option>
                      {teamMembers.map((m) => (
                        <option key={m.id} value={m.id}>{m.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="task-tags">Tags <span className="text-muted-foreground text-xs">(comma separated)</span></Label>
                    <Input id="task-tags" value={newTask.tags} onChange={(e) => setNewTask({ ...newTask, tags: e.target.value })} placeholder="e.g. design, urgent, frontend" />
                  </div>
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="task-description">Task Description</Label>
                    <Textarea id="task-description" value={newTask.description} onChange={(e) => setNewTask({ ...newTask, description: e.target.value })} className="min-h-[100px]" placeholder="Add detailed instructions, links, or notes here..." />
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-border pt-4">
                  <Button type="button" variant="outline" onClick={() => openTaskForm(false)} disabled={creating}>Cancel</Button>
                  <Button type="submit" disabled={creating}>
                    {creating ? "Creating..." : "Create Task"}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
          </div>
          {projectOrigin && !linkedCreate && returnProject && (
            <Button variant="link" className="h-auto px-0" asChild><Link to={projectReturn}>Back to project</Link></Button>
          )}
          {linkedCreate && !loading && !loadError && (!eligibleToCreate || (scopedCreate && !activeProject)) && (
            <div role="alert" className="mt-3 rounded-lg border border-border bg-muted/30 p-3 text-sm">
              This project is unavailable for creating tasks.{" "}
              <Link className="font-medium underline" to="/projects">Back to projects</Link>
            </div>
          )}
          <p className="mt-2 hidden text-sm text-muted-foreground sm:block">{scope === "review" ? "Open work waiting for feedback or sign-off." : "See what’s assigned, move work forward, and find what needs review."}</p>
          <div className="mt-3 grid grid-cols-2 gap-1.5 min-[620px]:flex min-[620px]:flex-wrap" aria-label="Task views">
            {[["all", "All tasks"], ["mine", "Assigned to me"], ["overdue", "My overdue"], ["review", "Review queue"]].map(([value, label]) => (
              <Button key={value} size="sm" variant={scope === value ? "secondary" : "outline"} aria-pressed={scope === value} className="min-h-9 rounded-full" onClick={() => selectScope(value)}>
                {label}{value === "review" && reviewCount > 0 && <span aria-hidden="true" className="ml-1 opacity-75">{reviewCount}</span>}
              </Button>
            ))}
            {savedViewAllowed && activeWorkspaceId && userProfile?.id && (
              <SavedTaskViews key={taskViewKey(activeWorkspaceId, userProfile.id)} storageKey={taskViewKey(activeWorkspaceId, userProfile.id)}
                current={currentView} unavailable={canApplySavedView} apply={applySavedView} />
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
          <div className="relative w-full min-[620px]:min-w-[155px] min-[620px]:flex-1 sm:max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input ref={taskSearchInput} aria-label="Search tasks" placeholder="Search tasks..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="pl-9" />
          </div>
          <select value={projectFilter} onChange={(e) => setFilter("project", e.target.value)} className={`${selectClass} min-w-0 flex-1 min-[620px]:flex-none min-[620px]:max-w-[210px]`} aria-label="Filter by project">
            <option value="All">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <select aria-label="Filter by due date" value={dueFilter} onChange={(event) => setFilter("due", event.target.value)}
            className={`${selectClass} min-w-0 flex-1 min-[620px]:flex-none`}>
            {taskDueFilters.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <Button variant="outline" className="rounded-full" aria-expanded={showFilters} aria-controls="task-filters" onClick={() => setShowFilters(!showFilters)}>
            <SlidersHorizontal className="h-4 w-4 sm:mr-2" /><span className="sr-only sm:not-sr-only">Filters</span>{advancedCount > 0 ? ` (${advancedCount})` : ""}
          </Button>
          {backendMode === "local" && loadedWorkspaceId === activeWorkspaceId && activeWorkspaceId &&
            requestAccess.create && requestProjects.length > 0 &&
            <WorkRequestForm key={activeWorkspaceId} workspaceId={activeWorkspaceId}
              projects={requestProjects} preferredProject={projectFilter} onCreated={loadTasks} />}
          <Button variant="ghost" size="sm" className="shrink-0 rounded-full px-2 sm:px-3" asChild><Link aria-label="Task board" to={projectFilter === "All" ? "/kanban" : `/kanban?project=${encodeURIComponent(projectFilter)}`}><span className="hidden sm:inline">Task </span>Board <ArrowRight aria-hidden className="ml-1 h-4 w-4" /></Link></Button>

        </div>
        <div id="task-filters" className={showFilters ? "grid grid-cols-2 gap-2 border-t border-border pt-3 lg:grid-cols-4" : "hidden"}>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`${selectClass} w-full`} aria-label="Filter by status">
            <option value="All">All Statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className={`${selectClass} w-full`} aria-label="Filter by priority">
            <option value="All">All Priorities</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          <select value={assigneeFilter} onChange={(e) => setAssigneeFilter(e.target.value)} className={`${selectClass} w-full`} aria-label="Filter by assignee">
            <option value="All">All Assignees</option>
            <option value="unassigned">Unassigned</option>
            {teamMembers.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className={`${selectClass} w-full`} aria-label="Sort tasks">
            <option value="due-date">Due Date</option>
            <option value="priority">Priority</option>
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
          </select>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-sm text-muted-foreground">
        <div className="min-w-0" aria-live="polite">
          <span>{loading ? "Loading tasks…" : filteredTasks.length > shownTaskCount ? `Showing ${shownTaskCount} of ${filteredTasks.length} tasks` : `${filteredTasks.length} ${filteredTasks.length === 1 ? "task" : "tasks"}`}</span>
          <span className="ml-2 hidden sm:inline">· {scope === "review" ? "Waiting for review" : projectName || "Workspace tasks"}</span>
        </div>
        <div role="group" aria-label="Task layout" className="flex gap-1 rounded-full border border-border bg-card p-1">
          <Button type="button" size="sm" variant={gridView ? "ghost" : "secondary"} className="h-9 rounded-full" aria-pressed={!gridView} onClick={() => chooseLayout("list")}>
            <List className="mr-1.5 h-4 w-4" aria-hidden="true" /> List
          </Button>
          <Button type="button" size="sm" variant={gridView ? "secondary" : "ghost"} className="h-9 rounded-full" aria-pressed={gridView} onClick={() => chooseLayout("grid")}>
            <LayoutGrid className="mr-1.5 h-4 w-4" aria-hidden="true" /> Grid
          </Button>
        </div>
      </div>
      <Card className={gridView ? "overflow-hidden border-transparent bg-transparent shadow-none" : "overflow-hidden"}>
        <div className={gridView ? "hidden" : "hidden xl:grid grid-cols-12 gap-3 p-4 text-sm font-medium text-muted-foreground border-b border-border bg-muted/40"}>
          <div className="col-span-4">Task Name</div>
          <div className="col-span-2">Project</div>
          <div className="col-span-2">Status</div>
          <div className="col-span-1">Assignee</div>
          <div className="col-span-2">Due Date</div>
          <div className="col-span-1 text-right">Actions</div>
        </div>

        <div data-task-layout={layout} className={gridView && !loading && !loadError && filteredTasks.length > 0 ? "grid gap-3 min-[680px]:grid-cols-2 2xl:grid-cols-3" : "divide-y divide-border"}>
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
            <div className="space-y-2 p-8 text-center">
              <p className="font-semibold">{
                scope === "review" && !hasNarrowingFilters ? "Nothing waiting for review"
                  : emptyMine ? "No tasks assigned to you yet"
                  : emptyOverdue ? "No overdue tasks"
                  : emptyWorkspace ? "No tasks yet"
                  : "No tasks match this view"
              }</p>
              <p className="text-sm text-muted-foreground">{
                scope === "review" && !hasNarrowingFilters ? "Tasks appear here when they’re sent to review."
                  : emptyMine ? "When someone assigns you a task, it will show up here."
                  : emptyOverdue ? "Nothing assigned to you is past its due date."
                  : emptyWorkspace ? "Create a task to get started."
                  : hasNarrowingFilters ? "Change or clear your search and filters to see more tasks."
                  : "Try another project or task view."
              }</p>
              {hasNarrowingFilters && (
                <div className="flex flex-wrap justify-center gap-2">
                  {dueFilter !== "all" && <Button size="sm" variant="outline" onClick={() => setFilter("due", "all")}>Clear due date filter</Button>}
                  {(dueFilter === "all" || Boolean(searchQuery.trim()) || statusFilter !== "All" || priorityFilter !== "All" || assigneeFilter !== "All") &&
                    <Button size="sm" variant="outline" onClick={clearTaskFilters}>Clear search and filters</Button>}
                </div>
              )}
              {emptyMine && <Button size="sm" variant="outline" onClick={() => selectScope("all")}>See all tasks</Button>}
              {emptyOverdue && <Button size="sm" variant="outline" onClick={() => selectScope("mine")}>See my tasks</Button>}
            </div>
          ) : (
            <AnimatePresence>
              {filteredTasks.slice(0, visibleTaskLimit).map((task, i) => (
                <motion.div
                  key={task.id}
                  data-task-card={gridView ? task.id : undefined}
                  initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduceMotion ? { opacity: 1 } : { opacity: 0, y: -3 }}
                  transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 400, damping: 34, delay: Math.min(i * 0.018, 0.09) }}
                  className={gridView ? "relative isolate grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 min-w-0 p-4 items-start rounded-xl border border-border bg-card transition-colors hover:bg-muted/30" : "grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1 px-3 py-2 items-start transition-colors hover:bg-muted/30 sm:gap-x-3 sm:p-4 xl:grid-cols-12 xl:items-center"}
                >
                  <div className={gridView ? "col-start-1 row-start-1 min-w-0 flex items-start gap-2" : "col-start-1 row-start-1 min-w-0 flex items-center gap-2 xl:col-span-4 xl:col-start-auto xl:row-start-auto"}>
                    {requestAccess.edit && !task.is_archived && <Button
                      variant="ghost"
                      size="icon"
                      className={`h-8 w-8 rounded-lg border shrink-0 ${gridView ? "relative z-20" : ""} ${task.status === "Done" ? "bg-accent border-accent text-accent-foreground" : "border-border text-muted-foreground hover:border-accent hover:text-accent"}`}
                      onClick={(e) => handleToggleDone(task, e)}
                      aria-label={task.status === "Done" ? "Mark task as To Do" : "Mark task as Done"}
                    >
                      <CheckSquare className="w-3 h-3" />
                    </Button>}
                    <div className="min-w-0">
                      {/* Stretch the existing named button over the grid card without nesting its other actions. */}
                      <button type="button" ref={(button) => {
                        if (button) taskTitleButtons.current.set(task.id, button);
                        else taskTitleButtons.current.delete(task.id);
                      }} onClick={() => openTask(task)}
                        className={`block text-left font-semibold leading-snug [overflow-wrap:anywhere] focus-visible:outline-none ${gridView ? "cursor-pointer after:absolute after:inset-0 after:z-10 after:rounded-xl after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring" : "focus-visible:ring-2 focus-visible:ring-ring"} ${task.status === "Done" ? "text-muted-foreground line-through" : "text-foreground"}`}>
                        {task.title}
                      </button>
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

                  <div className={gridView ? "col-start-1 row-start-2 truncate pl-10 text-xs text-muted-foreground" : "col-start-1 row-start-2 truncate pl-10 text-xs text-muted-foreground xl:col-span-2 xl:col-start-auto xl:row-start-auto xl:pl-0 xl:text-sm"}>
                    {task.projects?.name || "No Project"}
                    <span className={gridView ? "" : "xl:hidden"}>{task.profiles?.name ? ` · ${task.profiles.name}` : " · Unassigned"}</span>
                  </div>

                  <div className={gridView ? "col-start-1 row-start-3 pl-10" : "col-start-1 row-start-3 pl-10 xl:col-span-2 xl:col-start-auto xl:row-start-auto xl:pl-0"}>
                    <Badge variant="outline" className={`font-normal ${statusChipClass(task.status)}`}>
                      {task.status}
                    </Badge>
                  </div>

                  <div className={gridView ? "hidden" : "hidden xl:block xl:col-span-1 text-sm text-muted-foreground truncate"}>
                    {task.profiles?.name || "—"}
                  </div>

                  <div className={gridView ? "col-start-2 row-start-3 flex items-center gap-1 text-xs text-muted-foreground" : "col-start-2 row-start-3 flex items-center gap-1 text-xs text-muted-foreground xl:col-span-2 xl:col-start-auto xl:row-start-auto xl:text-sm"}>
                    {task.due_date && <Clock className="w-3 h-3 shrink-0" />}
                    <span className={isOverdue(task) ? "text-destructive dark:text-red-300" : ""}>{task.due_date ? formatDueDate(task.due_date) : "No due date"}</span>
                  </div>

                  <div className={gridView ? "col-start-2 row-start-1 flex justify-end" : "col-start-2 row-start-1 flex justify-end gap-1 xl:col-span-1 xl:col-start-auto xl:row-start-auto"}>
                    <DropdownMenu modal={false}>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className={`h-9 w-9 text-muted-foreground hover:text-foreground ${gridView ? "relative z-20" : ""}`} aria-label={`Actions for ${task.title}`} onClick={(e) => e.stopPropagation()}>
                          <MoreHorizontal className="w-4 h-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-48">
                        <DropdownMenuItem onClick={(e) => { e.stopPropagation(); openTask(task); }}>
                          <ArrowRight className="w-4 h-4 mr-2" /> Open Task
                        </DropdownMenuItem>
                        {requestAccess.edit && !task.is_archived && <>
                          <DropdownMenuItem onClick={(e) => { e.stopPropagation(); openTask(task); }}>
                            <Pencil className="w-4 h-4 mr-2" /> Edit Task
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={(e) => { e.stopPropagation(); handleToggleDone(task); }}>
                            <CheckSquare className="w-4 h-4 mr-2" /> Mark {task.status === "Done" ? "To Do" : "Done"}
                          </DropdownMenuItem>
                        </>}
                        {requestAccess.remove && <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={(e) => { e.stopPropagation(); setTaskToDelete(task); }}>
                            <Trash className="w-4 h-4 mr-2" /> Delete
                          </DropdownMenuItem>
                        </>}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          )}
        </div>
        {!loading && filteredTasks.length > shownTaskCount && (
          <div className="border-t border-border px-4 py-3 text-center">
            <Button variant="outline" className="rounded-full" onClick={() => setVisibleTaskLimit((limit) => limit + 30)}>Show more tasks</Button>
          </div>
        )}
      </Card>

      <TaskDetailSheet
        task={selectedTask}
        onClose={closeTask}
        restoreFocus={restoreTaskFocus}
        onUpdate={(updatedTask: any) => {
          setTasks((prev) => prev.map((t) => (t.id === updatedTask.id ? { ...t, ...updatedTask } : t)));
        }}
        onDelete={(task: any) => {
          if (!requestAccess.remove) return;
          suppressReturnFocus.current = true;
          closeTask();
          setTaskToDelete(task);
        }}
        onDuplicate={requestAccess.create ? handleDuplicate : undefined}
        workspaceMembers={sheetMembers}
        activeWorkspace={activeWorkspace}
        userProfile={userProfile}
      />

      <AlertDialog open={requestAccess.remove && !!taskToDelete} onOpenChange={(open) => !open && setTaskToDelete(null)}>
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
