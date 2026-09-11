import { useState, useEffect } from "react";
import { copyToClipboard } from "@/lib/utils";
// trigger build 3
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Plus, Search, Filter, MoreHorizontal, CheckSquare, Clock, ArrowRight, Calendar, Users, Paperclip, MessageSquare, Tag, AlertCircle, Copy, Trash, Archive, PlayCircle, Pencil, Sparkles, FileText } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { TaskDetailSheet } from "@/components/TaskDetailSheet";

// Master RLS fix SQL — covers all tables in one run
const MASTER_RLS_SQL = `-- OneHive Master RLS Fix — Run in Supabase SQL Editor
-- Fixes ALL tables in one shot

ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tasks_select_policy" ON public.tasks;
DROP POLICY IF EXISTS "tasks_insert_policy" ON public.tasks;
DROP POLICY IF EXISTS "tasks_update_policy" ON public.tasks;
DROP POLICY IF EXISTS "tasks_delete_policy" ON public.tasks;
DROP POLICY IF EXISTS "tasks_workspace_select" ON public.tasks;
DROP POLICY IF EXISTS "tasks_workspace_insert" ON public.tasks;
DROP POLICY IF EXISTS "tasks_workspace_update" ON public.tasks;
DROP POLICY IF EXISTS "tasks_workspace_delete" ON public.tasks;
DROP POLICY IF EXISTS "Enable insert for authenticated users only" ON public.tasks;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.tasks;
CREATE POLICY "tasks_select_policy" ON public.tasks FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "tasks_insert_policy" ON public.tasks FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "tasks_update_policy" ON public.tasks FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "tasks_delete_policy" ON public.tasks FOR DELETE USING (auth.uid() IS NOT NULL);

ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "projects_select_policy" ON public.projects;
DROP POLICY IF EXISTS "projects_insert_policy" ON public.projects;
DROP POLICY IF EXISTS "projects_update_policy" ON public.projects;
DROP POLICY IF EXISTS "projects_delete_policy" ON public.projects;
DROP POLICY IF EXISTS "Enable insert for authenticated users only" ON public.projects;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.projects;
CREATE POLICY "projects_select_policy" ON public.projects FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "projects_insert_policy" ON public.projects FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "projects_update_policy" ON public.projects FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "projects_delete_policy" ON public.projects FOR DELETE USING (auth.uid() IS NOT NULL);

ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "workspaces_select_policy" ON public.workspaces;
DROP POLICY IF EXISTS "workspaces_insert_policy" ON public.workspaces;
DROP POLICY IF EXISTS "workspaces_update_policy" ON public.workspaces;
DROP POLICY IF EXISTS "workspaces_delete_policy" ON public.workspaces;
DROP POLICY IF EXISTS "Enable insert for authenticated users only" ON public.workspaces;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.workspaces;
CREATE POLICY "workspaces_select_policy" ON public.workspaces FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "workspaces_insert_policy" ON public.workspaces FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "workspaces_update_policy" ON public.workspaces FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "workspaces_delete_policy" ON public.workspaces FOR DELETE USING (auth.uid() IS NOT NULL);

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "organizations_select_policy" ON public.organizations;
DROP POLICY IF EXISTS "organizations_insert_policy" ON public.organizations;
DROP POLICY IF EXISTS "organizations_update_policy" ON public.organizations;
DROP POLICY IF EXISTS "organizations_delete_policy" ON public.organizations;
DROP POLICY IF EXISTS "Enable insert for authenticated users only" ON public.organizations;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.organizations;
CREATE POLICY "organizations_select_policy" ON public.organizations FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "organizations_insert_policy" ON public.organizations FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "organizations_update_policy" ON public.organizations FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "organizations_delete_policy" ON public.organizations FOR DELETE USING (auth.uid() IS NOT NULL);

ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "organization_members_select_policy" ON public.organization_members;
DROP POLICY IF EXISTS "organization_members_insert_policy" ON public.organization_members;
DROP POLICY IF EXISTS "organization_members_update_policy" ON public.organization_members;
DROP POLICY IF EXISTS "organization_members_delete_policy" ON public.organization_members;
DROP POLICY IF EXISTS "Enable insert for authenticated users only" ON public.organization_members;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.organization_members;
CREATE POLICY "organization_members_select_policy" ON public.organization_members FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "organization_members_insert_policy" ON public.organization_members FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "organization_members_update_policy" ON public.organization_members FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "organization_members_delete_policy" ON public.organization_members FOR DELETE USING (auth.uid() IS NOT NULL);

SELECT tablename, policyname, cmd FROM pg_policies WHERE tablename IN ('tasks','projects','workspaces','organizations','organization_members') ORDER BY tablename, cmd;`;

export default function Tasks() {
  const { activeWorkspace, userProfile } = useWorkspace();
  const navigate = useNavigate();
  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [rlsError, setRlsError] = useState(false);
  const [taskToDelete, setTaskToDelete] = useState<any>(null);

  // Filtering and Sorting state
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [priorityFilter, setPriorityFilter] = useState("All");
  const [sortBy, setSortBy] = useState("newest");

  useEffect(() => {
    const fetchTasks = async () => {
      try {
        const workspaceId = activeWorkspace?.id;
        if (!workspaceId) {
          setTasks([]);
          setLoading(false);
          return;
        }
        const { db } = await import('@/lib/db');
        const data = await db.tasks.listWorkspaceTasks(workspaceId);
        setTasks(data || []);
        setLoading(false);
      } catch (err) {
        console.error('Error fetching tasks:', err);
        setTasks([]);
        setLoading(false);
      }
    };
    fetchTasks();
  }, [activeWorkspace?.id]);

  const [selectedTask, setSelectedTask] = useState<any>(null);
  const [subtasks, setSubtasks] = useState<any[]>([]);
  const [comments, setComments] = useState<any[]>([]);
  const [activities, setActivities] = useState<any[]>([]);
  const [attachments, setAttachments] = useState<any[]>([]);
  const [newSubtask, setNewSubtask] = useState("");
  const [newComment, setNewComment] = useState("");
  const [uploadingAttachment, setUploadingAttachment] = useState(false);

  useEffect(() => {
    if (selectedTask?.id) {
      const fetchTaskDetails = async () => {
        const { supabase } = await import('@/lib/supabase');
        const [subRes, comRes, attRes, actRes] = await Promise.all([
          supabase.from('subtasks').select('*').eq('task_id', selectedTask.id).order('created_at'),
          supabase.from('task_comments').select('*, profiles(name, avatar_url)').eq('task_id', selectedTask.id).order('created_at'),
          supabase.from('task_attachments').select('*').eq('task_id', selectedTask.id).order('created_at'),
          supabase.from('activity_logs').select('*, profiles(name, avatar_url)').eq('entity_id', selectedTask.id).order('created_at')
        ]);
        if (subRes.data) setSubtasks(subRes.data);
        if (comRes.data) setComments(comRes.data);
        if (attRes.data) setAttachments(attRes.data);
        if (actRes.data) setActivities(actRes.data);
      };
      fetchTaskDetails();
    }
  }, [selectedTask?.id]);

  const handleAddSubtask = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && newSubtask.trim()) {
      try {
        const { supabase } = await import('@/lib/supabase');
        const { data, error } = await supabase.from('subtasks').insert({
          task_id: selectedTask.id,
          title: newSubtask.trim()
        }).select().single();
        if (error) throw error;
        setSubtasks([...subtasks, data]);
        setNewSubtask("");
        if (activeWorkspace?.id) {
          const { db } = await import('@/lib/db');
          db.activity.log(activeWorkspace.id, `Added subtask: ${data.title}`, 'task', selectedTask.id, {});
        }
      } catch (err) {
        toast.error("Failed to add subtask");
      }
    }
  };

  const handleToggleSubtask = async (id: string, completed: boolean) => {
    try {
      const { supabase } = await import('@/lib/supabase');
      await supabase.from('subtasks').update({ completed }).eq('id', id);
      setSubtasks(subtasks.map(s => s.id === id ? { ...s, completed } : s));
      if (activeWorkspace?.id) {
        const { db } = await import('@/lib/db');
        const st = subtasks.find(s => s.id === id);
        if (st) db.activity.log(activeWorkspace.id, `Marked subtask "${st.title}" as ${completed ? 'completed' : 'incomplete'}`, 'task', selectedTask.id, {});
      }
    } catch (err) {
      toast.error("Failed to update subtask");
    }
  };

  const handleDeleteSubtask = async (id: string) => {
    try {
      const { supabase } = await import('@/lib/supabase');
      await supabase.from('subtasks').delete().eq('id', id);
      setSubtasks(subtasks.filter(s => s.id !== id));
      toast.success("Subtask deleted");
    } catch (err) {
      toast.error("Failed to delete subtask");
    }
  };

  const handleAddComment = async () => {
    if (!newComment.trim()) return;
    try {
      const { supabase } = await import('@/lib/supabase');
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      
      const { data, error } = await supabase.from('task_comments').insert({
        task_id: selectedTask.id,
        user_id: user.id,
        content: newComment.trim()
      }).select('*, profiles(name, avatar_url)').single();
      
      if (error) throw error;
      setComments([...comments, data]);
      setNewComment("");
    } catch (err) {
      toast.error("Failed to add comment");
    }
  };

  const handleDeleteComment = async (id: string) => {
    try {
      const { supabase } = await import('@/lib/supabase');
      await supabase.from('task_comments').delete().eq('id', id);
      setComments(comments.filter(c => c.id !== id));
      toast.success("Comment deleted");
    } catch (err) {
      toast.error("Failed to delete comment");
    }
  };

  const handleUploadAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedTask) return;
    
    setUploadingAttachment(true);
    try {
      const { uploadFile } = await import('@/lib/storage');
      const { supabase } = await import('@/lib/supabase');
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      const path = `tasks/${selectedTask.id}/${Date.now()}_${file.name}`;
      const url = await uploadFile(path, file);

      const { data, error } = await supabase.from('task_attachments').insert({
        task_id: selectedTask.id,
        user_id: user.id,
        file_name: file.name,
        file_url: url
      }).select().single();

      if (error) throw error;
      setAttachments([...attachments, data]);
      toast.success("Attachment uploaded");
    } catch (err: any) {
      toast.error(err.message || "Failed to upload attachment");
    } finally {
      setUploadingAttachment(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleDeleteAttachment = async (id: string, url: string) => {
    try {
      const { deleteFile } = await import('@/lib/storage');
      const { supabase } = await import('@/lib/supabase');
      
      // Try to delete from storage if possible
      try {
        const path = url.split('/files/')[1];
        if (path) await deleteFile(path);
      } catch (e) {
        console.warn("Storage deletion failed, proceeding with DB deletion", e);
      }

      await supabase.from('task_attachments').delete().eq('id', id);
      setAttachments(attachments.filter(a => a.id !== id));
      toast.success("Attachment deleted");
    } catch (err) {
      toast.error("Failed to delete attachment");
    }
  };
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [taskToEdit, setTaskToEdit] = useState<any>(null);
  const [newTask, setNewTask] = useState({ title: "", project: "", priority: "Medium", due: "", description: "", assignee: "" });
  const [workspaceProjects, setWorkspaceProjects] = useState<any[]>([]);
  const [workspaceMembers, setWorkspaceMembers] = useState<any[]>([]);

  useEffect(() => {
    if (activeWorkspace?.id) {
      const fetchProjectsAndMembers = async () => {
        const { supabase } = await import('@/lib/supabase');
        const { data: projects } = await supabase.from('projects').select('id, name').eq('workspace_id', activeWorkspace.id);
        if (projects) setWorkspaceProjects(projects);
        
        const { data: wsData } = await supabase.from("workspaces").select("organization_id").eq("id", activeWorkspace.id).single();
        if (wsData?.organization_id) {
          const { data: members } = await supabase.from("organization_members").select("profile_id, profiles(name, email)").eq("organization_id", wsData.organization_id);
          if (members) setWorkspaceMembers(members);
        }
      };
      fetchProjectsAndMembers();
    }
  }, [activeWorkspace?.id]);

  const handleAddTask = async () => {
    try {
      const { db } = await import('@/lib/db');
      if (!activeWorkspace?.id) throw new Error("No active workspace");
      
      const { data: { user } } = await import('@/lib/supabase').then(m => m.supabase.auth.getUser());
      
      if (!newTask.project) {
        toast.error("Please select a project. If you don't have any projects, create one first.");
        return;
      }

      const payload: any = {
        project_id: newTask.project,
        title: newTask.title,
        description: newTask.description,
        priority: newTask.priority,
        status: 'To Do',
        assignee_id: newTask.assignee || user?.id
      };
      if (newTask.due) payload.due_date = newTask.due;

      const res = await db.tasks.create(payload);
      
      setTasks([...tasks, res as any]);
      setIsAddOpen(false);
      setNewTask({ title: "", project: "", priority: "Medium", due: "", description: "", assignee: "" });
      toast("Task created successfully");
    } catch (e: any) {
      console.error("Task create error:", e);
      if (e.message?.includes('row-level security') || e.code === '42501' || e.message?.includes('policy')) {
        setRlsError(true);
      } else {
        toast.error(e.message || "Failed to create task");
      }
    }
  };

  const handleMarkComplete = async (id: string | number, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      const task = tasks.find(t => t.id === id);
      if (!task) return;
      const newStatus = task.status === "Completed" ? "To Do" : "Completed";
      
      const { db } = await import('@/lib/db');
      await db.tasks.update(id.toString(), { status: newStatus });
      
      setTasks(tasks.map(t => t.id === id ? { ...t, status: newStatus } : t));
      toast(`Task marked as ${newStatus}`);
    } catch (err) {
      toast.error("Failed to update task status");
    }
  };

  const handleEditTask = async () => {
    try {
      if (!taskToEdit?.id) return;
      const { db } = await import('@/lib/db');
      const res = await db.tasks.update(taskToEdit.id.toString(), {
        title: taskToEdit.title,
        description: taskToEdit.description,
        status: taskToEdit.status,
        priority: taskToEdit.priority,
        due_date: taskToEdit.due_date || null
      });
      setTasks(tasks.map(t => t.id === taskToEdit.id ? { ...t, ...res } : t));
      setIsEditOpen(false);
      setTaskToEdit(null);
      toast.success("Task updated successfully");
    } catch (e: any) {
      console.error(e);
      toast.error(e.message || "Failed to update task");
    }
  };

  const handleDelete = async () => {
    if (!taskToDelete) return;
    const id = taskToDelete.id;
    try {
      const { db } = await import('@/lib/db');
      await db.tasks.delete(id.toString());
      setTasks(tasks.filter(t => t.id !== id));
      setSelectedTask(null);
      setTaskToDelete(null);
      toast("Task deleted");
    } catch (e: any) {
      toast.error("Failed to delete task");
    }
  };

  const handleDuplicate = async (task: any) => {
    try {
      if (!activeWorkspace?.id) return;
      const { db } = await import('@/lib/db');
      const { data: { user } } = await import('@/lib/supabase').then(m => m.supabase.auth.getUser());
      
      const res = await db.tasks.create({
        project_id: task.project_id,
        title: `${task.title} (Copy)`,
        description: task.description,
        priority: task.priority,
        due_date: task.due_date,
        status: task.status
      });
      
      setTasks([...tasks, res]);
      toast("Task duplicated");
    } catch (e: any) {
      toast.error("Failed to duplicate task");
    }
  };

  const handleArchive = async (id: string | number) => {
    try {
      const { db } = await import('@/lib/db');
      await db.tasks.update(id.toString(), { status: 'Archived' });
      setTasks(tasks.filter(t => t.id !== id));
      setSelectedTask(null);
      toast("Task archived");
    } catch (e: any) {
      toast.error("Failed to archive task");
    }
  };

  const filteredTasks = tasks.filter(t => {
    const matchesSearch = t.title.toLowerCase().includes(searchQuery.toLowerCase()) || (t.description && t.description.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchesStatus = statusFilter === "All" || t.status === statusFilter;
    const matchesPriority = priorityFilter === "All" || t.priority === priorityFilter;
    return matchesSearch && matchesStatus && matchesPriority;
  }).sort((a, b) => {
    if (sortBy === "newest") return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    if (sortBy === "oldest") return new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
    if (sortBy === "due-date") return new Date(a.due_date || 8640000000000000).getTime() - new Date(b.due_date || 8640000000000000).getTime();
    return 0;
  });

  return (
    <>
    <div className="space-y-6">
      {rlsError && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-5 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-bold text-red-500 mb-1">Database Permission Error — Tasks RLS Policy</p>
            <p className="text-sm text-muted-foreground mb-1">
              Your Supabase database has a restrictive Row Level Security policy blocking task creation. You need to run a one-time SQL fix in your Supabase dashboard.
            </p>
            <p className="text-xs text-muted-foreground mb-3 font-mono bg-red-500/5 border border-red-500/20 rounded px-2 py-1 inline-block">
              new row violates row-level security policy for table "tasks"
            </p>
            <div className="flex gap-2 flex-wrap items-center">
              <Button
                size="sm"
                className="bg-red-500 hover:bg-red-600 text-white font-semibold"
                onClick={() => {
                  window.open(`https://supabase.com/dashboard/project/rfprkxtkvlvxxybqibui/sql/new?content=${encodeURIComponent(MASTER_RLS_SQL)}`, '_blank');
                }}
              >
                Open Supabase SQL Editor ↗
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="border-red-500/30 text-red-400 hover:bg-red-500/10"
                onClick={() => {
                  copyToClipboard(MASTER_RLS_SQL);
                  toast.success("SQL copied to clipboard — paste it in Supabase SQL Editor and click Run");
                }}
              >
                Copy SQL
              </Button>
              <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setRlsError(false)}>Dismiss</Button>
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              After running the SQL, refresh this page to continue.
            </p>
          </div>
          <button className="text-muted-foreground hover:text-foreground ml-2 text-lg leading-none" onClick={() => setRlsError(false)}>✕</button>
        </div>
      )}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-4xl font-bold tracking-tight text-foreground mb-2">My Tasks</h1>
          <p className="text-muted-foreground text-lg">View and manage your assigned tasks.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-64 hidden sm:block">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input 
              placeholder="Search tasks..." 
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="pl-9" 
            />
          </div>
          <select 
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="hidden sm:flex h-10 rounded-md border border-border/50 bg-background/50 px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <option value="All">All Statuses</option>
            <option value="Backlog">Backlog</option>
            <option value="To Do">To Do</option>
            <option value="In Progress">In Progress</option>
            <option value="Review">Review</option>
            <option value="Completed">Completed</option>
          </select>
          <select 
            value={priorityFilter}
            onChange={e => setPriorityFilter(e.target.value)}
            className="hidden sm:flex h-10 rounded-md border border-border/50 bg-background/50 px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <option value="All">All Priorities</option>
            <option value="Low">Low</option>
            <option value="Medium">Medium</option>
            <option value="High">High</option>
            <option value="Urgent">Urgent</option>
          </select>
          <select 
            value={sortBy}
            onChange={e => setSortBy(e.target.value)}
            className="hidden sm:flex h-10 rounded-md border border-border/50 bg-background/50 px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="due-date">Due Date</option>
          </select>
          <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
            <DialogTrigger asChild>
              <Button className="bg-primary hover:bg-primary/90 text-white">
                <Plus className="w-4 h-4 mr-2" /> New Task
              </Button>
            </DialogTrigger>
            <DialogContent className="glass text-foreground max-w-2xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle className="text-xl font-semibold text-foreground">Create New Task</DialogTitle>
                <p className="text-sm text-muted-foreground">Add a new task, assign it to a project, and set priorities.</p>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-6 pt-4">
                <div className="col-span-2 space-y-2">
                <Label>Task Title <span className="text-red-500">*</span></Label>
                <Input value={newTask.title} onChange={e => setNewTask({...newTask, title: e.target.value})} placeholder="e.g. Update Homepage Hero Section" />
                </div>
                
                <div className="space-y-2">
                  <Label>Project</Label>
                  <select 
                    value={newTask.project} 
                    onChange={e => setNewTask({...newTask, project: e.target.value})}
                    className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <option value="">Select a project...</option>
                    {workspaceProjects.map(p => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <Label>Priority</Label>
                  <select 
                    value={newTask.priority} 
                    onChange={e => setNewTask({...newTask, priority: e.target.value})}
                    className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Urgent">Urgent</option>
                  </select>
                </div>

                <div className="space-y-2">
                <Label>Due Date</Label>
                <Input type="date" value={newTask.due} onChange={e => setNewTask({...newTask, due: e.target.value})} />
                </div>

                <div className="space-y-2">
                  <Label>Assignee</Label>
                  <select 
                    value={newTask.assignee} 
                    onChange={e => setNewTask({...newTask, assignee: e.target.value})}
                    className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <option value="">Unassigned</option>
                    {workspaceMembers.map(m => (
                      <option key={m.profile_id} value={m.profile_id}>{m.profiles?.name || m.profiles?.email}</option>
                    ))}
                  </select>
                </div>

                <div className="col-span-2 space-y-2">
                  <Label>Task Description</Label>
                  <Textarea value={newTask.description} onChange={e => setNewTask({...newTask, description: e.target.value})} className="min-h-[100px]" placeholder="Add detailed instructions, links, or notes here..." />
                </div>
              </div>
              <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-border/50">
                <Button variant="outline" onClick={() => setIsAddOpen(false)}>Cancel</Button>
                <Button onClick={handleAddTask} className="bg-primary hover:bg-primary/90 text-white px-8">Create Task</Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <Card className="glass-panel overflow-hidden">
        <div className="grid grid-cols-12 gap-4 p-4 text-sm font-medium text-muted-foreground border-b border-border/50 bg-background/50">
          <div className="col-span-5">Task Name</div>
          <div className="col-span-2">Project</div>
          <div className="col-span-2">Status</div>
          <div className="col-span-2">Due Date</div>
          <div className="col-span-1 text-right">Actions</div>
        </div>
        
        <div className="divide-y divide-border/50">
          <AnimatePresence>
            {filteredTasks.length === 0 && !loading ? (
              <div className="p-8 text-center text-muted-foreground">No tasks found.</div>
            ) : (
              filteredTasks.map((task, i) => (
              <motion.div
                key={task.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ delay: i * 0.05 }}
                onClick={() => setSelectedTask(task)}
                className="grid grid-cols-12 gap-4 p-4 items-center hover:bg-black/5 dark:hover:bg-white/5 transition-colors group cursor-pointer"
              >
                <div className="col-span-5 flex items-center gap-3">
                  <Button 
                    variant="ghost" 
                    size="icon" 
                    className={`w-5 h-5 rounded border shrink-0 ${task.status === 'Completed' ? 'bg-accent border-accent text-white' : 'border-border hover:border-accent text-transparent hover:text-accent/50'}`}
                    onClick={(e) => handleMarkComplete(task.id, e)}
                  >
                    <CheckSquare className="w-3 h-3" />
                  </Button>
                  <div>
                    <p className={`font-medium ${task.status === 'Completed' ? 'text-muted-foreground line-through' : 'text-foreground'}`}>
                      {task.title}
                    </p>
                    <div className="flex items-center gap-2 mt-1">
                      <Badge variant="outline" className={`text-[10px] px-1.5 py-0 ${
                        task.priority === 'High' ? 'text-red-400 border-red-400/20 bg-red-400/10' :
                        task.priority === 'Medium' ? 'text-orange-400 border-orange-400/20 bg-orange-400/10' :
                        'text-green-400 border-green-400/20 bg-green-400/10'
                      }`}>
                        {task.priority}
                      </Badge>
                    </div>
                  </div>
                </div>
                
                <div className="col-span-2 text-sm text-muted-foreground truncate">
                  {task.projects?.name || 'No Project'}
                </div>
                
                <div className="col-span-2">
                  <Badge variant="secondary" className="bg-background/50 text-muted-foreground font-normal border border-border/50">
                    {task.status}
                  </Badge>
                </div>
                
                <div className="col-span-2 flex items-center gap-1 text-sm text-muted-foreground">
                  <Clock className="w-3 h-3" />
                  <span className={task.due === 'Today' || task.due === 'Overdue' ? 'text-red-400' : ''}>{task.due}</span>
                </div>
                
                <div className="col-span-1 flex justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground" onClick={(e) => e.stopPropagation()}>
                        <MoreHorizontal className="w-4 h-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48 glass">
                      <DropdownMenuItem onClick={(e) => { e.stopPropagation(); setSelectedTask(task); }}>
                        <ArrowRight className="w-4 h-4 mr-2" /> Open Task
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={(e) => { e.stopPropagation(); setTaskToEdit(task); setIsEditOpen(true); }}>
                        <Pencil className="w-4 h-4 mr-2" /> Edit Task
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={(e) => { e.stopPropagation(); handleMarkComplete(task.id); }}>
                        <CheckSquare className="w-4 h-4 mr-2" /> Mark {task.status === 'Completed' ? 'Incomplete' : 'Complete'}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={(e) => { e.stopPropagation(); handleDuplicate(task); }}>
                        <Copy className="w-4 h-4 mr-2" /> Duplicate
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={(e) => { e.stopPropagation(); handleArchive(task.id); }}>
                        <Archive className="w-4 h-4 mr-2" /> Archive
                      </DropdownMenuItem>
                      <DropdownMenuItem className="text-red-500 hover:text-red-600 focus:text-red-600 focus:bg-red-500/10" onClick={(e) => { e.stopPropagation(); setTaskToDelete(task); }}>
                        <Trash className="w-4 h-4 mr-2" /> Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </motion.div>
              ))
            )}
          </AnimatePresence>
        </div>
      </Card>

      <TaskDetailSheet
        task={selectedTask}
        onClose={() => setSelectedTask(null)}
        onUpdate={(updatedTask) => {
          setSelectedTask(updatedTask);
          setTasks(tasks.map(t => t.id === updatedTask.id ? { ...t, ...updatedTask } : t));
        }}
        onDelete={(task) => setTaskToDelete(task)}
        onDuplicate={handleDuplicate}
        onArchive={(task) => handleArchive(task.id)}
        workspaceMembers={workspaceMembers}
        activeWorkspace={activeWorkspace}
        userProfile={userProfile}
      />

      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent className="glass text-foreground max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl font-semibold text-foreground">Edit Task</DialogTitle>
          </DialogHeader>
          {taskToEdit && (
            <div className="grid grid-cols-2 gap-6 pt-4">
              <div className="col-span-2 space-y-2">
                <Label>Task Title <span className="text-red-500">*</span></Label>
                <Input value={taskToEdit.title} onChange={e => setTaskToEdit({...taskToEdit, title: e.target.value})} className="bg-background/50 border-border/50 text-foreground" />
              </div>
              <div className="space-y-2">
                <Label>Status</Label>
                <select 
                  value={taskToEdit.status} 
                  onChange={e => setTaskToEdit({...taskToEdit, status: e.target.value})}
                  className="flex h-10 w-full rounded-md border border-border/50 bg-background/50 px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <option value="To Do">To Do</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Review">Review</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label>Priority</Label>
                <select 
                  value={taskToEdit.priority} 
                  onChange={e => setTaskToEdit({...taskToEdit, priority: e.target.value})}
                  className="flex h-10 w-full rounded-md border border-border/50 bg-background/50 px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                  <option value="Urgent">Urgent</option>
                </select>
              </div>
              <div className="col-span-2 space-y-2">
                <Label>Due Date</Label>
                <Input type="date" value={taskToEdit.due_date ? taskToEdit.due_date.split('T')[0] : ''} onChange={e => setTaskToEdit({...taskToEdit, due_date: e.target.value})} className="bg-background/50 border-border/50 text-foreground" />
              </div>
              <div className="col-span-2 space-y-2">
                <Label>Description</Label>
                <Textarea 
                  value={taskToEdit.description || ''} 
                  onChange={e => setTaskToEdit({...taskToEdit, description: e.target.value})}
                  className="flex min-h-[80px] w-full rounded-md border border-border/50 bg-background/50 px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" 
                />
              </div>
              <div className="col-span-2 flex justify-end gap-3 pt-4 border-t border-border/50 mt-4">
                <Button variant="outline" onClick={() => setIsEditOpen(false)}>Cancel</Button>
                <Button onClick={handleEditTask} className="bg-primary hover:bg-primary/90 text-white">Save Changes</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      
      <AlertDialog open={!!taskToDelete} onOpenChange={(open) => !open && setTaskToDelete(null)}>
        <AlertDialogContent className="glass text-foreground">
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
    </>
  );
}
