import { appUrl } from "@/lib/appRouting";
import { copyToClipboard } from "@/lib/utils";
import { canManageProjects, isProjectVisible } from "@/lib/projectVisibility";
import { allowsDefaultProjectCreation, projectAccess } from "@/lib/projectAccess";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Archive,
  CalendarDays,
  CheckCircle2,
  Circle,
  Clock,
  FolderOpen,
  KanbanSquare,
  ListTodo,
  Link2,
  Pencil,
  Loader2,
  Plus,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import ProjectCard, { type ProjectProgress } from "@/components/projects/ProjectCard";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { isOverdueTask } from "@/lib/taskStatus";
import { db } from "@/lib/db";
import { backendMode } from "@/lib/backend";
import { createLocalProjectWithPlan } from "@/lib/backend/local";
import { parseProjectStarterTasks, projectStarterPresets } from "@/lib/projectStarter";
import type { Project } from "@/lib/database.types";

// ── Repo contract (Phase 4b) ────────────────────────────────────────────────
// db.projects.progress / db.projects.members are part of the Phase 4b repo
// contract; access them through this typed view so the page codes against
// exactly that API.
interface ProjectMemberRow {
  id?: string;
  project_id?: string;
  user_id: string;
  profiles?: { name?: string | null; avatar_url?: string | null; email?: string | null } | null;
}

const projectsRepo = db.projects as typeof db.projects & {
  progress: (workspaceId: string) => Promise<Record<string, ProjectProgress>>;
  members: {
    list: (projectId: string) => Promise<ProjectMemberRow[]>;
    add: (projectId: string, userId: string, workspaceId?: string) => Promise<unknown>;
    remove: (rowId: string) => Promise<unknown>;
  };
};

const STATUSES = ["Planning", "Active", "Review", "On Hold", "Completed"] as const;
const PRIORITIES = ["Low", "Normal", "High", "Urgent"] as const;

const EMPTY_PROGRESS: ProjectProgress = { total: 0, done: 0, percent: 0 };

type ClientRecord = { id: string; name: string };

interface ProjectFormState {
  clientId: string;
  name: string;
  description: string;
  status: string;
  priority: string;
  startDate: string;
  dueDate: string;
  memberIds: string[];
}

const EMPTY_FORM: ProjectFormState = {
  clientId: "",
  name: "",
  description: "",
  status: "Planning",
  priority: "Normal",
  startDate: "",
  dueDate: "",
  memberIds: [],
};

function initials(name?: string | null) {
  if (!name) return "?";
  return name
    .split(" ")
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function isDoneStatus(status?: string | null) {
  const value = (status ?? "").toLowerCase();
  return value === "done" || value === "completed" || value === "complete";
}

function formatDate(value?: string | null) {
  if (!value) return "Not set";
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? value + "T00:00:00" : value);
  if (Number.isNaN(date.getTime())) return "Not set";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

const selectClassName =
  "flex h-10 rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export default function Projects() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const linkedProjectId = params.get("project");
  const { activeWorkspace, teamMembers, userProfile, userRole, rolePermissions, setSelectedProjectId } = useWorkspace();
  const workspaceId = activeWorkspace?.id;
  const projectManager = canManageProjects(userRole);
  const allowed = projectAccess(userRole, rolePermissions[userRole]);
  const canCreateProject = projectManager && allowed.create
    && (backendMode !== "local" || allowsDefaultProjectCreation(userRole));
  const canEditProject = projectManager && allowed.edit;
  const canDeleteProject = projectManager && allowed.remove;
  const canManageClients = projectManager && (canCreateProject || canEditProject);
  const canBrowseClients = userRole !== "Client";
  const eligibleProjectMembers = teamMembers.filter((member) => member.status !== "Suspended" && member.status !== "Pending");
  const currentWorkspace = useRef(workspaceId);
  currentWorkspace.current = workspaceId;
  const [clientRecords, setClientRecords] = useState<ClientRecord[]>([]);
  const [clientFilter, setClientFilter] = useState("");
  const [myProjects, setMyProjects] = useState(false);
  const [activeProjectLimit, setActiveProjectLimit] = useState(24);
  const [archivedProjectLimit, setArchivedProjectLimit] = useState(12);
  const [clientsReady, setClientsReady] = useState(false);
  const [clientDialog, setClientDialog] = useState(false);
  const [clientName, setClientName] = useState("");
  const [savingClient, setSavingClient] = useState(false);
  const clientNameById = useMemo(() => new Map(clientRecords.map((client) => [client.id, client.name])), [clientRecords]);

  useEffect(() => {
    let stale = false;
    setClientsReady(false);
    setClientRecords([]);
    setClientFilter("");
    setClientDialog(false);
    if (!workspaceId || !canBrowseClients) return;
    db.clients.list(workspaceId).then((records) => {
      if (stale) return;
      setClientRecords((records ?? []) as ClientRecord[]);
      setClientsReady(true);
    }).catch(() => { if (!stale) toast.error("Client records could not be loaded."); });
    return () => { stale = true; };
  }, [workspaceId, canBrowseClients]);

  const [projects, setProjects] = useState<Project[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, ProjectProgress>>({});
  const [loading, setLoading] = useState(true);
  const [projectsLoadError, setProjectsLoadError] = useState(false);
  const projectListRequest = useRef(0);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [sortBy, setSortBy] = useState("newest");

  // Create / edit dialog
  const [formOpen, setFormOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [form, setForm] = useState<ProjectFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formMemberQuery, setFormMemberQuery] = useState("");
  const [starterTaskText, setStarterTaskText] = useState("");
  const [saveIssue, setSaveIssue] = useState<string | null>(null);
  const saveInProgress = useRef(false);
  const starterPlan = parseProjectStarterTasks(starterTaskText);
  const [formIssue, setFormIssue] = useState<"name" | "due" | null>(null);

  // Delete confirmation
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Detail dialog
  const detailProject = linkedProjectId
    ? projects.find((project) => project.id === linkedProjectId && project.workspace_id === workspaceId && isProjectVisible(userRole, userProfile?.id, project))
    : undefined;
  const openProjectId = detailProject?.id;
  const detailKey = openProjectId ? JSON.stringify([workspaceId, userProfile?.id, userRole, openProjectId]) : null;
  const currentDetailKey = useRef(detailKey);
  currentDetailKey.current = detailKey;
  const [loadedDetailKey, setLoadedDetailKey] = useState<string | null>(null);
  const [taskLoadError, setTaskLoadError] = useState(false);
  const [taskLimit, setTaskLimit] = useState(15);
  const [taskQuery, setTaskQuery] = useState("");
  const [memberLimit, setMemberLimit] = useState(15);
  const [memberQuery, setMemberQuery] = useState("");
  const [detailTasks, setDetailTasks] = useState<any[]>([]);
  const [detailMembers, setDetailMembers] = useState<ProjectMemberRow[]>([]);

  const [memberToAdd, setMemberToAdd] = useState("");
  const [memberBusy, setMemberBusy] = useState(false);

  const loadProjects = useCallback(async () => {
    const request = ++projectListRequest.current;
    const isCurrent = () => projectListRequest.current === request && currentWorkspace.current === workspaceId;
    setProjectsLoadError(false);
    if (!workspaceId) {
      setProjects([]);
      setProgressMap({});
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await db.projects.list(workspaceId);
      if (!isCurrent()) return;
      setProjects(((data as Project[]) ?? []).filter((project) => isProjectVisible(userRole, userProfile?.id, project)));
    } catch {
      if (!isCurrent()) return;
      setProjects([]);
      setProgressMap({});
      setProjectsLoadError(true);
      setLoading(false);
      return;
    }
    try {
      if (typeof projectsRepo.progress === "function") {
        const progress = await projectsRepo.progress(workspaceId);
        if (isCurrent()) setProgressMap(progress ?? {});
      }
    } catch {
      if (isCurrent()) {
        setProgressMap({});
        toast.error("Project progress could not be loaded.");
      }
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [workspaceId, userRole, userProfile?.id]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const refreshProjectMembers = useCallback(
    async (projectId: string, key: string | null) => {
      if (!key || typeof projectsRepo.members?.list !== "function") return;
      const rows = await projectsRepo.members.list(projectId);
      if (key !== currentDetailKey.current) return;
      setDetailMembers(rows ?? []);
      setProjects((prev) =>
        prev.map((p) =>
          p.id === projectId
            ? {
                ...p,
                project_members: (rows ?? []).map((row) => ({
                  user_id: row.user_id,
                  profiles: row.profiles ?? undefined,
                })) as Project["project_members"],
              }
            : p,
        ),
      );
    },
    [],
  );

  const loadDetail = useCallback(async (projectId: string, key: string) => {
    setLoadedDetailKey(null);
    setTaskLoadError(false);
    try {
      const [tasks, members] = await Promise.allSettled([
        db.tasks.list(projectId),
        refreshProjectMembers(projectId, key),
      ]);
      if (key !== currentDetailKey.current) return;
      if (tasks.status === "fulfilled") setDetailTasks(tasks.value ?? []);
      else {
        setDetailTasks([]);
        setTaskLoadError(true);
      }
      if (members.status === "rejected") toast.error("Project membership could not be refreshed.");
      setLoadedDetailKey(key);
    } catch {
      if (key !== currentDetailKey.current) return;
      setTaskLoadError(true);
      setLoadedDetailKey(key);
    }
  }, [refreshProjectMembers]);

  useEffect(() => {
    setDetailTasks([]);
    setDetailMembers([]);
    setTaskQuery("");
    setTaskLimit(15);
    setMemberQuery("");
    setMemberLimit(15);
    setMemberToAdd("");
    if (detailKey && openProjectId) void loadDetail(openProjectId, detailKey);
  }, [detailKey, loadDetail, openProjectId]);

  const updateProjectLink = (id?: string) => {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      if (id) next.set("project", id);
      else next.delete("project");
      return next;
    }, { replace: !id });
  };
  const openDetail = (project: Project) => updateProjectLink(project.id);
  const closeDetail = () => updateProjectLink();
  const detailLoading = !!detailKey && detailKey !== loadedDetailKey;

  // ── Create / edit ─────────────────────────────────────────────────────────

  const openCreate = (clientId = clientFilter) => {
    if (!canCreateProject) return;
    setSaveIssue(null);
    setStarterTaskText("");
    setFormIssue(null);
    setEditingProject(null);
    setFormMemberQuery("");
    setForm({ ...EMPTY_FORM, clientId });
    setFormOpen(true);
  };

  const saveClient = async () => {
    const name = clientName.trim();
    if (!name || !workspaceId || !clientsReady || !canManageClients) return;
    if (clientRecords.some((client) => client.name.toLowerCase() === name.toLowerCase())) {
      toast.error("A client with that name already exists.");
      return;
    }
    setSavingClient(true);
    try {
      const created = (await db.clients.create({ workspace_id: workspaceId, name })) as ClientRecord | undefined;
      if (!created?.id) throw new Error("Client was not returned");
      if (currentWorkspace.current !== workspaceId) return;
      setClientRecords((records) => [...records, created]);
      setClientDialog(false);
      setClientName("");
      if (canCreateProject) openCreate(created.id);
      toast.success(canCreateProject ? "Client added. Your new project form is ready." : "Client added.");
    } catch {
      toast.error("Could not add the client. Please try again.");
    } finally {
      setSavingClient(false);
    }
  };

  const openEdit = (project: Project) => {
    if (!canEditProject) return;
    setSaveIssue(null);
    setStarterTaskText("");
    setFormIssue(null);
    setEditingProject(project);
    setFormMemberQuery("");
    setForm({
      clientId: project.client_id ?? "",
      name: project.name ?? "",
      description: project.description ?? "",
      status: project.status ?? "Planning",
      priority: project.priority ?? "Normal",
      startDate: project.start_date ? project.start_date.slice(0, 10) : "",
      dueDate: project.due_date ? project.due_date.slice(0, 10) : "",
      memberIds: (project.project_members ?? []).map((m) => m.user_id),
    });
    setFormOpen(true);
  };

  useEffect(() => {
    const editId = params.get("edit");
    const target = projects.find(p => p.id === editId);
    if (!target || !canEditProject) return;
    openEdit(target);
    setParams(previous => { const next = new URLSearchParams(previous); next.delete("edit"); return next; }, { replace: true });
  }, [params, projects, canEditProject]);

  const toggleFormMember = (userId: string, checked: boolean) => {
    setForm((prev) => ({
      ...prev,
      memberIds: checked
        ? [...prev.memberIds, userId]
        : prev.memberIds.filter((id) => id !== userId),
    }));
  };

  const handleSaveProject = async () => {
    if (!(editingProject ? canEditProject : canCreateProject) || saveInProgress.current) return;
    setSaveIssue(null);
    if (!workspaceId) {
      toast.error("No active workspace");
      return;
    }
    if (!form.name.trim()) {
      setFormIssue("name");
      return;
    }
    if (form.startDate && form.dueDate && form.dueDate < form.startDate) {
      setFormIssue("due");
      return;
    }
    const includeStarterTasks = !editingProject && backendMode === "local";
    if (includeStarterTasks && starterPlan.error) {
      setSaveIssue(starterPlan.error);
      return;
    }
    setFormIssue(null);
    const eligibleIds = new Set(eligibleProjectMembers.map((member) => member.id));
    const memberIds = form.memberIds.filter((memberId) => eligibleIds.has(memberId));
    saveInProgress.current = true;
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        status: form.status,
        priority: form.priority,
        start_date: form.startDate || null,
        due_date: form.dueDate || null,
        ...(canManageClients && clientsReady ? { client_id: form.clientId || null } : {}),
      };

      if (editingProject) {
        const updated = await db.projects.update(editingProject.id, payload);
        // Sync membership: add newly selected, remove deselected.
        if (typeof projectsRepo.members?.list === "function") {
          const currentRows = await projectsRepo.members.list(editingProject.id);
          const currentIds = new Set((currentRows ?? []).map((row) => row.user_id));
          for (const userId of memberIds) {
            if (!currentIds.has(userId)) {
              await projectsRepo.members.add(editingProject.id, userId, workspaceId);
            }
          }
          for (const row of currentRows ?? []) {
            if (!memberIds.includes(row.user_id) && row.id) {
              await projectsRepo.members.remove(row.id);
            }
          }
        }
        setProjects((prev) => prev.map((p) => (p.id === editingProject.id ? { ...p, ...updated } : p)));
        if (detailProject?.id === editingProject.id) await refreshProjectMembers(editingProject.id, detailKey);
        toast.success("Project updated");
      } else {
        const { data: { user } } = await db.client.auth.getUser();
        if (!user) throw new Error("Not authenticated");
        if (currentWorkspace.current !== workspaceId) return;
        const created = includeStarterTasks
          ? createLocalProjectWithPlan({ workspaceId, actorId: user.id, project: payload, memberIds, starterTaskText })
          : await db.projects.create({ ...payload, workspace_id: workspaceId, created_by: user.id }) as Project;
        if (!created?.id) throw new Error("Project was not returned by the server");
        if (!includeStarterTasks) {
          for (const userId of memberIds) {
            await projectsRepo.members.add(created.id, userId, workspaceId);
          }
        }
        if (currentWorkspace.current !== workspaceId) return;
        toast.success(starterPlan.titles.length && includeStarterTasks
          ? `Project created with ${starterPlan.titles.length} starter ${starterPlan.titles.length === 1 ? "task" : "tasks"}.`
          : "Project created", {
          action: { label: "Open project", onClick: () => {
            if (currentWorkspace.current === workspaceId) navigate(`/projects/${encodeURIComponent(created.id)}`);
          } },
        });
      }
      setFormOpen(false);
      setEditingProject(null);
      setForm(EMPTY_FORM);
      await loadProjects();
    } catch (e: any) {
      console.error("Error saving project:", e);
      if (currentWorkspace.current === workspaceId) {
        setSaveIssue(e instanceof DOMException && e.name === "QuotaExceededError"
          ? "Browser storage is full. Free some space and retry. Your draft is still here."
          : e?.message || "Could not save the project. Please try again.");
      }
    } finally {
      saveInProgress.current = false;
      setSaving(false);
    }
  };

  // ── Duplicate / archive / delete ──────────────────────────────────────────

  const handleDuplicate = async (project: Project) => {
    if (!canCreateProject) return;
    if (!workspaceId) {
      toast.error("No active workspace");
      return;
    }
    try {
      const { data: { user } } = await db.client.auth.getUser();
      if (!user) throw new Error("Not authenticated");
      const copy = (await db.projects.create({
        workspace_id: workspaceId,
        name: `${project.name} (Copy)`,
        description: project.description ?? null,
        status: project.status ?? "Planning",
        priority: project.priority ?? "Normal",
        start_date: project.start_date ?? null,
        due_date: project.due_date ?? null,
        ...(canManageClients && clientsReady ? { client_id: project.client_id ?? null } : {}),
        created_by: user.id,
      })) as Project;
      if (!copy?.id) throw new Error("Project copy was not returned by the server");
      const sourceMembers =
        typeof projectsRepo.members?.list === "function"
          ? await projectsRepo.members.list(project.id).catch(() => null)
          : null;
      const memberIds = (sourceMembers ?? project.project_members ?? []).map((m: any) => m.user_id);
      for (const userId of memberIds) {
        await projectsRepo.members.add(copy.id, userId, workspaceId);
      }
      toast.success("Project duplicated");
      await loadProjects();
    } catch (e: any) {
      console.error("Error duplicating project:", e);
      toast.error(`Failed to duplicate project: ${e?.message || "Unknown error"}`);
    }
  };

  const handleArchiveToggle = async (project: Project) => {
    if (!canEditProject) return;
    const archived = project.is_archived === true;
    try {
      const updated = await db.projects.update(project.id, { is_archived: !archived });
      setProjects((prev) => prev.map((p) => (p.id === project.id ? { ...p, ...updated } : p)));
      toast.success(archived ? "Project unarchived" : "Project archived");
    } catch (e: any) {
      console.error("Error archiving project:", e);
      toast.error(`Failed to ${archived ? "unarchive" : "archive"} project: ${e?.message || "Unknown error"}`);
    }
  };

  const handleDelete = async () => {
    if (!canDeleteProject || !projectToDelete) return;
    setDeleting(true);
    try {
      await db.projects.delete(projectToDelete.id);
      setProjects((prev) => prev.filter((p) => p.id !== projectToDelete.id));
      if (detailProject?.id === projectToDelete.id) closeDetail();
      setProjectToDelete(null);
      toast.success("Project deleted");
    } catch (e: any) {
      console.error("Error deleting project:", e);
      toast.error(`Failed to delete project: ${e?.message || "Unknown error"}`);
    } finally {
      setDeleting(false);
    }
  };

  // ── Detail members ────────────────────────────────────────────────────────

  const handleAddDetailMember = async () => {
    if (!projectManager || !detailProject || !memberToAdd || !teamMembers.some((member) => member.id === memberToAdd && member.status !== "Suspended" && member.status !== "Pending")) return;
    setMemberBusy(true);
    try {
      await projectsRepo.members.add(detailProject.id, memberToAdd, workspaceId);
      setMemberToAdd("");
      await refreshProjectMembers(detailProject.id, detailKey);
      toast.success("Member added");
    } catch (e: any) {
      console.error("Error adding project member:", e);
      toast.error(`Failed to add member: ${e?.message || "Unknown error"}`);
    } finally {
      setMemberBusy(false);
    }
  };

  const handleRemoveDetailMember = async (row: ProjectMemberRow) => {
    if (!projectManager || !detailProject) return;
    if (!row.id) {
      toast.error("This member cannot be removed yet — reload the project and try again");
      return;
    }
    setMemberBusy(true);
    try {
      await projectsRepo.members.remove(row.id);
      await refreshProjectMembers(detailProject.id, detailKey);
      toast.success("Member removed");
    } catch (e: any) {
      console.error("Error removing project member:", e);
      toast.error(`Failed to remove member: ${e?.message || "Unknown error"}`);
    } finally {
      setMemberBusy(false);
    }
  };

  // ── Filtering / sorting ───────────────────────────────────────────────────

  useEffect(() => {
    setActiveProjectLimit(24);
    setArchivedProjectLimit(12);
  }, [workspaceId, searchQuery, statusFilter, sortBy, clientFilter, myProjects]);

  const { visibleProjects, archivedProjects } = useMemo(() => {
    const matches = (p: Project) => {
      const query = searchQuery.toLowerCase();
      const matchesSearch =
        p.name.toLowerCase().includes(query) ||
        (p.description ?? "").toLowerCase().includes(query);
      const matchesStatus =
        statusFilter === "All" ||
        statusFilter === "Archived" ||
        (p.status ?? "Planning") === statusFilter;
      const matchesClient = !clientFilter || p.client_id === clientFilter;
      const assignedToMe = !!userProfile?.id &&
        (p.created_by === userProfile.id || p.project_members?.some((member) => member.user_id === userProfile.id));
      return matchesSearch && matchesStatus && matchesClient && (!myProjects || assignedToMe);
    };
    const sortFn = (a: Project, b: Project) => {
      if (sortBy === "newest") return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
      if (sortBy === "oldest") return new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
      if (sortBy === "name-asc") return a.name.localeCompare(b.name);
      if (sortBy === "name-desc") return b.name.localeCompare(a.name);
      return 0;
    };
    const filtered = projects.filter(matches);
    return {
      visibleProjects: filtered.filter((p) => p.is_archived !== true).sort(sortFn),
      archivedProjects: filtered.filter((p) => p.is_archived === true).sort(sortFn),
    };
  }, [projects, searchQuery, statusFilter, sortBy, clientFilter, myProjects, userProfile?.id]);

  const showArchivedSection =
    statusFilter === "All" || statusFilter === "Archived" ? archivedProjects.length > 0 : false;
  const mainProjects = statusFilter === "Archived" ? archivedProjects : visibleProjects;
  const hasActiveFilters = Boolean(searchQuery.trim()) || statusFilter !== "All" || Boolean(clientFilter) || myProjects;
  const firstProjectEmpty = !loading && !projectsLoadError && projects.length === 0 && !hasActiveFilters;
  const clearProjectFilters = () => {
    setSearchQuery("");
    setStatusFilter("All");
    setClientFilter("");
    setMyProjects(false);
  };
  const newProjectButton = (
    <Button onClick={() => openCreate()} disabled={!canCreateProject} className="gap-2 rounded-full" aria-describedby={canCreateProject ? undefined : "project-access-note"}>
      <Plus className="h-4 w-4" /> New Project
    </Button>
  );

  const taskCounts = useMemo(() => {
    const byStatus = new Map<string, number>();
    let done = 0;
    let overdue = 0;
    for (const task of detailTasks) {
      const status = task.status || "To Do";
      byStatus.set(status, (byStatus.get(status) ?? 0) + 1);
      if (isDoneStatus(status)) done++;
      else if (isOverdueTask(task)) overdue++;
    }
    return { done, overdue, byStatus: [...byStatus.entries()].sort((a, b) => b[1] - a[1]) };
  }, [detailTasks]);
  const detailProgress = detailLoading || taskLoadError
    ? progressMap[openProjectId ?? ""] ?? EMPTY_PROGRESS
    : {
      total: detailTasks.length,
      done: taskCounts.done,
      percent: detailTasks.length ? Math.round(taskCounts.done / detailTasks.length * 100) : 0,
    };

  const teamById = useMemo(() => new Map(teamMembers.map((member) => [member.id, member])), [teamMembers]);
  const memberIds = useMemo(() => new Set(detailMembers.map((member) => member.user_id)), [detailMembers]);
  const addableMembers = useMemo(() => eligibleProjectMembers.filter(
    (member) => !memberIds.has(member.id) && (!memberQuery.trim() || member.name.toLowerCase().includes(memberQuery.trim().toLowerCase())),
  ), [eligibleProjectMembers, memberIds, memberQuery]);
  const matchingTasks = useMemo(() => {
    const query = taskQuery.trim().toLowerCase();
    return query ? detailTasks.filter((task) => [task.title, task.status, task.profiles?.name].some(
      (value) => typeof value === "string" && value.toLowerCase().includes(query),
    )) : detailTasks;
  }, [detailTasks, taskQuery]);
  const linkedClient = canBrowseClients && detailProject?.client_id ? clientNameById.get(detailProject.client_id) : undefined;
  const creatorName = teamById.get(detailProject?.created_by ?? "")?.name;
  const taskHref = "/tasks?project=" + encodeURIComponent(openProjectId ?? "");

  const formMemberIds = new Set(form.memberIds);
  const matchingFormMembers = formOpen ? eligibleProjectMembers.filter((member) =>
    !formMemberQuery.trim() || [member.name, member.email].some(
      (value) => value?.toLowerCase().includes(formMemberQuery.trim().toLowerCase()),
    ),
  ).sort((a, b) => Number(formMemberIds.has(b.id)) - Number(formMemberIds.has(a.id))) : [];

  const renderGrid = (list: Project[], offset = 0) => (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 sm:gap-4">
      {list.map((project, i) => (
        <ProjectCard
          key={project.id}
          project={project}
          managementAvailable={projectManager}
          canEdit={canEditProject}
          canDuplicate={canCreateProject}
          canDelete={canDeleteProject}
          clientName={project.client_id ? clientNameById.get(project.client_id) : undefined}
          index={offset + i}
          progress={progressMap[project.id] ?? EMPTY_PROGRESS}
          members={(project.project_members ?? []).map((m) => ({
            user_id: m.user_id,
            profiles: m.profiles ?? null,
          }))}
          onOpen={openDetail}
          onEdit={openEdit}
          onDelete={setProjectToDelete}
          onDuplicate={handleDuplicate}
          onArchive={handleArchiveToggle}
        />
      ))}
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="mb-2 text-3xl sm:text-4xl font-bold tracking-tight text-foreground">Projects</h1>
          <p className="text-lg text-muted-foreground">Find your work, then open a project’s task list or board.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManageClients && clientsReady && <Button variant="outline" className="rounded-full" onClick={() => { setClientName(""); setClientDialog(true); }}>Add client</Button>}
          {!firstProjectEmpty && newProjectButton}
        </div>
      </div>

      {!canCreateProject && <p id="project-access-note" className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
        {userRole === "Client" ? "You see projects explicitly shared with you. A manager or admin can add you to a project." : "Managers and admins create projects and manage project membership. You can work on tasks in existing projects."}
      </p>}
      <div className="flex flex-wrap items-center gap-2" aria-label="Project views">
        <Button size="sm" variant={myProjects ? "outline" : "default"} className="rounded-full" aria-pressed={!myProjects} onClick={() => setMyProjects(false)}>All projects</Button>
        <Button size="sm" variant={myProjects ? "default" : "outline"} className="rounded-full" aria-pressed={myProjects} onClick={() => setMyProjects(true)}>My projects</Button>
      </div>
      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap">
        <div className="relative max-w-xs flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search projects..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={selectClassName} aria-label="Filter by status">
          <option value="All">All Statuses</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {status === "Review" ? "In Review" : status}
            </option>
          ))}
          <option value="Archived">Archived</option>
        </select>
        {canBrowseClients && clientsReady && <select value={clientFilter} onChange={(e) => setClientFilter(e.target.value)} className={selectClassName} aria-label="Filter by client">
          <option value="">All clients</option>
          {clientRecords.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
        </select>}
        <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className={selectClassName} aria-label="Sort projects">
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest First</option>
          <option value="name-asc">Name (A-Z)</option>
          <option value="name-desc">Name (Z-A)</option>
        </select>
      </div>

      {loading ? (
        <div role="status" aria-label="Loading projects" className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 sm:gap-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-4 rounded-xl border border-border p-6">
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-6 w-3/4" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-2 w-full" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          ))}
        </div>
      ) : projectsLoadError ? (
        <div className="space-y-3 rounded-3xl border border-dashed border-border px-4 py-8 text-center">
          <p className="font-semibold" role="alert">Couldn’t load projects</p>
          <Button size="sm" variant="outline" onClick={loadProjects}>Retry</Button>
        </div>
      ) : mainProjects.length === 0 && !(showArchivedSection && statusFilter === "All") ? (
        <div className="rounded-3xl border border-dashed border-border p-12 text-center">
          <FolderOpen className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
          <h3 className="mb-2 text-lg font-medium text-foreground">{firstProjectEmpty ? "No projects yet" : "No projects match"}</h3>
          <p className="mb-4 text-sm text-muted-foreground">
            {firstProjectEmpty
              ? (canCreateProject ? "Create your first project to get started." : "Projects you can access will appear here.")
              : "Try adjusting your search or filters."}
          </p>
          {firstProjectEmpty ? newProjectButton : hasActiveFilters && (
            <Button variant="outline" className="rounded-full" onClick={clearProjectFilters}>Clear filters</Button>
          )}
        </div>
      ) : (
        statusFilter !== "Archived" && <>
          {renderGrid(mainProjects.slice(0, activeProjectLimit))}
          {mainProjects.length > activeProjectLimit && <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <span>Showing {activeProjectLimit} of {mainProjects.length} projects</span>
            <Button variant="outline" className="rounded-full" onClick={() => setActiveProjectLimit((limit) => limit + 24)}>Show more projects</Button>
          </div>}
        </>
      )}

      {!loading && !projectsLoadError && showArchivedSection && statusFilter === "All" && (
        <div className="space-y-4 pt-2">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
            <Archive className="h-5 w-5 text-muted-foreground" /> Archived
          </h2>
          {renderGrid(archivedProjects.slice(0, archivedProjectLimit), activeProjectLimit)}
        </div>
      )}
      {!loading && !projectsLoadError && statusFilter === "Archived" && archivedProjects.length > 0 && renderGrid(archivedProjects.slice(0, archivedProjectLimit))}

      {!loading && !projectsLoadError && showArchivedSection && archivedProjects.length > archivedProjectLimit && <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>Showing {archivedProjectLimit} of {archivedProjects.length} archived projects</span>
        <Button variant="outline" className="rounded-full" onClick={() => setArchivedProjectLimit((limit) => limit + 12)}>Show more archived projects</Button>
      </div>}

      <Dialog open={clientDialog} onOpenChange={(open) => { if (!savingClient) setClientDialog(open); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add a client</DialogTitle>
            <DialogDescription>Create a workspace client record, then start a linked project.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void saveClient(); }}>
            <div className="space-y-2"><Label htmlFor="client-name">Client name</Label><Input id="client-name" value={clientName} onChange={(e) => setClientName(e.target.value)} required maxLength={120} /></div>
            <div className="flex justify-end"><Button className="rounded-full" disabled={savingClient || !clientName.trim()} type="submit">Save and start project</Button></div>
          </form>
        </DialogContent>
      </Dialog>

      {/* ── Create / Edit dialog ─────────────────────────────────────────── */}
      <Dialog open={formOpen && (editingProject ? canEditProject : canCreateProject)} onOpenChange={(open) => { if (!saveInProgress.current) setFormOpen(open); }}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl font-semibold">
              {editingProject ? "Edit Project" : "Create New Project"}
            </DialogTitle>
            <DialogDescription>
              {editingProject
                ? "Update the project details and team membership."
                : "Set up a new project, assign team members, and set a due date."}
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-6 pt-2">
            <div className="col-span-2 space-y-2">
              <Label htmlFor="project-name">
                Project Name <span className="text-destructive">*</span>
              </Label>
              <Input
                id="project-name"
                value={form.name}
                onChange={(e) => { setForm({ ...form, name: e.target.value }); if (formIssue === "name") setFormIssue(null); }}
                placeholder="e.g. Website Redesign Q3"
                aria-invalid={formIssue === "name" || undefined}
                aria-describedby={formIssue === "name" ? "project-name-error" : undefined}
              />
              {formIssue === "name" && <p id="project-name-error" role="alert" className="text-sm text-destructive">Project name is required</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-status">Project Status</Label>
              <select
                id="project-status"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className={`${selectClassName} w-full`}
              >
                {STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status === "Review" ? "In Review" : status}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-priority">Priority Level</Label>
              <select
                id="project-priority"
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value })}
                className={`${selectClassName} w-full`}
              >
                {PRIORITIES.map((priority) => (
                  <option key={priority} value={priority}>
                    {priority}
                  </option>
                ))}
              </select>
            </div>

            {canManageClients && clientsReady && <div className="space-y-2">
              <Label htmlFor="project-client">Client</Label>
              <select id="project-client" value={form.clientId} onChange={(e) => setForm({ ...form, clientId: e.target.value })} className={`${selectClassName} w-full`}>
                <option value="">No client</option>
                {clientRecords.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
              </select>
            </div>}
            <div className="space-y-2">
              <Label htmlFor="project-start">Start Date</Label>
              <Input id="project-start" type="date" value={form.startDate}
                onChange={(e) => { setForm({ ...form, startDate: e.target.value }); if (formIssue === "due") setFormIssue(null); }} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="project-due">Due Date</Label>
              <Input
                id="project-due"
                type="date"
                value={form.dueDate}
                onChange={(e) => { setForm({ ...form, dueDate: e.target.value }); if (formIssue === "due") setFormIssue(null); }}
                aria-invalid={formIssue === "due" || undefined}
                aria-describedby={formIssue === "due" ? "project-due-error" : undefined}
              />
              {formIssue === "due" && <p id="project-due-error" role="alert" className="text-sm text-destructive">The due date cannot be before the start date.</p>}
            </div>

            <div className="col-span-2 space-y-2">
              <Label htmlFor="project-member-search">Assign Team Members</Label>
              <Input id="project-member-search" placeholder="Find team members by name or email" value={formMemberQuery} onChange={(e) => setFormMemberQuery(e.target.value)} />
              <p className="text-xs text-muted-foreground">{form.memberIds.length} selected{matchingFormMembers.length > 50 ? " · Showing first 50 matches" : ""}</p>
              {matchingFormMembers.length === 0 ? (
                <p className="rounded-md border border-border p-3 text-sm text-muted-foreground">
                  No eligible team members match.
                </p>
              ) : (
                <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border border-border p-2">
                  {matchingFormMembers.slice(0, 50).map((member) => (
                    <label
                      key={member.id}
                      htmlFor={`member-${member.id}`}
                      className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-muted"
                    >
                      <Checkbox
                        id={`member-${member.id}`}
                        checked={formMemberIds.has(member.id)}
                        onCheckedChange={(checked) => toggleFormMember(member.id, checked === true)}
                      />
                      <Avatar className="h-7 w-7">
                        {member.avatarUrl ? <AvatarImage src={member.avatarUrl} alt={member.name} /> : null}
                        <AvatarFallback className="bg-primary/10 text-[10px] font-semibold text-primary">
                          {initials(member.name)}
                        </AvatarFallback>
                      </Avatar>
                      <span className="flex-1 text-sm text-foreground">{member.name}</span>
                      <span className="text-xs text-muted-foreground">{member.role}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div className="col-span-2 space-y-2">
              <Label htmlFor="project-description">Project Description</Label>
              <Textarea
                id="project-description"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="min-h-[100px]"
                placeholder="Describe the project goals, scope, and deliverables..."
              />
            </div>
            {!editingProject && backendMode === "local" && <fieldset className="col-span-2 min-w-0 space-y-3 rounded-lg border border-border p-4">
              <legend className="px-1 text-sm font-semibold">Starter tasks <span className="font-normal text-muted-foreground">(optional)</span></legend>
              <p id="project-plan-help" className="text-sm text-muted-foreground">Add your first steps as real project tasks, one per line. Leave this blank to start from scratch.</p>
              <div className="flex flex-wrap gap-2">
                {projectStarterPresets.map(preset => <Button key={preset.label} variant="outline" size="sm"
                  onClick={() => setStarterTaskText(current => {
                    const { titles } = parseProjectStarterTasks(current);
                    const used = new Set(titles.map(title => title.toLowerCase()));
                    return [...titles, ...preset.tasks.filter(title => !used.has(title.toLowerCase()))].join("\n");
                  })}>
                  <Plus className="mr-1 h-3.5 w-3.5" /> {preset.label}
                </Button>)}
              </div>
              <Label htmlFor="project-starter-tasks">Starter task titles</Label>
              <Textarea id="project-starter-tasks" value={starterTaskText} rows={3} placeholder={"Confirm project goals\nSchedule kickoff"}
                aria-describedby={starterPlan.error ? "project-plan-help project-plan-error" : "project-plan-help"}
                aria-invalid={Boolean(starterPlan.error)}
                onChange={event => { setStarterTaskText(event.target.value); setSaveIssue(null); }} />
              {starterPlan.error
                ? <p id="project-plan-error" className="text-sm text-destructive">{starterPlan.error}</p>
                : <p className="text-xs text-muted-foreground">{starterPlan.titles.length} starter {starterPlan.titles.length === 1 ? "task" : "tasks"} · up to 12</p>}
            </fieldset>}
          </div>
          {saveIssue && <p role="alert" className="mt-4 text-sm text-destructive">{saveIssue}</p>}
          <div className="mt-6 flex justify-end gap-3 border-t border-border pt-4">
            <Button variant="outline" onClick={() => setFormOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={handleSaveProject} disabled={saving} className="px-8">
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {editingProject ? "Save Changes" : "Create Project"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {linkedProjectId && !loading && !detailProject && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-4 text-sm">
          <p>This project is unavailable in your current workspace or role.</p>
          <Button variant="outline" size="sm" onClick={closeDetail}>Dismiss</Button>
        </div>
      )}

      {/* ── Detail dialog ────────────────────────────────────────────────── */}
      <Dialog open={!!detailProject && !formOpen} onOpenChange={(open) => !open && closeDetail()}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-4xl overflow-y-auto rounded-2xl p-4 sm:p-6">
          {detailProject && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2 pr-8">
                  <Badge variant="outline">{detailProject.is_archived ? "Archived" : detailProject.status || "Planning"}</Badge>
                  <Badge variant="outline">{detailProject.priority || "Normal"} priority</Badge>
                </div>
                <DialogTitle className="text-left text-2xl font-semibold [overflow-wrap:anywhere]">{detailProject.name}</DialogTitle>
                <DialogDescription className="text-left">
                  {linkedClient ? "Client project · " + linkedClient : detailProject.client_id ? "Client project" : "Internal project"}
                </DialogDescription>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button variant="outline" size="sm" asChild>
                    <Link to={`/projects/${encodeURIComponent(detailProject.id)}`}>Open project workspace</Link>
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => {
                    const link = appUrl(`/projects/${encodeURIComponent(detailProject.id)}`);
                    void copyToClipboard(link).then(() => toast.success("Project link copied. Workspace permissions still apply."),
                      () => toast.error("Couldn’t copy the project link."));
                  }}><Link2 aria-hidden /> Copy project link</Button>
                </div>
              </DialogHeader>

              <Tabs key={openProjectId} defaultValue="overview" className="pt-2">
                <TabsList className="grid h-auto w-full grid-cols-3 sm:inline-grid sm:w-auto">
                  <TabsTrigger value="overview">Overview</TabsTrigger>
                  <TabsTrigger value="tasks">Tasks</TabsTrigger>
                  <TabsTrigger value="members">Members</TabsTrigger>
                </TabsList>

                <TabsContent value="overview" className="space-y-6 pt-4">
                  <section aria-labelledby="project-brief" className="rounded-xl border border-border bg-muted/30 p-4">
                    <h4 id="project-brief" className="mb-2 text-sm font-semibold text-foreground">Project brief</h4>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                      {detailProject.description || "No project brief has been added yet."}
                    </p>
                    <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-3 text-sm sm:grid-cols-4">
                      <div><dt className="text-xs text-muted-foreground">Created by</dt><dd className="mt-1 font-medium">{creatorName || "Not available"}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Created</dt><dd className="mt-1 font-medium">{formatDate(detailProject.created_at)}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Start date</dt><dd className="mt-1 font-medium">{formatDate(detailProject.start_date)}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Last updated</dt><dd className="mt-1 font-medium">{formatDate(detailProject.updated_at)}</dd></div>
                    </dl>
                    {canEditProject && (
                      <Button variant="outline" size="sm" className="mt-4" onClick={() => openEdit(detailProject)}>
                        <Pencil className="mr-2 h-4 w-4" aria-hidden="true" /> Edit project
                      </Button>
                    )}
                  </section>
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                    <div className="rounded-lg border border-border p-3">
                      <p className="text-xs text-muted-foreground">Status</p>
                      <p className="mt-1 text-sm font-medium text-foreground">
                        {detailProject.is_archived ? "Archived" : detailProject.status || "Planning"}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border p-3">
                      <p className="text-xs text-muted-foreground">Priority</p>
                      <p className="mt-1 text-sm font-medium text-foreground">{detailProject.priority || "Normal"}</p>
                    </div>
                    <div className="rounded-lg border border-border p-3">
                      <p className="flex items-center gap-1 text-xs text-muted-foreground">
                        <CalendarDays className="h-3 w-3" /> Due date
                      </p>
                      <p className="mt-1 text-sm font-medium text-foreground">{formatDate(detailProject.due_date)}</p>
                    </div>
                    <div className="rounded-lg border border-border p-3">
                      <p className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Users className="h-3 w-3" /> Members
                      </p>
                      <p className="mt-1 text-sm font-medium text-foreground">{detailLoading ? "…" : (detailMembers.length || detailProject.project_members?.length || 0)}</p>
                    </div>
                  </div>
                  <div>
                    <div className="mb-2 flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Progress</span>
                      <span className="font-medium text-foreground">{detailProgress.percent}%</span>
                    </div>
                    <Progress aria-label={`${detailProject.name} progress`} value={detailProgress.percent} className="h-2" />
                    <p className="mt-2 text-xs text-muted-foreground">
                      {detailProgress.done} of {detailProgress.total} tasks done
                      {!detailLoading && !taskLoadError && taskCounts.overdue > 0 && <span className="ml-2 font-medium text-destructive">· {taskCounts.overdue} overdue</span>}
                    </p>
                  </div>
                  <div>
                    <h4 className="mb-2 text-sm font-medium text-foreground">Tasks by status</h4>
                    {detailLoading ? (
                      <Skeleton className="h-16 w-full" />
                    ) : taskLoadError ? (
                      <p className="text-sm text-muted-foreground">Task status could not be loaded. Open the Tasks tab to retry.</p>
                    ) : taskCounts.byStatus.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No tasks in this project yet.</p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {taskCounts.byStatus.map(([status, count]) => (
                          <Badge key={status} variant="secondary" className="gap-1.5">
                            {isDoneStatus(status) ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Circle className="h-3.5 w-3.5" />
                            )}
                            {status}: {count}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                </TabsContent>

                <TabsContent value="tasks" className="space-y-4 pt-4">
                  <div className="flex flex-wrap gap-2">
                    {allowed.tasks && !detailProject.is_archived && (
                      <Button asChild size="sm">
                        <Link to={taskHref + "&new=1&from=project"}><Plus aria-hidden /> New task</Link>
                      </Button>
                    )}
                    <Button asChild variant="outline" size="sm">
                      <Link to={taskHref}>
                        <ListTodo className="mr-2 h-4 w-4" /> Open in Tasks
                      </Link>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSelectedProjectId(detailProject.id);
                        navigate(`/kanban?project=${encodeURIComponent(detailProject.id)}`);
                      }}
                    >
                      <KanbanSquare className="mr-2 h-4 w-4" /> Open Kanban Board
                    </Button>
                  </div>
                  <Input
                    aria-label="Search this project's tasks"
                    placeholder="Find a task by title, status or assignee"
                    value={taskQuery}
                    onChange={(event) => { setTaskQuery(event.target.value); setTaskLimit(15); }}
                  />
                  {detailLoading ? (
                    <div className="space-y-2">
                      {[0, 1, 2].map((i) => (
                        <Skeleton key={i} className="h-12 w-full" />
                      ))}
                    </div>
                  ) : taskLoadError ? (
                    <div className="space-y-2"><p role="status" className="text-sm text-destructive">Project tasks could not be loaded.</p>
                      <Button size="sm" variant="outline" onClick={() => detailKey && openProjectId && loadDetail(openProjectId, detailKey)}>Retry</Button>
                    </div>
                  ) : matchingTasks.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{taskQuery.trim() ? "No tasks match your search." : "No tasks in this project yet."}</p>
                  ) : (
                    <ul className="divide-y divide-border rounded-lg border border-border">
                      {matchingTasks.slice(0, taskLimit).map((task) => (
                        <li key={task.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2 gap-y-1 px-3 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto_auto_auto] sm:items-center">
                          {isDoneStatus(task.status) ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                          ) : (
                            <Circle className="h-4 w-4 shrink-0 text-muted-foreground" />
                          )}
                          <Link to={taskHref + "&task=" + encodeURIComponent(task.id)} className="rounded-sm text-sm font-medium text-foreground hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring [overflow-wrap:anywhere]">{task.title}</Link>
                          <div className="col-start-2 flex flex-wrap gap-1 sm:col-start-auto">
                            <Badge variant="outline">{task.status || "To Do"}</Badge>
                            {task.priority && <Badge variant="secondary">{task.priority}</Badge>}
                          </div>
                          <span className="col-start-2 flex items-center gap-1.5 text-xs text-muted-foreground sm:col-start-auto">
                            <Avatar className="h-5 w-5">
                              {task.profiles?.avatar_url ? (
                                <AvatarImage src={task.profiles.avatar_url} alt={task.profiles?.name ?? "Assignee"} />
                              ) : null}
                              <AvatarFallback className="bg-primary/10 text-[8px] font-semibold text-primary">
                                {initials(task.profiles?.name)}
                              </AvatarFallback>
                            </Avatar>
                            {task.profiles?.name || "Unassigned"}
                          </span>
                          <span className="col-start-2 flex items-center gap-1 text-xs text-muted-foreground sm:col-start-auto">
                            <Clock className="h-3.5 w-3.5" />
                            {task.due_date ? formatDate(task.due_date) : "No date"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {matchingTasks.length > taskLimit && (
                    <Button variant="outline" size="sm" onClick={() => setTaskLimit((count) => count + 15)}>Show more project tasks</Button>
                  )}
                </TabsContent>

                <TabsContent value="members" className="space-y-4 pt-4">
                  {projectManager && <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                    <Input
                      aria-label="Find a member to add"
                      placeholder="Find a team member"
                      className="sm:max-w-[210px]"
                      value={memberQuery}
                      onChange={(event) => { setMemberQuery(event.target.value); setMemberToAdd(""); }}
                    />
                    <Select value={memberToAdd} onValueChange={setMemberToAdd} disabled={!projectManager}>
                      <SelectTrigger className="sm:max-w-xs">
                        <SelectValue placeholder="Select a team member" />
                      </SelectTrigger>
                      <SelectContent>
                        {addableMembers.length === 0 ? (
                          <SelectItem value="__none" disabled>
                            No eligible members match
                          </SelectItem>
                        ) : (
                          addableMembers.slice(0, 50).map((member) => (
                            <SelectItem key={member.id} value={member.id}>
                              {member.name}
                            </SelectItem>
                          ))
                        )}
                      </SelectContent>
                    </Select>
                    <Button onClick={handleAddDetailMember} disabled={!projectManager || !memberToAdd || memberBusy} className="gap-2">
                      {memberBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                      Add Member
                    </Button>
                    {addableMembers.length > 50 && <p className="w-full text-xs text-muted-foreground">Showing 50 eligible members. Search by name to find someone else.</p>}
                  </div>}
                  {detailLoading ? (
                    <div className="space-y-2">
                      {[0, 1].map((i) => (
                        <Skeleton key={i} className="h-12 w-full" />
                      ))}
                    </div>
                  ) : detailMembers.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No members on this project yet.</p>
                  ) : (
                    <ul className="divide-y divide-border rounded-lg border border-border">
                      {detailMembers.slice(0, memberLimit).map((row) => {
                        const teamMember = teamById.get(row.user_id);
                        const name = row.profiles?.name || teamMember?.name || "Unknown member";
                        const avatarUrl = row.profiles?.avatar_url || teamMember?.avatarUrl;
                        return (
                          <li key={row.id ?? row.user_id} className="flex items-center gap-3 px-4 py-3">
                            <Avatar className="h-8 w-8">
                              {avatarUrl ? <AvatarImage src={avatarUrl} alt={name} /> : null}
                              <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">
                                {initials(name)}
                              </AvatarFallback>
                            </Avatar>
                            <span className="flex-1 text-sm font-medium text-foreground">{name}</span>
                            {teamMember?.role && (
                              <span className="text-xs text-muted-foreground">{teamMember.role}</span>
                            )}
                            {projectManager && <Button
                              variant="ghost"
                              size="icon"
                              disabled={memberBusy} onClick={() => handleRemoveDetailMember(row)}
                              aria-label={`Remove ${name} from project`}
                            >
                              <X className="h-4 w-4" />
                            </Button>}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {detailMembers.length > memberLimit && (
                    <Button variant="outline" size="sm" onClick={() => setMemberLimit((count) => count + 15)}>Show more project members</Button>
                  )}
                </TabsContent>
              </Tabs>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Delete confirmation ──────────────────────────────────────────── */}
      <AlertDialog open={!!projectToDelete} onOpenChange={(open) => !open && setProjectToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <Trash2 className="h-5 w-5 text-destructive" /> Delete Project
            </AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete "{projectToDelete?.name}"? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                handleDelete();
              }}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

