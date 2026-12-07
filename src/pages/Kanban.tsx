import { backendMode } from "@/lib/backend";
import { dependencyStorageKey, parseTaskDependencies } from "@/lib/taskDependencies";
import { TASK_STAGES, taskStage } from "@/lib/taskWorkflow";
import { localDateKey, matchesTaskDueFilter, taskDateLocal, taskDueFilters, type TaskDueFilter } from "@/lib/taskStatus";
import { taskAccess } from "@/lib/taskAccess";
import { isProjectVisible } from "@/lib/projectVisibility";
import { Link, useSearchParams } from "react-router-dom";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Filter,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { db } from "@/lib/db";
import { TaskDetailSheet } from "@/components/TaskDetailSheet";
import KanbanCard, { type KanbanTask } from "@/components/kanban/KanbanCard";

// Backend contract (Phase 4b) — implemented in src/lib/db.ts in parallel.
// Accessed through casts so this file compiles whether or not the backend
// worker's additions have landed yet in this checkout.
const kanbanColumnsApi = () => (db as any).kanbanColumns as {
  list: (projectId: string) => Promise<any[]>;
  ensureDefaults: (projectId: string, workspaceId: string) => Promise<any[]>;
  create: (data: any) => Promise<any>;
  update: (id: string, data: any) => Promise<any>;
  delete: (id: string) => Promise<void>;
};
const tasksMove = (id: string, data: { column_id: string; status: string; position: number }) =>
  (db.tasks as any).move(id, data) as Promise<any>;

type Column = {
  id: string;
  name: string;
  status_key: string;
  position: number;
  project_id?: string;
  workspace_id?: string;
  [key: string]: any;
};

type View = "board" | "list" | "calendar" | "timeline";

function normalizeColumn(c: any): Column {
  return {
    ...c,
    name: c.name ?? c.title ?? "Untitled",
    status_key: c.status_key ?? c.name ?? c.title ?? "",
    position: c.position ?? 0,
  };
}

function resolveColumnId(task: KanbanTask, columns: Column[]): string | null {
  if (columns.length === 0) return null;
  if (task.column_id && columns.some((c) => c.id === task.column_id)) return task.column_id;
  const byStatus = columns.find((c) => c.status_key === task.status);
  if (byStatus) return byStatus.id;
  // Invariant: never silently drop — fall back to the first column.
  return columns[0].id;
}

function SortableCard({
  task,
  assigneeName,
  assigneeAvatar,
  isDone,
  movable,
  onClick,
  onDuplicate,
  onDelete,
}: {
  task: KanbanTask;
  assigneeName?: string;
  assigneeAvatar?: string;
  isDone?: boolean;
  movable: boolean;
  onClick: (t: KanbanTask) => void;
  onDuplicate?: (t: KanbanTask) => void;
  onDelete?: (t: KanbanTask) => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: task.id, disabled: { draggable: !movable } });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}>
      <KanbanCard
        task={task}
        assigneeName={assigneeName}
        assigneeAvatar={assigneeAvatar}
        isDone={isDone}
        onClick={onClick}
        onDuplicate={onDuplicate}
        onDelete={onDelete}
        isDragging={isDragging}
        dragHandleProps={movable ? { ...attributes, ...listeners } : undefined}
        dragHandleRef={setActivatorNodeRef}
      />
    </div>
  );
}

function ColumnBody({ columnId, children }: { columnId: string; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `column:${columnId}` });
  return (
    <div
      ref={setNodeRef}
      className={`flex-1 space-y-3 overflow-y-auto pr-1 rounded-xl transition-colors ${isOver ? "bg-primary/5" : ""}`}
    >
      {children}
    </div>
  );
}

export default function Kanban() {
  const { activeWorkspace, selectedProjectId, setSelectedProjectId, teamMembers, userProfile, userRole, rolePermissions } = useWorkspace();
  const cardAccess = taskAccess(userRole, rolePermissions[userRole]);
  const workspaceId = activeWorkspace?.id;
  const [params, setParams] = useSearchParams();
  const linkedProjectId = params.get("project");

  const [projects, setProjects] = useState<any[]>([]);
  const [projectId, setProjectId] = useState<string | null>(null);
  const boardKey = `${workspaceId ?? ""}:${projectId ?? ""}`;
  const currentBoard = useRef(boardKey);
  currentBoard.current = boardKey;
  const [columns, setColumns] = useState<Column[]>([]);
  const [tasks, setTasks] = useState<KanbanTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [boardLoadError, setBoardLoadError] = useState(false);
  const [creatingTask, setCreatingTask] = useState(false);
  const [view, setView] = useState<View>("board");
  const boardScrollRef = useRef<HTMLDivElement>(null);
  const laneRefs = useRef(new Map<string, HTMLDivElement>());

  function jumpToLane(columnId: string) {
    const scroller = boardScrollRef.current;
    const lane = laneRefs.current.get(columnId);
    if (!scroller || !lane) return;
    scroller.scrollIntoView({ block: "nearest", inline: "nearest" });
    const left = lane.getBoundingClientRect().left - scroller.getBoundingClientRect().left;
    scroller.scrollTo({ left: scroller.scrollLeft + left, behavior: "auto" });
    lane.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (boardScrollRef.current) boardScrollRef.current.scrollLeft = 0;
  }, [boardKey]);

  const [search, setSearch] = useState("");
  const [filterPriority, setFilterPriority] = useState<string>("all");
  const [filterAssignee, setFilterAssignee] = useState<string>("all");
  const [filterDue, setFilterDue] = useState<TaskDueFilter>("all");
  const [filterTag, setFilterTag] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const criteriaCount = Number(filterPriority !== "all") + Number(filterAssignee !== "all") + Number(filterDue !== "all") + Number(Boolean(filterTag));
  const hasBoardFilters = Boolean(search.trim()) || criteriaCount > 0;
  const resetCriteria = () => {
    setFilterPriority("all");
    setFilterAssignee("all");
    setFilterDue("all");
    setFilterTag("");
  };
  const clearBoardFilters = () => {
    setSearch("");
    resetCriteria();
  };

  const [selectedTask, setSelectedTask] = useState<KanbanTask | null>(null);
  const [taskToDelete, setTaskToDelete] = useState<KanbanTask | null>(null);
  const [activeDragTask, setActiveDragTask] = useState<KanbanTask | null>(null);
  const dragOrigin = useRef<{ key: string; tasks: KanbanTask[] } | null>(null);

  // Create-task dialog
  const [createOpen, setCreateOpen] = useState(false);
  const boardTaskSubmitting = useRef(false);
  const boardTaskSaved = useRef(false);
  const createBoard = useRef("");
  const [createColumnId, setCreateColumnId] = useState<string | null>(null);
  const [newTask, setNewTask] = useState({ title: "", description: "", priority: "Medium", assignee_id: "", due_date: "", tags: "" });

  // Column dialogs
  const [addColumnOpen, setAddColumnOpen] = useState(false);
  const [newColumnName, setNewColumnName] = useState("");
  const [renameColumn, setRenameColumn] = useState<Column | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [columnToDelete, setColumnToDelete] = useState<Column | null>(null);

  const [calendarMonth, setCalendarMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // ── Projects ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!workspaceId) return;
    let stale = false;
    db.projects
      .list(workspaceId)
      .then((data: any[]) => {
        if (stale) return;
        const list = (data || []).filter((item) => isProjectVisible(userRole, userProfile?.id, item));
        setProjects(list);
        const chosen = [linkedProjectId, selectedProjectId].find((id) => id && list.some((p) => p.id === id));
        setProjectId(chosen || list[0]?.id || null);
      })
      .catch((e: any) => { if (!stale) toast.error(e?.message || "Failed to load projects"); });
    return () => { stale = true; };
  }, [workspaceId, linkedProjectId, selectedProjectId, userRole, userProfile?.id]);

  // ── Board load — keyed on projectId so changing project refetches ─────────
  const loadBoard = useCallback(async () => {
    setBoardLoadError(false);
    if (!workspaceId || !projectId) {
      setColumns([]);
      setTasks([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      let cols = (await kanbanColumnsApi().list(projectId)) || [];
      if (!cols || cols.length === 0) {
        cols = (await kanbanColumnsApi().ensureDefaults(projectId, workspaceId)) || [];
        if (!cols || cols.length === 0) {
          cols = (await kanbanColumnsApi().list(projectId)) || [];
        }
      }
      const normalized = (cols as any[]).map(normalizeColumn).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
      if (currentBoard.current !== boardKey) return;
      const data = (await db.tasks.list(projectId)) || [];
      const normalizedTasks = (data as any[]).map((t) => ({
        ...t,
        tags: Array.isArray(t.tags) ? t.tags : [],
        position: t.position ?? 0,
      })) as KanbanTask[];
      normalizedTasks.sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
      if (currentBoard.current !== boardKey) return;
      setColumns(normalized);
      setTasks(normalizedTasks);
    } catch {
      if (currentBoard.current !== boardKey) return;
      setBoardLoadError(true);
      setColumns([]);
      setTasks([]);
    } finally {
      if (currentBoard.current === boardKey) setLoading(false);
    }
  }, [workspaceId, projectId, boardKey]);

  useEffect(() => {
    loadBoard();
  }, [loadBoard]);

  const reloadTasks = useCallback(async () => {
    if (!projectId) return;
    try {
      const data = (await db.tasks.list(projectId)) || [];
      const normalizedTasks = (data as any[]).map((t) => ({
        ...t,
        tags: Array.isArray(t.tags) ? t.tags : [],
        position: t.position ?? 0,
      })) as KanbanTask[];
      normalizedTasks.sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
      if (currentBoard.current !== boardKey) return;
      setTasks(normalizedTasks);
      // Also refresh columns in case the sheet renamed/moved via status.
      try {
        const cols = (await kanbanColumnsApi().list(projectId)) || [];
        if (currentBoard.current === boardKey && cols.length) setColumns(cols.map(normalizeColumn).sort((a: Column, b: Column) => (a.position ?? 0) - (b.position ?? 0)));
      } catch { /* columns refresh is best-effort */ }
    } catch (e: any) {
      if (currentBoard.current === boardKey) toast.error(e?.message || "Failed to reload tasks");
    }
  }, [projectId, boardKey]);

  // ── Grouping / filtering ──────────────────────────────────────────────────
  const assigneeFor = useCallback(
    (task: KanbanTask) => {
      const member = teamMembers?.find((m: any) => m.id === task.assignee_id);
      return {
        name: member?.name || task.profiles?.name || undefined,
        avatar: member?.avatarUrl || task.profiles?.avatar_url || undefined,
      };
    },
    [teamMembers]
  );

  const boardTags = useMemo(() => {
    const labels = new Map<string, string>();
    for (const task of tasks) {
      for (const tag of task.tags ?? []) {
        const label = typeof tag === "string" ? tag.trim() : "";
        if (label && !labels.has(label.toLowerCase())) labels.set(label.toLowerCase(), label);
      }
    }
    return [...labels].sort((a, b) => a[1].localeCompare(b[1]));
  }, [tasks]);

  useEffect(() => {
    // A tag only belongs in the filter for a project where it was found.
    setFilterTag("");
  }, [boardKey]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = new Date();
    return tasks.filter((t) => {
      if (q && ![t.title, t.description, ...(t.tags ?? [])].some((value) => typeof value === "string" && value.toLowerCase().includes(q))) return false;
      if (filterPriority !== "all" && t.priority !== filterPriority) return false;
      if (filterAssignee !== "all" && (filterAssignee === "unassigned" ? !!t.assignee_id : t.assignee_id !== filterAssignee)) return false;
      if (filterTag && !t.tags?.some((tag) => typeof tag === "string" && tag.trim().toLowerCase() === filterTag)) return false;
      return matchesTaskDueFilter(t, filterDue, now);
    });
  }, [tasks, search, filterPriority, filterAssignee, filterTag, filterDue]);

  const tasksByColumn = useMemo(() => {
    const map = new Map<string, KanbanTask[]>();
    for (const col of columns) map.set(col.id, []);
    for (const t of filteredTasks) {
      const colId = resolveColumnId(t, columns);
      if (colId && map.has(colId)) map.get(colId)!.push(t);
    }
    for (const list of map.values()) list.sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    return map;
  }, [filteredTasks, columns]);

  const allFilteredGrouped = useMemo(() => {
    // For list/calendar/timeline: use filtered tasks with resolved column name.
    return filteredTasks.map((t) => {
      const colId = resolveColumnId(t, columns);
      const col = columns.find((c) => c.id === colId);
      return { task: t, column: col, columnId: colId };
    });
  }, [filteredTasks, columns]);

  const selectedProject = projects.find((p) => p.id === projectId);
  const canCreateOnBoard = cardAccess.create && selectedProject && !selectedProject.is_archived
    && selectedProject.workspace_id === workspaceId && !loading && !boardLoadError;
  const defaultCreateColumn = columns.find((column) => taskStage(column.status_key) === "To Do") ?? columns[0];

  useEffect(() => {
    setCreateOpen(false);
  }, [boardKey]);

  // ── Drag & drop ───────────────────────────────────────────────────────────
  const findColumnForTask = (taskId: string, fromTasks: KanbanTask[]) => {
    const t = fromTasks.find((x) => x.id === taskId);
    if (!t) return null;
    return resolveColumnId(t, columns);
  };

  const findOverColumn = (overId: string): string | null => {
    if (overId.startsWith("column:")) return overId.slice("column:".length);
    if (columns.some((c) => c.id === overId)) return overId;
    const t = tasks.find((x) => x.id === overId);
    if (t) return resolveColumnId(t, columns);
    return null;
  };

  const handleDragStart = (event: DragStartEvent) => {
    if (!cardAccess.edit) return;
    const t = tasks.find((x) => x.id === String(event.active.id));
    if (!t) return;
    dragOrigin.current = { key: boardKey, tasks };
    setActiveDragTask(t);
  };

  const handleDragCancel = () => {
    const origin = dragOrigin.current;
    dragOrigin.current = null;
    setActiveDragTask(null);
    if (origin?.key === currentBoard.current) setTasks(origin.tasks);
  };

  const handleDragOver = (event: DragOverEvent) => {
    if (!cardAccess.edit || dragOrigin.current?.key !== currentBoard.current) return;
    const { active, over } = event;
    if (!over) return;
    const activeId = String(active.id);
    const overColumnId = findOverColumn(String(over.id));
    if (!overColumnId) return;
    setTasks((prev) => {
      const currentCol = (() => {
        const t = prev.find((x) => x.id === activeId);
        return t ? resolveColumnId(t, columns) : null;
      })();
      if (!currentCol || currentCol === overColumnId) return prev;
      const overTaskId = String(over.id);
      const targetList = prev
        .filter((x) => resolveColumnId(x, columns) === overColumnId)
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
      let insertIndex = targetList.length;
      if (targetList.some((x) => x.id === overTaskId)) {
        insertIndex = targetList.findIndex((x) => x.id === overTaskId);
      }
      const moving = prev.find((x) => x.id === activeId);
      if (!moving) return prev;
      const targetCol = columns.find((c) => c.id === overColumnId)!;
      const without = prev.filter((x) => x.id !== activeId);
      // Rebuild ordering: assign the moving task a fractional position between neighbours for local state;
      // exact renumbering happens on drag end.
      const updatedMoving: KanbanTask = { ...moving, column_id: overColumnId, status: targetCol.status_key };
      // Insert into the global list near the target tasks
      const globalTargetIndices = without
        .map((x, i) => (resolveColumnId(x, columns) === overColumnId ? i : -1))
        .filter((i) => i >= 0);
      let insertAt: number;
      if (globalTargetIndices.length === 0) insertAt = without.length;
      else if (insertIndex >= targetList.length) insertAt = globalTargetIndices[globalTargetIndices.length - 1] + 1;
      else insertAt = globalTargetIndices[insertIndex];
      const next = [...without];
      next.splice(insertAt, 0, updatedMoving);
      return next;
    });
  };

  const persistPositions = async (snapshot: KanbanTask[], next: KanbanTask[], affectedColumnIds: string[]) => {
    const beforeById = new Map(snapshot.map((t) => [t.id, t]));
    const jobs: Promise<any>[] = [];
    const nextPositions = new Map<string, number>();
    const affected = new Set(affectedColumnIds);
    const countByColumn = new Map<string, number>();
    const statusByColumn = new Map(columns.map((column) => [column.id, column.status_key]));
    for (const task of next) {
      const colId = resolveColumnId(task, columns);
      if (!colId || !affected.has(colId)) continue;
      const status = statusByColumn.get(colId);
      if (status == null) continue;
      // `next` is already ordered by appearance, including filtered-out tasks.
      const position = countByColumn.get(colId) ?? 0;
      countByColumn.set(colId, position + 1);
      nextPositions.set(task.id, position);
      const before = beforeById.get(task.id);
      if (!before || resolveColumnId(before, columns) !== colId || before.status !== status || (before.position ?? 0) !== position) {
        const placement = { column_id: colId, status, position };
        jobs.push(
          typeof (db.tasks as any).move === "function"
            ? tasksMove(task.id, placement)
            : db.tasks.update(task.id, placement)
        );
      }
    }
    await Promise.all(jobs);
    if (currentBoard.current !== boardKey) return;
    setTasks((previous) => previous.map((task) => {
      const position = nextPositions.get(task.id);
      return position == null || task.position === position ? task : { ...task, position };
    }));
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    const origin = dragOrigin.current;
    if (!over || !cardAccess.edit) {
      handleDragCancel();
      return;
    }
    dragOrigin.current = null;
    setActiveDragTask(null);
    if (!origin || origin.key !== currentBoard.current) return;
    const activeId = String(active.id);
    const snapshot = origin.tasks;

    // Determine source before drag-over and target from the final drop.
    const sourceColId = findColumnForTask(activeId, snapshot);
    const targetColId = findOverColumn(String(over.id)) || findColumnForTask(activeId, tasks);
    if (!sourceColId || !targetColId) {
      setTasks(snapshot);
      return;
    }

    // Build next state: within-column reorder if same column, otherwise dragOver already moved it.
    let next = [...tasks];
    if (sourceColId === targetColId) {
      const colTaskIds = next
        .filter((t) => resolveColumnId(t, columns) === sourceColId)
        .map((t) => t.id);
      const oldIndex = colTaskIds.indexOf(activeId);
      const overId = String(over.id);
      const newIndex = colTaskIds.indexOf(overId);
      if (oldIndex >= 0 && newIndex >= 0 && oldIndex !== newIndex) {
        const reorderedIds = arrayMove(colTaskIds, oldIndex, newIndex);
        const orderMap = new Map(reorderedIds.map((id, i) => [id, i]));
        next = next
          .map((t) => (resolveColumnId(t, columns) === sourceColId ? { ...t, position: orderMap.get(t.id) ?? t.position } : t))
          .sort((a, b) => {
            const ca = resolveColumnId(a, columns);
            const cb = resolveColumnId(b, columns);
            if (ca === sourceColId && cb === sourceColId) return (a.position ?? 0) - (b.position ?? 0);
            return 0;
          });
        setTasks(next);
      } else {
        setTasks(snapshot);
        return;
      }
    } else {
      // Drag-over usually puts the card in place; if the final collision changes before
      // React paints it, append the same card to that final column instead.
      const column = columns.find((item) => item.id === targetColId);
      const activeTask = next.find((item) => item.id === activeId);
      if (!column || !activeTask) {
        setTasks(snapshot);
        return;
      }
      const previousTask = snapshot.find((item) => item.id === activeId);
      const fromStage = taskStage(previousTask?.status);
      const toStage = taskStage(column.status_key);
      if (backendMode === "local" && toStage && TASK_STAGES.indexOf(toStage) > (fromStage ? TASK_STAGES.indexOf(fromStage) : -1) && workspaceId && projectId) {
        try {
          const saved = parseTaskDependencies(localStorage.getItem(dependencyStorageKey(workspaceId, projectId)));
          const scoped = new Map(snapshot.filter((item) => item.workspace_id === workspaceId && item.project_id === projectId && !item.is_archived).map((item) => [item.id, item]));
          if (saved.some((edge) => edge.taskId === activeId && scoped.has(edge.waitsForId) && taskStage(scoped.get(edge.waitsForId)?.status) !== "Done")) {
            setTasks(snapshot);
            toast.error("Finish open dependencies before moving this task forward.");
            return;
          }
        } catch {
          setTasks(snapshot);
          toast.error("Could not check saved dependencies. Try again.");
          return;
        }
      }
      if (resolveColumnId(activeTask, columns) !== targetColId) {
        next = [...next.filter((item) => item.id !== activeId), { ...activeTask, column_id: targetColId, status: column.status_key }];
      }
      setTasks(next);
      const affected = [sourceColId, targetColId];
      try {
        await persistPositions(snapshot, next, affected);
      } catch (e: any) {
        if (currentBoard.current === boardKey) setTasks(snapshot);
        toast.error(e?.message || "Failed to move task");
      }
      return;
    }

    try {
      await persistPositions(snapshot, next, [sourceColId]);
    } catch (e: any) {
      if (currentBoard.current === boardKey) setTasks(snapshot);
      toast.error(e?.message || "Failed to move task");
    }
  };

  // ── Task create / duplicate / delete ─────────────────────────────────────
  const openCreate = (columnId: string, dueDate?: string) => {
    if (!canCreateOnBoard || boardTaskSubmitting.current) return;
    boardTaskSaved.current = false;
    createBoard.current = boardKey;
    setCreateColumnId(columnId);
    const eligibleAssignee = teamMembers.some((member) => member.id === filterAssignee
      && !member.inviteId && member.status !== "Suspended" && member.status !== "Pending");
    setNewTask({
      title: "", description: "", priority: filterPriority === "all" ? "Medium" : filterPriority,
      assignee_id: eligibleAssignee ? filterAssignee : "",
      due_date: dueDate ?? (filterDue === "today" ? localDateKey(new Date()) : ""),
      tags: boardTags.find(([id]) => id === filterTag)?.[1] ?? "",
    });
    setCreateOpen(true);
  };

  const handleCreateTask = async () => {
    if (boardTaskSubmitting.current || boardTaskSaved.current || !canCreateOnBoard || createBoard.current !== boardKey) return;
    if (!newTask.title.trim()) return toast.error("Task title is required");
    if (!projectId || !workspaceId) return toast.error("Select a project first");
    const col = columns.find((c) => c.id === createColumnId);
    if (!col) return toast.error("Select a stage for this task");
    const endPosition = tasks.reduce((next, task) => resolveColumnId(task, columns) === col.id
      ? Math.max(next, (task.position ?? 0) + 1) : next, 0);
    const tags = newTask.tags.split(",").map((s) => s.trim()).filter(Boolean);
    boardTaskSubmitting.current = true;
    setCreatingTask(true);
    try {
      const created = await db.tasks.create({
        title: newTask.title.trim(),
        description: newTask.description || null,
        priority: newTask.priority,
        assignee_id: newTask.assignee_id || null,
        due_date: newTask.due_date || null,
        project_id: projectId,
        workspace_id: workspaceId,
        column_id: col.id,
        status: col.status_key,
        tags,
        position: endPosition,
      });
      // A fast local write can finish before the original Enter event's
      // native submit fires. Keep this form instance closed to another save.
      boardTaskSaved.current = true;
      if (currentBoard.current !== boardKey) return;
      const row = Array.isArray(created) ? created[0] : created;
      if (row) setTasks((prev) => [...prev, { ...row, tags: Array.isArray(row.tags) ? row.tags : tags }]);
      else await reloadTasks();
      setCreateOpen(false);
      toast.success("Task created");
    } catch (e: any) {
      toast.error(e?.message || "Failed to create task");
    } finally {
      boardTaskSubmitting.current = false;
      setCreatingTask(false);
    }
  };

  const handleDuplicate = async (task: KanbanTask) => {
    if (!canCreateOnBoard) return;
    const colId = resolveColumnId(task, columns);
    const col = columns.find((c) => c.id === colId);
    if (!col || !projectId) return;
    const endPosition = tasks.filter((t) => resolveColumnId(t, columns) === col.id).length;
    try {
      const created = await db.tasks.create({
        title: `${task.title} (Copy)`,
        description: task.description || null,
        priority: task.priority || "Medium",
        assignee_id: task.assignee_id || null,
        due_date: task.due_date || null,
        project_id: projectId,
        workspace_id: workspaceId,
        column_id: col.id,
        status: col.status_key,
        tags: Array.isArray(task.tags) ? [...task.tags] : [],
        position: endPosition,
      });
      const row = Array.isArray(created) ? created[0] : created;
      if (row) setTasks((prev) => [...prev, { ...row, tags: Array.isArray(row.tags) ? row.tags : task.tags || [] }]);
      toast.success("Task duplicated");
    } catch (e: any) {
      toast.error(e?.message || "Failed to duplicate task");
    }
  };

  const handleDeleteTask = async () => {
    if (!taskToDelete || !cardAccess.remove) return;
    try {
      await db.tasks.delete(taskToDelete.id);
      setTasks((prev) => prev.filter((t) => t.id !== taskToDelete.id));
      if (selectedTask?.id === taskToDelete.id) setSelectedTask(null);
      setTaskToDelete(null);
      toast.success("Task deleted");
    } catch (e: any) {
      toast.error(e?.message || "Failed to delete task");
    }
  };

  // ── Column CRUD ───────────────────────────────────────────────────────────
  const handleAddColumn = async () => {
    if (!cardAccess.columns) return;
    const name = newColumnName.trim();
    if (!name) return toast.error("Column name is required");
    if (!projectId || !workspaceId) return;
    try {
      const created = await kanbanColumnsApi().create({
        name,
        status_key: name,
        position: columns.length,
        project_id: projectId,
        workspace_id: workspaceId,
      });
      const row = Array.isArray(created) ? created[0] : created;
      if (row) setColumns((prev) => [...prev, normalizeColumn(row)]);
      else await loadBoard();
      setNewColumnName("");
      setAddColumnOpen(false);
      toast.success("Column added");
    } catch (e: any) {
      toast.error(e?.message || "Failed to add column");
    }
  };

  const handleRenameColumn = async () => {
    if (!renameColumn || !cardAccess.columns) return;
    const name = renameValue.trim();
    if (!name) return toast.error("Column name is required");
    const col = renameColumn;
    try {
      // A display name is independent from the status used by the Review queue.
      await kanbanColumnsApi().update(col.id, { name });
      setColumns((prev) => prev.map((c) => (c.id === col.id ? { ...c, name } : c)));
      setRenameColumn(null);
      toast.success("Column renamed");
    } catch (e: any) {
      toast.error(e?.message || "Failed to rename column");
    }
  };

  const handleDeleteColumn = async () => {
    if (!cardAccess.columns) return;
    if (!columnToDelete) return;
    if (columns.length <= 1) {
      toast.error("Cannot delete the last column");
      setColumnToDelete(null);
      return;
    }
    const col = columnToDelete;
    const remaining = columns.filter((c) => c.id !== col.id).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    const target = remaining[0];
    const snapshotCols = columns;
    const snapshotTasks = tasks;
    try {
      const moving = tasks.filter((t) => resolveColumnId(t, columns) === col.id);
      const targetCount = tasks.filter((t) => resolveColumnId(t, columns) === target.id).length;
      for (let i = 0; i < moving.length; i++) {
        const t = moving[i];
        const payload = { column_id: target.id, status: target.status_key, position: targetCount + i };
        if (typeof (db.tasks as any).move === "function") await tasksMove(t.id, payload);
        else await db.tasks.update(t.id, payload as any);
      }
      await kanbanColumnsApi().delete(col.id);
      setTasks((prev) =>
        prev.map((t) =>
          resolveColumnId(t, snapshotCols) === col.id
            ? { ...t, column_id: target.id, status: target.status_key, position: targetCount + moving.findIndex((m) => m.id === t.id) }
            : t
        )
      );
      setColumns(remaining);
      setColumnToDelete(null);
      toast.success("Column deleted — tasks moved to " + target.name);
    } catch (e: any) {
      setColumns(snapshotCols);
      setTasks(snapshotTasks);
      toast.error(e?.message || "Failed to delete column");
    }
  };

  // ── Detail sheet handlers ─────────────────────────────────────────────────
  const sheetMembers = useMemo(
    () =>
      (teamMembers || []).map((m: any) => ({
        profile_id: m.id,
        profiles: { name: m.name, email: m.email, avatar_url: m.avatarUrl },
      })),
    [teamMembers]
  );

  const handleSheetClose = () => {
    setSelectedTask(null);
    // The sheet writes status/fields directly; reload once so board, list,
    // calendar and timeline all reflect moves made inside the sheet.
    reloadTasks();
  };

  // ── Calendar helpers ──────────────────────────────────────────────────────
  const calendarCells = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: (Date | null)[] = [];
    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [calendarMonth]);

  const tasksOnDate = (date: Date) => {
    const key = localDateKey(date);
    return filteredTasks.filter((t) => t.due_date && localDateKey(taskDateLocal(t.due_date)) === key);
  };

  // ── Timeline groups ───────────────────────────────────────────────────────
  const timelineGroups = useMemo(() => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const day = now.getDay();
    const endOfThisWeek = new Date(now);
    endOfThisWeek.setDate(now.getDate() + (7 - day));
    const endOfNextWeek = new Date(endOfThisWeek);
    endOfNextWeek.setDate(endOfThisWeek.getDate() + 7);
    const groups: { label: string; items: typeof allFilteredGrouped }[] = [
      { label: "Overdue", items: [] },
      { label: "This week", items: [] },
      { label: "Next week", items: [] },
      { label: "Later", items: [] },
      { label: "No date", items: [] },
    ];
    for (const item of allFilteredGrouped) {
      if (!item.task.due_date) groups[4].items.push(item);
      else {
        const due = taskDateLocal(item.task.due_date);
        due.setHours(0, 0, 0, 0);
        if (due < now) groups[0].items.push(item);
        else if (due < endOfThisWeek) groups[1].items.push(item);
        else if (due < endOfNextWeek) groups[2].items.push(item);
        else groups[3].items.push(item);
      }
    }
    return groups;
  }, [allFilteredGrouped]);

  const viewButton = (v: View, label: string) => (
    <button
      key={v}
      aria-pressed={view === v}
      onClick={() => setView(v)}
      className={`min-w-0 px-1.5 py-2 text-xs sm:px-3 sm:text-sm rounded-md transition-colors ${view === v ? "bg-accent text-accent-foreground font-semibold" : "text-muted-foreground hover:text-foreground"}`}
    >
      {label}
    </button>
  );

  const noMatches = hasBoardFilters && filteredTasks.length === 0;
  const boardReady = !loading && !boardLoadError && Boolean(projectId);

  return (
    <div className="flex min-w-0 flex-col gap-3 lg:h-[calc(100dvh-6rem)] lg:gap-4">
      {/* Header */}
      <div className="flex flex-col justify-between gap-2 lg:flex-row lg:items-center lg:gap-4">
        <div>
          <h1 className="text-2xl font-bold leading-tight tracking-tight text-foreground [overflow-wrap:anywhere] sm:text-3xl">
            {selectedProject ? `${selectedProject.name} Tasks` : "Task Board"}
          </h1>
          <p className="text-sm text-muted-foreground">Move work through each stage of this project.</p>
          {projectId && <Button size="sm" variant="ghost" asChild className="mt-1 rounded-full"><Link to={`/tasks?project=${encodeURIComponent(projectId)}`}>View task list</Link></Button>}
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <select
            value={projectId || ""}
            onChange={(e) => {
              const id = e.target.value || null;
              setProjectId(id);
              setSelectedProjectId(id);
              setParams(id ? { project: id } : {});
            }}
            className="h-10 min-w-0 max-w-full truncate rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-label="Select project"
          >
            {projects.length === 0 && <option value="">No projects</option>}
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <div role="group" aria-label="Board views" className="grid w-full min-w-0 grid-cols-4 items-center rounded-lg border border-border/50 bg-muted/35 p-1 min-[480px]:w-auto">
            {viewButton("board", "Board")}
            {viewButton("list", "List")}
            {viewButton("calendar", "Calendar")}
            {viewButton("timeline", "Timeline")}
          </div>
        </div>
      </div>

      {/* Search + filters */}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <div className="relative min-w-[min(8rem,100%)] flex-1 sm:max-w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input aria-label="Search board tasks" placeholder="Search tasks..." className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Button aria-expanded={showFilters} aria-controls="board-filter-options" variant={showFilters || criteriaCount > 0 ? "default" : "outline"} onClick={() => setShowFilters((s) => !s)}>
          <Filter className="w-4 h-4 mr-2" /> Filter{criteriaCount > 0 && <span className="ml-1">({criteriaCount})</span>}
        </Button>
        <div id="board-filter-options" className={showFilters ? "order-last grid w-full min-w-0 grid-cols-2 gap-2 sm:flex sm:flex-wrap" : "hidden"}>
            <select
              value={filterPriority}
              onChange={(e) => setFilterPriority(e.target.value)}
              className="h-10 min-w-0 max-w-full truncate rounded-lg border border-input bg-background px-2 text-sm sm:px-3"
              aria-label="Filter by priority"
            >
              <option value="all">All priorities</option>
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
              <option value="Urgent">Urgent</option>
            </select>
            <select
              value={filterAssignee}
              onChange={(e) => setFilterAssignee(e.target.value)}
              className="h-10 min-w-0 max-w-full truncate rounded-lg border border-input bg-background px-2 text-sm sm:px-3"
              aria-label="Filter by assignee"
            >
              <option value="all">All assignees</option>
              <option value="unassigned">Unassigned</option>
              {(teamMembers || []).map((m: any) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
            <select aria-label="Filter board by due date" value={filterDue}
              onChange={(event) => setFilterDue(event.target.value as TaskDueFilter)}
              className="h-10 min-w-0 max-w-full truncate rounded-lg border border-input bg-background px-2 text-sm sm:px-3">
              {taskDueFilters.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <select aria-label="Filter board by tag" value={filterTag} onChange={(event) => setFilterTag(event.target.value)}
              className="h-10 min-w-0 max-w-full truncate rounded-lg border border-input bg-background px-2 text-sm sm:px-3">
              <option value="">All tags</option>
              {boardTags.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              {filterTag && !boardTags.some(([id]) => id === filterTag) && <option value={filterTag}>{filterTag} (no tasks)</option>}
            </select>
            {criteriaCount > 0 && <Button variant="ghost" size="sm" onClick={resetCriteria}>Clear filters</Button>}
        </div>
        {cardAccess.create && view !== "board" && <Button onClick={() => defaultCreateColumn && openCreate(defaultCreateColumn.id)} disabled={!canCreateOnBoard || !defaultCreateColumn}>
          <Plus aria-hidden className="w-4 h-4 mr-2" /> New task
        </Button>}
        {cardAccess.columns && <Button variant="outline" onClick={() => setAddColumnOpen(true)} disabled={!projectId || loading || boardLoadError}>
          <Plus className="w-4 h-4 mr-2" /> Add Column
        </Button>}
      </div>

      {(!boardReady || noMatches) && (
        <div className="rounded-2xl border border-dashed border-border px-4 py-8 text-center">
          {loading ? <p role="status" className="text-sm text-muted-foreground">Loading board…</p>
            : boardLoadError ? (
              <>
                <p role="alert" className="font-semibold">Couldn’t load the board</p>
                <Button variant="outline" size="sm" className="mt-3" onClick={loadBoard}>Retry</Button>
              </>
            ) : !projectId ? (
              <p role="status" className="text-sm text-muted-foreground">Create or select a project to see its board.</p>
            ) : (
              <>
                <p role="status" className="font-semibold">No matching tasks</p>
                <p className="mt-1 text-sm text-muted-foreground">Try a different search or clear your filters to see this project’s tasks.</p>
                <Button variant="outline" size="sm" className="mt-3" onClick={clearBoardFilters}>Clear search and filters</Button>
              </>
            )}
        </div>
      )}

      {/* BOARD */}
      {view === "board" && boardReady && columns.length > 1 && (
        <div role="group" aria-label="Jump to board stage" className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span aria-hidden className="pr-1 text-xs font-medium text-muted-foreground">Jump to</span>
          {columns.map((column) => (
            <Button
              key={column.id}
              type="button"
              variant="outline"
              size="sm"
              className="h-8 max-w-full rounded-full px-2.5 text-xs"
              title={column.name}
              aria-label={`Jump to ${column.name}`}
              onClick={() => jumpToLane(column.id)}
            >
              <span className="truncate">{column.name}</span>
            </Button>
          ))}
        </div>
      )}
      {view === "board" && boardReady && (
        <div ref={boardScrollRef} role="region" aria-label="Board stages" tabIndex={0}
          className="min-h-56 min-w-0 flex-1 overflow-x-auto overscroll-x-contain pb-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
            <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={handleDragStart} onDragOver={handleDragOver} onDragEnd={handleDragEnd} onDragCancel={handleDragCancel}>
              <div className="flex h-full min-w-max items-start gap-3 sm:gap-4">
                {columns.map((column) => {
                  const colTasks = tasksByColumn.get(column.id) || [];
                  const isDoneCol = /done|complete/i.test(column.status_key);
                  return (
                    <div
                      key={column.id}
                      ref={(lane) => { if (lane) laneRefs.current.set(column.id, lane); else laneRefs.current.delete(column.id); }}
                      role="region"
                      tabIndex={-1}
                      aria-label={`Stage: ${column.name}`}
                      className="flex max-h-[min(65dvh,38rem)] w-[min(20rem,calc(100vw-2rem))] shrink-0 flex-col rounded-2xl border border-border/60 bg-muted/45 p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:p-4 lg:max-h-full"
                    >
                      <div className="mb-2.5 flex items-center justify-between gap-2 px-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <h3 className="truncate text-sm font-semibold text-foreground" title={column.name}>{column.name}</h3>
                          <Badge variant="secondary" className="bg-background text-muted-foreground border border-border">{colTasks.length}</Badge>
                        </div>
                        {(cardAccess.columns || canCreateOnBoard) && <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" aria-label={`Actions for ${column.name}`} className="h-8 w-8 text-muted-foreground hover:text-foreground">
                              <MoreHorizontal className="w-4 h-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {canCreateOnBoard && <DropdownMenuItem onClick={() => openCreate(column.id)}>
                              <Plus className="w-4 h-4 mr-2" /> Add card
                            </DropdownMenuItem>}
                            {cardAccess.columns && <>
                            <DropdownMenuItem onClick={() => { setRenameColumn(column); setRenameValue(column.name); }}>
                              <Pencil className="w-4 h-4 mr-2" /> Rename column
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              className="text-destructive"
                              disabled={columns.length <= 1}
                              onClick={() => setColumnToDelete(column)}
                            >
                              <Trash className="w-4 h-4 mr-2" /> Delete column
                            </DropdownMenuItem>
                            </>}
                          </DropdownMenuContent>
                        </DropdownMenu>}
                      </div>
                      <SortableContext items={colTasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
                        <ColumnBody columnId={column.id}>
                          {colTasks.map((task) => {
                            const a = assigneeFor(task);
                            return (
                              <SortableCard
                                key={task.id}
                                task={task}
                                assigneeName={a.name}
                                assigneeAvatar={a.avatar}
                                isDone={isDoneCol}
                                movable={cardAccess.edit}
                                onClick={(t) => setSelectedTask(t)}
                                onDuplicate={canCreateOnBoard ? handleDuplicate : undefined}
                                onDelete={cardAccess.remove ? (t) => setTaskToDelete(t) : undefined}
                              />
                            );
                          })}
                          {canCreateOnBoard && <Button
                            variant="ghost"
                            onClick={() => openCreate(column.id)}
                            className="w-full text-muted-foreground hover:text-foreground border border-dashed border-border/60 h-11 rounded-2xl"
                          >
                            <Plus className="w-4 h-4 mr-2" /> Add Card
                          </Button>}
                        </ColumnBody>
                      </SortableContext>
                    </div>
                  );
                })}
              </div>
              <DragOverlay>
                {activeDragTask ? (
                  <div aria-hidden="true">
                    <KanbanCard
                      task={activeDragTask}
                      assigneeName={assigneeFor(activeDragTask).name}
                      assigneeAvatar={assigneeFor(activeDragTask).avatar}
                    />
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>
        </div>
      )}

      {/* LIST */}
      {view === "list" && boardReady && !noMatches && (
        <div className="flex min-h-48 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border/50 bg-card">
          <div className="p-4 border-b border-border/50 flex items-center justify-between bg-muted/20">
            <h3 className="font-semibold text-foreground">All Tasks</h3>
            <span className="text-sm text-muted-foreground">{allFilteredGrouped.length} tasks</span>
          </div>
          <div className="flex-1 overflow-y-auto">
            {allFilteredGrouped.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground">No tasks found.</div>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-muted/30 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Title</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Priority</th>
                    <th className="px-4 py-3 font-medium">Assignee</th>
                    <th className="px-4 py-3 font-medium">Due date</th>
                    <th className="px-4 py-3 font-medium">Tags</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {allFilteredGrouped.map(({ task, column }) => {
                    const a = assigneeFor(task);
                    return (
                      <tr key={task.id} onClick={() => setSelectedTask(task)} className="hover:bg-muted/30 cursor-pointer">
                        <td className="px-4 py-3 font-medium text-foreground">
                          <button type="button" className="rounded text-left hover:underline focus-visible:ring-2 focus-visible:ring-primary" onClick={(event) => { event.stopPropagation(); setSelectedTask(task); }}>{task.title}</button>
                        </td>
                        <td className="px-4 py-3"><Badge variant="outline">{column?.name || task.status}</Badge></td>
                        <td className="px-4 py-3 text-muted-foreground">{task.priority}</td>
                        <td className="px-4 py-3 text-muted-foreground">{a.name || "Unassigned"}</td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {task.due_date ? taskDateLocal(task.due_date).toLocaleDateString() : "—"}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {(task.tags || []).map((tag) => (
                              <Badge key={tag} variant="secondary" className="text-[10px]">{tag}</Badge>
                            ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* CALENDAR */}
      {view === "calendar" && boardReady && !noMatches && (
        <div className="flex-1 bg-card border border-border/50 rounded-2xl p-5 overflow-y-auto">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-foreground">
              {calendarMonth.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
            </h3>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon" aria-label="Previous month" onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1))}>
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <Button variant="outline" size="sm" onClick={() => { const d = new Date(); setCalendarMonth(new Date(d.getFullYear(), d.getMonth(), 1)); }}>Today</Button>
              <Button variant="outline" size="icon" aria-label="Next month" onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1))}>
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-px bg-border/50 rounded-xl overflow-hidden border border-border/50">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div key={d} className="bg-muted/40 px-0.5 py-2 text-center text-xs font-semibold text-muted-foreground sm:px-2">{d}</div>
            ))}
            {calendarCells.map((date, i) => {
              const dayTasks = date ? tasksOnDate(date) : [];
              const isToday = date && date.toDateString() === new Date().toDateString();
              return (
                <div key={i} data-board-day={date ? localDateKey(date) : undefined} className={`bg-background min-w-0 min-h-[96px] p-1.5 ${!date ? "bg-muted/20" : ""}`}>
                  {date && (
                    <>
                      {canCreateOnBoard && defaultCreateColumn ? (
                        <button type="button"
                          aria-label={`Add task due ${date.toLocaleDateString(undefined, { dateStyle: "long" })}`}
                          title="Add a task on this date"
                          onClick={() => openCreate(defaultCreateColumn.id, localDateKey(date))}
                          className={`mb-1 flex h-7 w-full items-center justify-center gap-1 rounded-md text-xs font-medium hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:justify-start sm:px-1 ${isToday ? "bg-primary/10 text-primary" : "text-foreground"}`}>
                          {date.getDate()}<Plus aria-hidden className="hidden size-3 lg:block" />
                        </button>
                      ) : <div className={`mb-1 flex h-7 items-center justify-center text-xs font-medium sm:justify-start sm:px-1 ${isToday ? "text-primary" : "text-muted-foreground"}`}>{date.getDate()}</div>}
                      <div className="space-y-1">
                        {dayTasks.slice(0, 3).map((t) => (
                          <button
                            key={t.id}
                            onClick={() => setSelectedTask(t)}
                            className="w-full text-left text-[11px] leading-tight px-1.5 py-1 rounded-md bg-primary/10 text-foreground hover:bg-primary/20 truncate"
                          >
                            {t.title}
                          </button>
                        ))}
                        {dayTasks.length > 3 && <details>
                          <summary className="cursor-pointer text-[10px] text-muted-foreground px-1">+{dayTasks.length - 3} more</summary>
                          <ul className="mt-1 space-y-1">
                            {dayTasks.slice(3).map((t) => <li key={t.id}>
                              <button type="button" onClick={() => setSelectedTask(t)} className="w-full text-left text-[11px] leading-tight px-1.5 py-1 rounded-md bg-primary/10 text-foreground hover:bg-primary/20 truncate">{t.title}</button>
                            </li>)}
                          </ul>
                        </details>}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground mt-3 flex items-center gap-1">
            <CalendarIcon className="w-3.5 h-3.5 shrink-0" />
            {canCreateOnBoard && defaultCreateColumn ? "Choose a date to add a task, or choose a task to open it." : "Tasks are placed on their due date. Choose a task to open it."}
          </p>
        </div>
      )}

      {/* TIMELINE */}
      {view === "timeline" && boardReady && !noMatches && (
        <div className="flex-1 overflow-y-auto space-y-4 pb-4">
          {timelineGroups.map((group) => (
            <div key={group.label} className="bg-card border border-border/50 rounded-2xl overflow-hidden">
              <div className="px-4 py-3 bg-muted/20 border-b border-border/50 flex items-center justify-between">
                <h3 className={`font-semibold text-sm ${group.label === "Overdue" ? "text-red-700 dark:text-red-300" : "text-foreground"}`}>{group.label}</h3>
                <Badge variant="secondary">{group.items.length}</Badge>
              </div>
              {group.items.length === 0 ? (
                <p className="px-4 py-3 text-sm text-muted-foreground">No tasks.</p>
              ) : (
                <div className="divide-y divide-border/50">
                  {group.items.map(({ task, column }) => (
                    <button key={task.id} onClick={() => setSelectedTask(task)} className="w-full text-left px-4 py-3 hover:bg-muted/30 flex items-center justify-between gap-4">
                      <span className="min-w-0">
                        <span className="block font-medium text-foreground truncate">{task.title}</span>
                        <span className="block text-xs text-muted-foreground">{column?.name || task.status} · {task.priority}</span>
                      </span>
                      <span className="text-xs text-muted-foreground shrink-0">
                        {task.due_date ? taskDateLocal(task.due_date).toLocaleDateString() : "No date"}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Create task dialog */}
      <Dialog open={createOpen} onOpenChange={(open) => { if (!boardTaskSubmitting.current) setCreateOpen(open); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader><DialogTitle>Create Task</DialogTitle><DialogDescription>Add a task to this project board.</DialogDescription></DialogHeader>
          <form className="space-y-4 pt-2" onSubmit={(event) => { event.preventDefault(); void handleCreateTask(); }}>
            <div className="space-y-2">
              <Label htmlFor="board-task-title">Title *</Label>
              <Input required id="board-task-title" value={newTask.title} onChange={(e) => setNewTask({ ...newTask, title: e.target.value })} placeholder="Task title" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="board-task-description">Description</Label>
              <Textarea id="board-task-description" value={newTask.description} onChange={(e) => setNewTask({ ...newTask, description: e.target.value })} placeholder="Optional description" />
            </div>
            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="board-task-stage">Stage</Label>
                <select id="board-task-stage" value={createColumnId ?? ""} onChange={(event) => setCreateColumnId(event.target.value)}
                  className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm">
                  {columns.map((column) => <option key={column.id} value={column.id}>{column.name}</option>)}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="board-task-priority">Priority</Label>
                <select id="board-task-priority" value={newTask.priority} onChange={(e) => setNewTask({ ...newTask, priority: e.target.value })} className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm">
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                  <option value="Urgent">Urgent</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="board-task-assignee_id">Assignee</Label>
                <select id="board-task-assignee_id" value={newTask.assignee_id} onChange={(e) => setNewTask({ ...newTask, assignee_id: e.target.value })} className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm">
                  <option value="">Unassigned</option>
                  {teamMembers.filter((member) => !member.inviteId && member.status !== "Suspended" && member.status !== "Pending")
                    .map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="board-task-due_date">Due date</Label>
                <Input id="board-task-due_date" type="date" value={newTask.due_date} onChange={(e) => setNewTask({ ...newTask, due_date: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="board-task-tags">Tags (comma separated)</Label>
                <Input id="board-task-tags" value={newTask.tags} onChange={(e) => setNewTask({ ...newTask, tags: e.target.value })} placeholder="design, urgent" />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)} disabled={creatingTask}>Cancel</Button>
              <Button type="submit" disabled={creatingTask}>{creatingTask ? "Creating…" : "Create Task"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add column dialog */}
      <Dialog open={addColumnOpen} onOpenChange={setAddColumnOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add Column</DialogTitle></DialogHeader>
          <div className="space-y-2 pt-2">
            <Label>Column name</Label>
            <Input value={newColumnName} onChange={(e) => setNewColumnName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && handleAddColumn()} placeholder="e.g. Blocked" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddColumnOpen(false)}>Cancel</Button>
            <Button onClick={handleAddColumn}>Add Column</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rename column dialog */}
      <Dialog open={!!renameColumn} onOpenChange={(open) => !open && setRenameColumn(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Rename Column</DialogTitle></DialogHeader>
          <div className="space-y-2 pt-2">
            <Label>Column name</Label>
            <Input value={renameValue} onChange={(e) => setRenameValue(e.target.value)} onKeyDown={(e) => e.key === "Enter" && handleRenameColumn()} />
            <p className="text-xs text-muted-foreground">This changes the column label only. Your tasks keep their workflow status.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameColumn(null)}>Cancel</Button>
            <Button onClick={handleRenameColumn}>Rename</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete column confirm */}
      <AlertDialog open={!!columnToDelete} onOpenChange={(open) => !open && setColumnToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete column “{columnToDelete?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              Tasks in this column will be moved to the first remaining column. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteColumn} className="bg-destructive hover:bg-destructive/90 text-destructive-foreground">Delete column</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete task confirm */}
      <AlertDialog open={!!taskToDelete} onOpenChange={(open) => !open && setTaskToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Task</AlertDialogTitle>
            <AlertDialogDescription>Are you sure you want to delete “{taskToDelete?.title}”? This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteTask} className="bg-destructive hover:bg-destructive/90 text-destructive-foreground">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Shared detail sheet */}
      {selectedTask && (
        <TaskDetailSheet
          task={selectedTask}
          onClose={handleSheetClose}
          onUpdate={(updated: any) => {
            setSelectedTask(updated);
            setTasks((prev) => prev.map((t) => (t.id === updated.id ? { ...t, ...updated } : t)));
          }}
          onDelete={(task: any) => { if (cardAccess.remove) setTaskToDelete(task); }}
          onDuplicate={canCreateOnBoard ? handleDuplicate : undefined}
          workspaceMembers={sheetMembers}
          activeWorkspace={activeWorkspace}
          userProfile={userProfile}
        />
      )}
    </div>
  );
}
