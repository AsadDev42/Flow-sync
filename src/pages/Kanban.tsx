import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Plus, MoreHorizontal, Search, Filter, Calendar as CalendarIcon, Trash, Copy, CheckSquare, AlertCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { supabase } from "@/lib/supabase";
import { Sheet, SheetContent } from "@/components/ui/sheet";

const TASKS_RLS_SQL = `-- Fix Tasks RLS Policies
DROP POLICY IF EXISTS "tasks_select_policy" ON public.tasks;
DROP POLICY IF EXISTS "tasks_insert_policy" ON public.tasks;
DROP POLICY IF EXISTS "tasks_update_policy" ON public.tasks;
DROP POLICY IF EXISTS "tasks_delete_policy" ON public.tasks;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tasks_select_policy" ON public.tasks FOR SELECT USING (auth.uid() IS NOT NULL AND (assignee_id = auth.uid() OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id JOIN public.projects p ON p.workspace_id = w.id WHERE p.id = tasks.project_id AND om.profile_id = auth.uid())));
CREATE POLICY "tasks_insert_policy" ON public.tasks FOR INSERT WITH CHECK (auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id JOIN public.projects p ON p.workspace_id = w.id WHERE p.id = tasks.project_id AND om.profile_id = auth.uid()));
CREATE POLICY "tasks_update_policy" ON public.tasks FOR UPDATE USING (auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id JOIN public.projects p ON p.workspace_id = w.id WHERE p.id = tasks.project_id AND om.profile_id = auth.uid()));
CREATE POLICY "tasks_delete_policy" ON public.tasks FOR DELETE USING (auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id JOIN public.projects p ON p.workspace_id = w.id WHERE p.id = tasks.project_id AND om.profile_id = auth.uid()));`;

const DEFAULT_COLUMNS = [
  { id: 'backlog', title: 'Backlog', dbName: 'Backlog' },
  { id: 'todo', title: 'To Do', dbName: 'To Do' },
  { id: 'in_progress', title: 'In Progress', dbName: 'In Progress' },
  { id: 'review', title: 'Review', dbName: 'Review' },
  { id: 'completed', title: 'Completed', dbName: 'Completed' },
];

export default function Kanban() {
  const { activeWorkspace, selectedProjectId } = useWorkspace();
  const [columns, setColumns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'board' | 'list' | 'calendar' | 'timeline'>('board');

  const [rlsError, setRlsError] = useState(false);
  const [draggedTask, setDraggedTask] = useState<{ taskId: string; sourceColId: string } | null>(null);
  const [selectedTask, setSelectedTask] = useState<any>(null);
  const [taskToDelete, setTaskToDelete] = useState<{ id: string, columnId: string, title?: string } | null>(null);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newTask, setNewTask] = useState({ title: "", priority: "Medium", column: "todo", tags: "", project: "" });
  const [workspaceProjects, setWorkspaceProjects] = useState<any[]>([]);
  const [addToColumn, setAddToColumn] = useState<string | null>(null);
  const [selectedProjectName, setSelectedProjectName] = useState<string | null>(null);

  const loadKanban = async () => {
    if (!activeWorkspace?.id) {
      setColumns(DEFAULT_COLUMNS.map(c => ({ ...c, tasks: [] })));
      setLoading(false);
      return;
    }
    try {
      // Get all projects in workspace
      let query = supabase
        .from('projects')
        .select('id, name')
        .eq('workspace_id', activeWorkspace.id);

      if (selectedProjectId) {
        query = query.eq('id', selectedProjectId);
      }

      const { data: projects, error: projErr } = await query;

      if (projErr) throw projErr;

      if (selectedProjectId && projects && projects.length > 0) {
        setSelectedProjectName(projects[0].name);
      } else {
        setSelectedProjectName(null);
      }

      const projectIds = projects?.map(p => p.id) || [];

      // Get tasks via project_id (no workspace_id on tasks)
      let tasks: any[] = [];
      if (projectIds.length > 0) {
        const { data: taskData, error: tasksErr } = await supabase
          .from('tasks')
          .select('*, projects(name)')
          .in('project_id', projectIds);
        if (tasksErr) throw tasksErr;
        tasks = taskData || [];
      }

      // Try to load kanban_columns from DB
      const { data: dbCols, error: colsErr } = await supabase
        .from('kanban_columns')
        .select('*')
        .eq('workspace_id', activeWorkspace.id)
        .order('position');

      let columnDefs = DEFAULT_COLUMNS;

      if (!colsErr && dbCols && dbCols.length > 0) {
        columnDefs = dbCols.map((c: any) => ({
          id: c.id,
          title: c.name,
          dbName: c.name,
        }));
      }

      const formatted = columnDefs.map(col => ({
        ...col,
        tasks: tasks
          .filter(t => t.status === col.dbName || t.status === col.title)
          .map(t => ({
            id: t.id,
            title: t.title,
            priority: t.priority || 'Medium',
            tags: (t as any).tags || [],
            comments: 0,
            attachments: 0,
            project_id: t.project_id,
            project_name: (t.projects as any)?.name || '',
            due: t.due_date ? new Date(t.due_date).toLocaleDateString() : 'No date',
            description: t.description || '',
            status: t.status,
          })),
      }));

      setColumns(formatted);
    } catch (err: any) {
      console.error("Error fetching kanban:", err);
      toast.error(err.message || 'Failed to fetch kanban');
      // Still show empty default columns so board is usable
      setColumns(DEFAULT_COLUMNS.map(c => ({ ...c, tasks: [] })));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadKanban();
  }, [activeWorkspace?.id]);

  useEffect(() => {
    if (activeWorkspace?.id) {
      supabase
        .from('projects')
        .select('id, name')
        .eq('workspace_id', activeWorkspace.id)
        .then(({ data }) => { if (data) setWorkspaceProjects(data); });
    }
  }, [activeWorkspace?.id]);

  const handleDragStart = (e: React.DragEvent, taskId: string, sourceColId: string) => {
    setDraggedTask({ taskId, sourceColId });
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const handleDrop = async (e: React.DragEvent, targetColId: string) => {
    e.preventDefault();
    if (!draggedTask || draggedTask.sourceColId === targetColId) return;

    const sourceCol = columns.find(c => c.id === draggedTask.sourceColId);
    const targetCol = columns.find(c => c.id === targetColId);
    const taskToMove = sourceCol?.tasks.find((t: any) => t.id === draggedTask.taskId);
    if (!taskToMove || !targetCol) return;

    // Optimistic update
    setColumns(prev =>
      prev.map(col => {
        if (col.id === draggedTask.sourceColId) {
          return { ...col, tasks: col.tasks.filter((t: any) => t.id !== draggedTask.taskId) };
        }
        if (col.id === targetColId) {
          return { ...col, tasks: [...col.tasks, { ...taskToMove, status: targetCol.dbName || targetCol.title }] };
        }
        return col;
      })
    );
    setDraggedTask(null);

    try {
      const { error } = await supabase
        .from('tasks')
        .update({ status: targetCol.dbName || targetCol.title })
        .eq('id', draggedTask.taskId);
      if (error) throw error;
    } catch (err) {
      toast.error("Failed to move task");
      loadKanban(); // reload on failure
    }
  };

  const handleAddTask = async () => {
    if (!newTask.title.trim()) {
      toast.error("Task title is required");
      return;
    }
    if (!newTask.project) {
      toast.error("Please select a project. Create a project first if you don't have any.");
      return;
    }
    try {
      const targetColId = addToColumn || newTask.column || columns[1]?.id || 'todo';
      const targetCol = columns.find(c => c.id === targetColId) || columns[1] || DEFAULT_COLUMNS[1];
      const colStatus = targetCol.dbName || targetCol.title;

      const { data: res, error } = await supabase
        .from('tasks')
        .insert({
          title: newTask.title,
          status: colStatus,
          priority: newTask.priority,
          project_id: newTask.project,
        })
        .select('*, projects(name)')
        .single();

      if (error) throw error;

      const newCard = {
        id: (res as any).id,
        title: (res as any).title,
        priority: (res as any).priority || 'Medium',
        tags: [],
        comments: 0,
        attachments: 0,
        project_id: (res as any).project_id,
        project_name: (res.projects as any)?.name || '',
        due: 'No date',
        description: '',
        status: res.status,
      };

      setColumns(prev =>
        prev.map(col =>
          col.id === targetColId
            ? { ...col, tasks: [...col.tasks, newCard] }
            : col
        )
      );

      setIsAddOpen(false);
      setAddToColumn(null);
      setNewTask({ title: '', priority: 'Medium', column: 'todo', tags: '', project: '' });
      toast.success("Task created");
    } catch (e: any) {
      console.error("Kanban add task error:", e);
      if (e.message?.includes('row-level security') || e.code === '42501' || e.message?.includes('policy')) {
        setRlsError(true);
      } else {
        toast.error(e.message || "Failed to create task");
      }
    }
  };

  const handleDeleteTask = async () => {
    if (!taskToDelete) return;
    const { id: taskId, columnId: colId } = taskToDelete;
    try {
      const { error } = await supabase.from('tasks').delete().eq('id', taskId);
      if (error) throw error;
      setColumns(prev =>
        prev.map(col =>
          col.id === colId
            ? { ...col, tasks: col.tasks.filter((t: any) => t.id !== taskId) }
            : col
        )
      );
      if (selectedTask?.id === taskId) setSelectedTask(null);
      setTaskToDelete(null);
      toast.success("Task deleted");
    } catch (e: any) {
      toast.error(e.message || "Failed to delete task");
    }
  };

  const handleDuplicateTask = async (task: any, colId: string) => {
    try {
      const targetCol = columns.find(c => c.id === colId);
      const { data: res, error } = await supabase
        .from('tasks')
        .insert({
          project_id: task.project_id,
          status: targetCol?.dbName || targetCol?.title || task.status,
          title: `${task.title} (Copy)`,
          priority: task.priority,
        })
        .select('*, projects(name)')
        .single();
      if (error) throw error;

      setColumns(prev =>
        prev.map(col =>
          col.id === colId
            ? {
                ...col,
                tasks: [...col.tasks, {
                  id: res.id,
                  title: res.title,
                  priority: res.priority || 'Medium',
                  tags: [],
                  comments: 0,
                  attachments: 0,
                  project_id: res.project_id,
                  project_name: (res.projects as any)?.name || '',
                  due: 'No date',
                  description: '',
                  status: res.status,
                }],
              }
            : col
        )
      );
      toast.success("Task duplicated");
    } catch (e: any) {
      toast.error(e.message || "Failed to duplicate task");
    }
  };

  const handleUpdateTaskField = async (taskId: string, colId: string, field: string, value: string) => {
    setSelectedTask((prev: any) => prev ? { ...prev, [field]: value } : prev);
    setColumns(prev =>
      prev.map(col =>
        col.id === colId
          ? { ...col, tasks: col.tasks.map((t: any) => t.id === taskId ? { ...t, [field]: value } : t) }
          : col
      )
    );
    try {
      const dbField = field === 'due' ? 'due_date' : field;
      const { error } = await supabase.from('tasks').update({ [dbField]: value } as any).eq('id', taskId);
      if (error) throw error;
    } catch (err) {
      toast.error("Failed to update task");
    }
  };



  return (
    <div className="h-[calc(100vh-6rem)] flex flex-col space-y-6">
      {rlsError && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 flex items-start gap-3 shrink-0">
          <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-semibold text-red-500 mb-1">Database Permission Error — Tasks RLS Policy Missing</p>
            <p className="text-sm text-muted-foreground mb-3">Your Supabase database is missing the required Row Level Security policies for the tasks table. Click the button below to open Supabase SQL Editor with the fix pre-loaded.</p>
            <Button
              size="sm"
              className="bg-red-500 hover:bg-red-600 text-white"
              onClick={() => window.open(`https://supabase.com/dashboard/project/rfprkxtkvlvxxybqibui/sql/new?content=${encodeURIComponent(TASKS_RLS_SQL)}`, '_blank')}
            >
              Open Supabase SQL Editor & Fix ↗
            </Button>
          </div>
          <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground shrink-0" onClick={() => setRlsError(false)}>✕</Button>
        </div>
      )}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-4xl font-bold tracking-tight text-foreground mb-2">
            {selectedProjectName ? `${selectedProjectName} Tasks` : 'Task Board'}
          </h1>
          <p className="text-muted-foreground text-lg">
            {selectedProjectName ? `Manage tasks for ${selectedProjectName}.` : 'Manage tasks across your workflow.'}
          </p>
        </div>
        <div className="flex items-center bg-background/50 border border-border/50 rounded-lg p-1">
          <button onClick={() => setView('board')} className={`px-3 py-1.5 text-sm rounded-md transition-colors ${view === 'board' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>Board</button>
          <button onClick={() => setView('list')} className={`px-3 py-1.5 text-sm rounded-md transition-colors ${view === 'list' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>List</button>
          <button onClick={() => setView('calendar')} className={`px-3 py-1.5 text-sm rounded-md transition-colors ${view === 'calendar' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>Calendar</button>
          <button onClick={() => setView('timeline')} className={`px-3 py-1.5 text-sm rounded-md transition-colors ${view === 'timeline' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>Timeline</button>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative w-64 hidden sm:block">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="Search tasks..." className="pl-9" />
          </div>
          <Button variant="outline">
            <Filter className="w-4 h-4 mr-2" /> Filter
          </Button>
          <Dialog open={isAddOpen} onOpenChange={(open) => { setIsAddOpen(open); if (!open) setAddToColumn(null); }}>
            <DialogTrigger asChild>
              <Button className="bg-primary hover:bg-primary/90 text-white">
                <Plus className="w-4 h-4 mr-2" /> Add Task
              </Button>
            </DialogTrigger>
            <DialogContent className="glass text-foreground">
              <DialogHeader>
                <DialogTitle className="text-foreground">Create New Task</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 pt-4">
                <div className="space-y-2">
                  <Label>Task Title <span className="text-red-500">*</span></Label>
                  <Input value={newTask.title} onChange={e => setNewTask({ ...newTask, title: e.target.value })} placeholder="e.g. Design new landing page" />
                </div>
                <div className="space-y-2">
                  <Label>Project <span className="text-red-500">*</span></Label>
                  <select
                    value={newTask.project}
                    onChange={e => setNewTask({ ...newTask, project: e.target.value })}
                    className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <option value="">Select a project...</option>
                    {workspaceProjects.map(p => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                  {workspaceProjects.length === 0 && (
                    <p className="text-xs text-amber-500">No projects found. <Link to="/projects" className="underline">Create a project first.</Link></p>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Column</Label>
                    <select
                      className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      value={addToColumn || newTask.column}
                      onChange={e => setNewTask({ ...newTask, column: e.target.value })}
                    >
                      {columns.map(c => <option key={c.id} value={c.id} className="bg-background">{c.title}</option>)}
                    </select>
                  </div>
                  <div className="space-y-2">
                    <Label>Priority</Label>
                    <select
                      className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      value={newTask.priority}
                      onChange={e => setNewTask({ ...newTask, priority: e.target.value })}
                    >
                      <option value="Low">Low</option>
                      <option value="Medium">Medium</option>
                      <option value="High">High</option>
                      <option value="Urgent">Urgent</option>
                    </select>
                  </div>
                </div>
                <Button onClick={handleAddTask} className="w-full mt-4 bg-primary hover:bg-primary/90 text-white">Create Task</Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {view === 'board' && (
      <div className="flex-1 overflow-x-auto pb-4 custom-scrollbar">
        <div className="flex gap-6 min-w-max h-full">
          {loading ? (
            <div className="flex-1 flex items-center justify-center text-muted-foreground">Loading board...</div>
          ) : (
            columns.map((column) => (
              <div
                key={column.id}
                className="w-80 flex flex-col h-full bg-muted dark:bg-muted/20 rounded-[24px] p-5"
                onDragOver={handleDragOver}
                onDrop={(e) => handleDrop(e, column.id)}
              >
                <div className="flex items-center justify-between mb-5">
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-foreground text-sm uppercase tracking-wider">{column.title}</h3>
                    <Badge variant="secondary" className="bg-background text-muted-foreground border border-border">
                      {column.tasks.length}
                    </Badge>
                  </div>
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground">
                    <MoreHorizontal className="w-4 h-4" />
                  </Button>
                </div>

                <div className="flex-1 space-y-4 overflow-y-auto custom-scrollbar pr-1">
                  {column.tasks.map((task: any) => (
                    <div
                      key={task.id}
                      draggable
                      onDragStart={(e) => handleDragStart(e, task.id, column.id)}
                      onClick={() => setSelectedTask({ ...task, columnId: column.id, columnTitle: column.title })}
                      className="p-4 rounded-[20px] bg-card border border-border shadow-[0_8px_24px_rgba(15,23,42,0.06)] dark:shadow-none hover:border-primary/50 transition-colors cursor-grab active:cursor-grabbing"
                    >
                      <div className="flex items-start justify-between mb-3">
                        <Badge variant="outline" className={`text-xs font-medium border-0 px-2 py-0.5 ${
                          task.priority === 'High' || task.priority === 'Urgent' ? 'text-red-600 bg-red-100 dark:text-red-400 dark:bg-red-400/10' :
                          task.priority === 'Medium' ? 'text-orange-600 bg-orange-100 dark:text-orange-400 dark:bg-orange-400/10' :
                          'text-green-600 bg-green-100 dark:text-green-400 dark:bg-green-400/10'
                        }`}>
                          {task.priority}
                        </Badge>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-6 w-6 -mr-2 -mt-2 text-muted-foreground hover:text-foreground" onClick={e => e.stopPropagation()}>
                              <MoreHorizontal className="w-4 h-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="glass">
                            <DropdownMenuItem onClick={(e) => { e.stopPropagation(); setSelectedTask({ ...task, columnId: column.id, columnTitle: column.title }); }}>Open Task</DropdownMenuItem>
                            <DropdownMenuItem onClick={(e) => { e.stopPropagation(); handleDuplicateTask(task, column.id); }}>Duplicate</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem className="text-red-500" onClick={(e) => { e.stopPropagation(); setTaskToDelete({ id: task.id, columnId: column.id, title: task.title }); }}>Delete</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                      <h4 className="text-sm font-semibold text-foreground mb-1 leading-snug">{task.title}</h4>
                      {task.project_name && (
                        <p className="text-xs text-muted-foreground mb-3">{task.project_name}</p>
                      )}

                      <div className="flex flex-wrap gap-1.5 mb-4">
                        {task.tags.map((tag: string) => (
                          <Badge key={tag} variant="secondary" className="bg-muted text-muted-foreground text-[10px] px-2 py-0.5 border-0 font-medium">
                            {tag}
                          </Badge>
                        ))}
                      </div>

                      <div className="flex items-center justify-between pt-3 border-t border-border/50">
                        <div className="flex items-center gap-3 text-xs text-muted-foreground font-medium">
                          {task.due && task.due !== 'No date' && (
                            <div className="flex items-center gap-1">
                              <CalendarIcon className="w-3.5 h-3.5" />
                              <span>{task.due}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}

                  <Button
                    variant="ghost"
                    onClick={() => {
                      setAddToColumn(column.id);
                      setNewTask({ title: '', priority: 'Medium', column: column.id, tags: '', project: workspaceProjects[0]?.id || '' });
                      setIsAddOpen(true);
                    }}
                    className="w-full text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/5 border border-dashed border-border/50 h-12 rounded-[20px]"
                  >
                    <Plus className="w-4 h-4 mr-2" /> Add Card
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
      )}

      {view === 'list' && (
        <div className="flex-1 bg-card border border-border/50 rounded-xl overflow-hidden flex flex-col">
          <div className="p-4 border-b border-border/50 flex items-center justify-between bg-muted/20">
            <h3 className="font-semibold">All Tasks</h3>
            <div className="text-sm text-muted-foreground">{columns.flatMap(c => c.tasks).length} tasks</div>
          </div>
          <div className="flex-1 overflow-y-auto">
            {columns.flatMap(c => c.tasks).length === 0 ? (
              <div className="p-12 text-center text-muted-foreground">No tasks found.</div>
            ) : (
              <div className="divide-y divide-border/50">
                {columns.flatMap(c => c.tasks).map(task => (
                  <div key={task.id} onClick={() => setSelectedTask(task)} className="p-4 flex items-center justify-between hover:bg-muted/30 cursor-pointer transition-colors group">
                    <div className="flex items-center gap-4">
                      <div className={`w-3 h-3 rounded-full ${task.priority === 'Urgent' ? 'bg-red-500' : task.priority === 'High' ? 'bg-orange-500' : task.priority === 'Medium' ? 'bg-blue-500' : 'bg-slate-400'}`} />
                      <div>
                        <div className="font-medium text-foreground group-hover:text-primary transition-colors">{task.title}</div>
                        <div className="text-xs text-muted-foreground mt-0.5">{task.project_name || 'No Project'}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-6">
                      <Badge variant="outline">{task.column_name}</Badge>
                      {task.due_date && <div className="text-sm text-muted-foreground flex items-center gap-1"><CalendarIcon className="w-3 h-3" /> {new Date(task.due_date).toLocaleDateString()}</div>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {view === 'calendar' && (
        <div className="flex-1 bg-card border border-border/50 rounded-xl p-8 flex flex-col items-center justify-center text-center">
          <CalendarIcon className="w-12 h-12 text-muted-foreground mb-4 opacity-20" />
          <h3 className="text-lg font-semibold mb-2">Calendar View</h3>
          <p className="text-muted-foreground max-w-md">See your tasks organized by due date on a monthly calendar.</p>
          <Button variant="outline" className="mt-6" onClick={() => window.location.href='/calendar'}>Open Main Calendar</Button>
        </div>
      )}

      {view === 'timeline' && (
        <div className="flex-1 bg-card border border-border/50 rounded-xl p-8 flex flex-col items-center justify-center text-center">
          <AlertCircle className="w-12 h-12 text-muted-foreground mb-4 opacity-20" />
          <h3 className="text-lg font-semibold mb-2">Timeline View</h3>
          <p className="text-muted-foreground max-w-md">Gantt chart and timeline views are coming in a future update.</p>
        </div>
      )}
      <Sheet open={!!selectedTask} onOpenChange={(open) => !open && setSelectedTask(null)}>
        <SheetContent className="w-full sm:max-w-4xl border-l border-border bg-background p-0 overflow-y-auto">
          {selectedTask && (
            <div className="flex flex-col h-full md:flex-row">
              <div className="flex-1 flex flex-col border-r border-border/50">
                <div className="p-6 border-b border-border/50">
                  <div className="flex items-center justify-between mb-4">
                    <Badge variant="outline" className="bg-background/50 border-border/50 text-muted-foreground">
                      {selectedTask.project_name || 'No Project'}
                    </Badge>
                    <div className="flex items-center gap-2">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8">
                            <MoreHorizontal className="w-4 h-4 text-muted-foreground" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="glass">
                          <DropdownMenuItem onClick={() => handleDuplicateTask(selectedTask, selectedTask.columnId)}><Copy className="w-4 h-4 mr-2" /> Duplicate</DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-red-500" onClick={() => setTaskToDelete({ id: selectedTask.id, columnId: selectedTask.columnId, title: selectedTask.title })}><Trash className="w-4 h-4 mr-2" /> Delete</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>
                  
                  <input 
                    type="text" 
                    value={selectedTask.title} 
                    onChange={(e) => handleUpdateTaskField(selectedTask.id, selectedTask.columnId, 'title', e.target.value)}
                    className="w-full bg-transparent text-2xl font-bold text-foreground border-none outline-none focus:ring-0 p-0 mb-4"
                  />

                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div className="space-y-1">
                      <span className="text-muted-foreground text-xs font-medium">Status</span>
                      <select 
                        className="w-full bg-background border border-input rounded-md h-8 px-2 text-foreground focus:outline-none focus:border-primary transition-colors"
                        value={selectedTask.columnId}
                        onChange={(e) => {
                          const targetColId = e.target.value;
                          if (targetColId !== selectedTask.columnId) {
                            const targetCol = columns.find(c => c.id === targetColId);
                            setColumns(prev => 
                              prev.map(col => {
                                if (col.id === selectedTask.columnId) return { ...col, tasks: col.tasks.filter((t: any) => t.id !== selectedTask.id) };
                                if (col.id === targetColId) return { ...col, tasks: [...col.tasks, { ...selectedTask, status: targetCol?.dbName || targetCol?.title }] };
                                return col;
                              })
                            );
                            setSelectedTask({ ...selectedTask, columnId: targetColId, columnTitle: targetCol?.title });
                            supabase.from('tasks').update({ status: targetCol?.dbName || targetCol?.title }).eq('id', selectedTask.id).then(({ error }) => {
                              if (error) { toast.error("Failed to move task"); loadKanban(); }
                            });
                          }
                        }}
                      >
                        {columns.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <span className="text-muted-foreground text-xs font-medium">Priority</span>
                      <select 
                        value={selectedTask.priority} 
                        onChange={(e) => handleUpdateTaskField(selectedTask.id, selectedTask.columnId, 'priority', e.target.value)}
                        className="w-full bg-background border border-input rounded-md h-8 px-2 text-foreground focus:outline-none focus:border-primary transition-colors"
                      >
                        <option value="Low">Low</option>
                        <option value="Medium">Medium</option>
                        <option value="High">High</option>
                        <option value="Urgent">Urgent</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <span className="text-muted-foreground text-xs font-medium">Due Date</span>
                      <input 
                        type="date" 
                        value={selectedTask.due_date ? new Date(selectedTask.due_date).toISOString().split('T')[0] : ''} 
                        onChange={(e) => handleUpdateTaskField(selectedTask.id, selectedTask.columnId, 'due_date', e.target.value)}
                        className="flex h-8 w-full rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary transition-colors"
                      />
                    </div>
                    <div className="space-y-1">
                      <span className="text-muted-foreground text-xs font-medium">Project</span>
                      <div className="h-8 flex items-center text-xs text-muted-foreground px-2 bg-muted border border-border rounded-md truncate">
                        {selectedTask.project_name || 'No project'}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="p-6 space-y-8 flex-1">
                  <div className="space-y-3">
                    <h3 className="text-sm font-medium text-foreground flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-muted-foreground" /> Description
                    </h3>
                    <Textarea 
                      value={selectedTask.description || ''} 
                      onChange={(e) => handleUpdateTaskField(selectedTask.id, selectedTask.columnId, 'description', e.target.value)}
                      placeholder="Add a more detailed description..."
                      className="min-h-[100px] resize-none focus:border-primary"
                    />
                  </div>
                  
                  <div className="space-y-3">
                    <h3 className="text-sm font-medium text-foreground flex items-center gap-2">
                      <CheckSquare className="w-4 h-4 text-muted-foreground" /> Full Details
                    </h3>
                    <div className="p-4 rounded-xl bg-card border border-border text-center">
                      <p className="text-sm text-muted-foreground mb-4">View subtasks, comments and full activity in the Tasks view.</p>
                      <Button variant="outline" size="sm" onClick={() => window.location.href = '/tasks'}>
                        Open Tasks View
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
      
      <AlertDialog open={!!taskToDelete} onOpenChange={(open) => !open && setTaskToDelete(null)}>
        <AlertDialogContent className="glass text-foreground">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Task</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete "{taskToDelete?.title || 'this task'}"? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteTask} className="bg-destructive hover:bg-destructive/90 text-destructive-foreground">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
