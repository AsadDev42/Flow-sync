import { canManageProjects, isProjectVisible } from "@/lib/projectVisibility";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Archive,
  CalendarDays,
  CheckCircle2,
  Circle,
  Clock,
  FolderOpen,
  KanbanSquare,
  ListTodo,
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
import { db } from "@/lib/db";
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
  dueDate: string;
  memberIds: string[];
}

const EMPTY_FORM: ProjectFormState = {
  clientId: "",
  name: "",
  description: "",
  status: "Planning",
  priority: "Normal",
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
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not set";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

const selectClassName =
  "flex h-10 rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export default function Projects() {
  const navigate = useNavigate();
  const { activeWorkspace, teamMembers, userProfile, userRole, setSelectedProjectId } = useWorkspace();
  const workspaceId = activeWorkspace?.id;
  const projectManager = canManageProjects(userRole);
  const canManageClients = projectManager;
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

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [sortBy, setSortBy] = useState("newest");

  // Create / edit dialog
  const [formOpen, setFormOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [form, setForm] = useState<ProjectFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  // Delete confirmation
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Detail dialog
  const [detailProject, setDetailProject] = useState<Project | null>(null);
  const [detailTasks, setDetailTasks] = useState<any[]>([]);
  const [detailMembers, setDetailMembers] = useState<ProjectMemberRow[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [memberToAdd, setMemberToAdd] = useState("");
  const [memberBusy, setMemberBusy] = useState(false);

  const loadProjects = useCallback(async () => {
    if (!workspaceId) {
      setProjects([]);
      setProgressMap({});
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await db.projects.list(workspaceId);
      setProjects(((data as Project[]) ?? []).filter((project) => isProjectVisible(userRole, userProfile?.id, project)));
    } catch (e: any) {
      console.error("Error fetching projects:", e);
      toast.error(`Failed to load projects: ${e?.message || "Unknown error"}`);
      setProjects([]);
    }
    try {
      if (typeof projectsRepo.progress === "function") {
        const progress = await projectsRepo.progress(workspaceId);
        setProgressMap(progress ?? {});
      }
    } catch (e: any) {
      console.error("Error fetching project progress:", e);
      toast.error(`Failed to load project progress: ${e?.message || "Unknown error"}`);
    } finally {
      setLoading(false);
    }
  }, [workspaceId, userRole, userProfile?.id]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const refreshProjectMembers = useCallback(
    async (projectId: string) => {
      if (typeof projectsRepo.members?.list !== "function") return;
      const rows = await projectsRepo.members.list(projectId);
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
      setDetailProject((prev) =>
        prev && prev.id === projectId
          ? {
              ...prev,
              project_members: (rows ?? []).map((row) => ({
                user_id: row.user_id,
                profiles: row.profiles ?? undefined,
              })) as Project["project_members"],
            }
          : prev,
      );
    },
    [],
  );

  const loadDetail = useCallback(
    async (project: Project) => {
      setDetailLoading(true);
      setDetailTasks([]);
      setDetailMembers((project.project_members as ProjectMemberRow[]) ?? []);
      try {
        const tasks = await db.tasks.list(project.id);
        setDetailTasks(tasks ?? []);
      } catch (e: any) {
        console.error("Error fetching project tasks:", e);
        toast.error(`Failed to load tasks: ${e?.message || "Unknown error"}`);
      }
      try {
        await refreshProjectMembers(project.id);
      } catch (e: any) {
        console.error("Error fetching project members:", e);
        toast.error(`Failed to load members: ${e?.message || "Unknown error"}`);
      } finally {
        setDetailLoading(false);
      }
    },
    [refreshProjectMembers],
  );

  const openDetail = (project: Project) => {
    setDetailProject(project);
    setMemberToAdd("");
    loadDetail(project);
  };

  // ── Create / edit ─────────────────────────────────────────────────────────

  const openCreate = (clientId = clientFilter) => {
    if (!projectManager) return;
    setEditingProject(null);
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
      openCreate(created.id);
      toast.success("Client added. Your new project form is ready.");
    } catch {
      toast.error("Could not add the client. Please try again.");
    } finally {
      setSavingClient(false);
    }
  };

  const openEdit = (project: Project) => {
    if (!projectManager) return;
    setEditingProject(project);
    setForm({
      clientId: project.client_id ?? "",
      name: project.name ?? "",
      description: project.description ?? "",
      status: project.status ?? "Planning",
      priority: project.priority ?? "Normal",
      dueDate: project.due_date ? project.due_date.slice(0, 10) : "",
      memberIds: (project.project_members ?? []).map((m) => m.user_id),
    });
    setFormOpen(true);
  };

  const toggleFormMember = (userId: string, checked: boolean) => {
    setForm((prev) => ({
      ...prev,
      memberIds: checked
        ? [...prev.memberIds, userId]
        : prev.memberIds.filter((id) => id !== userId),
    }));
  };

  const handleSaveProject = async () => {
    if (!projectManager) return;
    if (!workspaceId) {
      toast.error("No active workspace");
      return;
    }
    if (!form.name.trim()) {
      toast.error("Project name is required");
      return;
    }
    const eligibleIds = new Set(eligibleProjectMembers.map((member) => member.id));
    const memberIds = form.memberIds.filter((memberId) => eligibleIds.has(memberId));
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        status: form.status,
        priority: form.priority,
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
        toast.success("Project updated");
      } else {
        const { data: { user } } = await db.client.auth.getUser();
        if (!user) throw new Error("Not authenticated");
        const created = (await db.projects.create({
          ...payload,
          workspace_id: workspaceId,
          created_by: user.id,
        })) as Project;
        if (!created?.id) throw new Error("Project was not returned by the server");
        // Add the selected members against the REAL returned project id.
        for (const userId of memberIds) {
          await projectsRepo.members.add(created.id, userId, workspaceId);
        }
        toast.success("Project created");
      }
      setFormOpen(false);
      setEditingProject(null);
      setForm(EMPTY_FORM);
      await loadProjects();
    } catch (e: any) {
      console.error("Error saving project:", e);
      toast.error(`Failed to ${editingProject ? "update" : "create"} project: ${e?.message || "Unknown error"}`);
    } finally {
      setSaving(false);
    }
  };

  // ── Duplicate / archive / delete ──────────────────────────────────────────

  const handleDuplicate = async (project: Project) => {
    if (!projectManager) return;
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
    if (!projectManager) return;
    const archived = project.is_archived === true;
    try {
      const updated = await db.projects.update(project.id, { is_archived: !archived });
      setProjects((prev) => prev.map((p) => (p.id === project.id ? { ...p, ...updated } : p)));
      if (detailProject?.id === project.id) {
        setDetailProject((prev) => (prev ? { ...prev, ...updated } : prev));
      }
      toast.success(archived ? "Project unarchived" : "Project archived");
    } catch (e: any) {
      console.error("Error archiving project:", e);
      toast.error(`Failed to ${archived ? "unarchive" : "archive"} project: ${e?.message || "Unknown error"}`);
    }
  };

  const handleDelete = async () => {
    if (!projectManager || !projectToDelete) return;
    setDeleting(true);
    try {
      await db.projects.delete(projectToDelete.id);
      setProjects((prev) => prev.filter((p) => p.id !== projectToDelete.id));
      if (detailProject?.id === projectToDelete.id) setDetailProject(null);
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
      await refreshProjectMembers(detailProject.id);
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
      await refreshProjectMembers(detailProject.id);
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

  const detailProgress: ProjectProgress = detailProject
    ? progressMap[detailProject.id] ??
      (detailTasks.length > 0
        ? {
            total: detailTasks.length,
            done: detailTasks.filter((t) => isDoneStatus(t.status)).length,
            percent: Math.round(
              (detailTasks.filter((t) => isDoneStatus(t.status)).length / detailTasks.length) * 100,
            ),
          }
        : EMPTY_PROGRESS)
    : EMPTY_PROGRESS;

  const detailStatusCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const task of detailTasks) {
      const key = task.status || "To Do";
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [detailTasks]);

  const addableMembers = teamMembers.filter(
    (member) => member.status !== "Suspended" && member.status !== "Pending" && !detailMembers.some((row) => row.user_id === member.id),
  );

  const renderGrid = (list: Project[], offset = 0) => (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 sm:gap-4">
      {list.map((project, i) => (
        <ProjectCard
          key={project.id}
          project={project}
          managementAvailable={projectManager}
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
          <Button onClick={() => openCreate()} disabled={!projectManager} className="gap-2 rounded-full" aria-describedby={projectManager ? undefined : "project-access-note"}>
            <Plus className="h-4 w-4" /> New Project
          </Button>
        </div>
      </div>

      {!projectManager && <p id="project-access-note" className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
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
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 sm:gap-4">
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
      ) : mainProjects.length === 0 && !(showArchivedSection && statusFilter === "All") ? (
        <div className="rounded-3xl border border-dashed border-border p-12 text-center">
          <FolderOpen className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
          <h3 className="mb-2 text-lg font-medium text-foreground">No Projects Found</h3>
          <p className="mb-4 text-sm text-muted-foreground">
            {projects.length === 0
              ? "Create your first project to get started."
              : "Try adjusting your search or filters."}
          </p>
          <Button onClick={() => openCreate()} disabled={!projectManager}>Create Project</Button>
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

      {showArchivedSection && statusFilter === "All" && (
        <div className="space-y-4 pt-2">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
            <Archive className="h-5 w-5 text-muted-foreground" /> Archived
          </h2>
          {renderGrid(archivedProjects.slice(0, archivedProjectLimit), activeProjectLimit)}
        </div>
      )}
      {statusFilter === "Archived" && archivedProjects.length > 0 && renderGrid(archivedProjects.slice(0, archivedProjectLimit))}

      {showArchivedSection && archivedProjects.length > archivedProjectLimit && <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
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
      <Dialog open={formOpen && projectManager} onOpenChange={setFormOpen}>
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
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Website Redesign Q3"
              />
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
              <Label htmlFor="project-due">Due Date</Label>
              <Input
                id="project-due"
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
              />
            </div>

            <div className="col-span-2 space-y-2">
              <Label>Assign Team Members</Label>
              {teamMembers.length === 0 ? (
                <p className="rounded-md border border-border p-3 text-sm text-muted-foreground">
                  No team members in this workspace yet.
                </p>
              ) : (
                <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border border-border p-2">
                  {eligibleProjectMembers.map((member) => (
                    <label
                      key={member.id}
                      htmlFor={`member-${member.id}`}
                      className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-muted"
                    >
                      <Checkbox
                        id={`member-${member.id}`}
                        checked={form.memberIds.includes(member.id)}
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
          </div>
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

      {/* ── Detail dialog ────────────────────────────────────────────────── */}
      <Dialog open={!!detailProject} onOpenChange={(open) => !open && setDetailProject(null)}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          {detailProject && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2 pr-8">
                  <Badge variant="outline">{detailProject.is_archived ? "Archived" : detailProject.status || "Planning"}</Badge>
                  <Badge variant="outline">{detailProject.priority || "Normal"} priority</Badge>
                </div>
                <DialogTitle className="text-2xl font-semibold">{detailProject.name}</DialogTitle>
                <DialogDescription>
                  Created {formatDate(detailProject.created_at)} · Due {formatDate(detailProject.due_date)}
                </DialogDescription>
              </DialogHeader>

              <Tabs defaultValue="overview" className="pt-2">
                <TabsList>
                  <TabsTrigger value="overview">Overview</TabsTrigger>
                  <TabsTrigger value="tasks">Tasks</TabsTrigger>
                  <TabsTrigger value="members">Members</TabsTrigger>
                </TabsList>

                <TabsContent value="overview" className="space-y-6 pt-4">
                  <div>
                    <h4 className="mb-2 text-sm font-medium text-foreground">Description</h4>
                    <p className="text-sm text-muted-foreground">
                      {detailProject.description || "No description provided for this project."}
                    </p>
                  </div>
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
                      <p className="mt-1 text-sm font-medium text-foreground">{detailMembers.length}</p>
                    </div>
                  </div>
                  <div>
                    <div className="mb-2 flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Progress</span>
                      <span className="font-medium text-foreground">{detailProgress.percent}%</span>
                    </div>
                    <Progress value={detailProgress.percent} className="h-2" />
                    <p className="mt-2 text-xs text-muted-foreground">
                      {detailProgress.done} of {detailProgress.total} tasks done
                    </p>
                  </div>
                  <div>
                    <h4 className="mb-2 text-sm font-medium text-foreground">Tasks by status</h4>
                    {detailLoading ? (
                      <Skeleton className="h-16 w-full" />
                    ) : detailStatusCounts.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No tasks in this project yet.</p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {detailStatusCounts.map(([status, count]) => (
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
                    <Button asChild variant="outline" size="sm">
                      <Link to={`/tasks?project=${encodeURIComponent(detailProject.id)}`}>
                        <ListTodo className="mr-2 h-4 w-4" /> Open in Tasks
                      </Link>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSelectedProjectId(detailProject.id);
                        setDetailProject(null);
                        navigate(`/kanban?project=${encodeURIComponent(detailProject.id)}`);
                      }}
                    >
                      <KanbanSquare className="mr-2 h-4 w-4" /> Open Kanban Board
                    </Button>
                  </div>
                  {detailLoading ? (
                    <div className="space-y-2">
                      {[0, 1, 2].map((i) => (
                        <Skeleton key={i} className="h-12 w-full" />
                      ))}
                    </div>
                  ) : detailTasks.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No tasks in this project yet.</p>
                  ) : (
                    <ul className="divide-y divide-border rounded-lg border border-border">
                      {detailTasks.map((task) => (
                        <li key={task.id} className="flex items-center gap-3 px-4 py-3">
                          {isDoneStatus(task.status) ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                          ) : (
                            <Circle className="h-4 w-4 shrink-0 text-muted-foreground" />
                          )}
                          <span className="flex-1 truncate text-sm font-medium text-foreground">{task.title}</span>
                          <Badge variant="outline">{task.status || "To Do"}</Badge>
                          {task.priority && <Badge variant="secondary">{task.priority}</Badge>}
                          <span className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex">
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
                          <span className="hidden items-center gap-1 text-xs text-muted-foreground md:flex">
                            <Clock className="h-3.5 w-3.5" />
                            {task.due_date ? formatDate(task.due_date) : "No date"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </TabsContent>

                <TabsContent value="members" className="space-y-4 pt-4">
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Select value={memberToAdd} onValueChange={setMemberToAdd} disabled={!projectManager}>
                      <SelectTrigger className="sm:max-w-xs">
                        <SelectValue placeholder="Select a team member" />
                      </SelectTrigger>
                      <SelectContent>
                        {addableMembers.length === 0 ? (
                          <SelectItem value="__none" disabled>
                            All team members are already on this project
                          </SelectItem>
                        ) : (
                          addableMembers.map((member) => (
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
                  </div>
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
                      {detailMembers.map((row) => {
                        const teamMember = teamMembers.find((m) => m.id === row.user_id);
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
                            <Button
                              variant="ghost"
                              size="icon"
                              disabled={!projectManager || memberBusy} onClick={() => handleRemoveDetailMember(row)}
                              aria-label={`Remove ${name} from project`}
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          </li>
                        );
                      })}
                    </ul>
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
