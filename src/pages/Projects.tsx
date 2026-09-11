import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { copyToClipboard } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Plus, MoreHorizontal, Clock, Users, FileText, Activity, MessageSquare, Video, Pencil, Copy, Archive, Trash2, CheckCircle2, AlertTriangle, Sparkles } from "lucide-react";
import { motion } from "framer-motion";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useEffect } from "react";
import { db } from "@/lib/db";
import { toast } from "sonner";

export default function Projects() {
  const navigate = useNavigate();
  const { userRole, activeWorkspace, setSelectedProjectId } = useWorkspace();
  const [projects, setProjects] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [dbError, setDbError] = useState<string | null>(null);

  // Filtering and Sorting state
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [sortBy, setSortBy] = useState("newest");

  useEffect(() => {
    const fetchProjects = async () => {
      if (!activeWorkspace?.id) {
        setProjects([]);
        setLoading(false);
        return;
      }
      try {
        const data = await db.projects.list(activeWorkspace.id);
        setProjects(data || []);
      } catch (err) {
        console.error("Error fetching projects:", err);
        setProjects([]);
      } finally {
        setLoading(false);
      }
    };
    fetchProjects();
  }, [activeWorkspace?.id]);

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [selectedProject, setSelectedProject] = useState<any>(null);
  const [projectToEdit, setProjectToEdit] = useState<any>(null);
  const [projectToDelete, setProjectToDelete] = useState<any>(null);
  
  const [newProject, setNewProject] = useState({ name: "", status: "Planning", due: "", description: "" });
  const [workspaceMembers, setWorkspaceMembers] = useState<any[]>([]);
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [showMemberSelect, setShowMemberSelect] = useState(false);

  useEffect(() => {
    if (isAddOpen && activeWorkspace?.id) {
      const fetchMembers = async () => {
        // We need the organization_id from the workspace to fetch members
        const { data: wsData } = await db.supabase
          .from("workspaces")
          .select("organization_id")
          .eq("id", activeWorkspace.id)
          .single();

        if (wsData?.organization_id) {
          const { data, error } = await db.supabase
            .from("organization_members")
            .select("profile_id, profiles(name, email)")
            .eq("organization_id", wsData.organization_id);
          if (data) setWorkspaceMembers(data);
        }
      };
      fetchMembers();
    }
  }, [isAddOpen, activeWorkspace?.id]);

  const handleAddProject = async () => {
    try {
      if (!activeWorkspace?.id) throw new Error("No active workspace");
      if (!newProject.name.trim()) {
        toast.error("Project name is required");
        return;
      }
      const { data: { user } } = await db.supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");
      
      const payload: any = {
        workspace_id: activeWorkspace.id,
        name: newProject.name.trim(),
        description: newProject.description || null,
        status: newProject.status,
        owner_id: user.id,
        created_by: user.id
      };
      
      const { data: result, error } = await db.supabase
        .from('projects')
        .insert([payload] as any)
        .select();

      if (error) {
        console.error("Project insert error:", JSON.stringify(error));
        if (error.code === '42501' || error.message?.includes('row-level security') || error.message?.includes('policy')) {
          setDbError(`RLS Error: Your user does not have permission to create projects. Please run the SQL fix.`);
        } else if (error.code === 'PGRST204' || error.message?.includes('column')) {
          toast.error(`Schema error: ${error.message}`);
        } else {
          toast.error(`Failed to create project: ${error.message}`);
        }
        return;
      }

      const res = result;
      
      if (selectedMembers.length > 0) {
        await db.supabase.from("project_members").insert(
          selectedMembers.map(uid => ({ project_id: (res as any).id, user_id: uid }))
        );
      }
      
      setProjects(prev => [...prev, { ...(res as any), progress: 0, members: selectedMembers.length || 1 }]);
      setIsAddOpen(false);
      setNewProject({ name: "", status: "Planning", due: "", description: "" });
      setSelectedMembers([]);
      toast.success("Project created successfully");
    } catch (e: any) {
      console.error("Unexpected project creation error:", e);
      toast.error(e.message || "Failed to create project");
    }
  };

  const handleEditProject = async () => {
    try {
      if (!projectToEdit?.id) return;
      const payload: any = {
        name: projectToEdit.name,
        description: projectToEdit.description,
        status: projectToEdit.status,
      };
      // Note: due_date is not in the current projects schema
      const res = await db.projects.update(projectToEdit.id.toString(), payload);
      setProjects(projects.map(p => p.id === projectToEdit.id ? { ...p, ...res } : p));
      setIsEditOpen(false);
      setProjectToEdit(null);
      toast.success("Project updated successfully");
    } catch (e: any) {
      console.error(e);
      toast.error(e.message || "Failed to update project");
    }
  };

  const handleDelete = async () => {
    if (!projectToDelete) return;
    const id = projectToDelete.id;
    try {
      const { error } = await db.supabase.from('projects').delete().eq('id', id.toString());
      if (error) {
        console.error("Delete project error:", error);
        toast.error(`Failed to delete project: ${error.message}`);
        return;
      }
      setProjects(prev => prev.filter(p => p.id !== id));
      if (selectedProject?.id === id) setSelectedProject(null);
      setProjectToDelete(null);
      toast.success("Project deleted");
    } catch (e: any) {
      console.error("Delete project error:", e);
      toast.error(e.message || "Failed to delete project");
    }
  };

  const handleArchive = async (id: number) => {
    try {
      const res = await db.projects.update(id.toString(), { status: "Archived" });
      setProjects(projects.map(p => p.id === id ? { ...p, status: "Archived" } : p));
      toast.success("Project archived");
    } catch (e) {
      toast.error("Failed to archive project");
    }
  };

  const handleDuplicate = async (project: any) => {
    try {
      if (!activeWorkspace?.id) return;
      const { data: { user } } = await db.supabase.auth.getUser();
      const res = await db.projects.create({
        workspace_id: activeWorkspace.id,
        name: `${project.name} (Copy)`,
        description: project.description,
        status: project.status,
        owner_id: user?.id,
        created_by: user?.id
      } as any);
      setProjects([...projects, { ...res, progress: 0, members: 1 }]);
      toast.success("Project duplicated");
    } catch (e) {
      toast.error("Failed to duplicate project");
    }
  };

  const filteredProjects = projects.filter(p => {
    const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase()) || (p.description && p.description.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchesStatus = statusFilter === "All" || p.status === statusFilter;
    return matchesSearch && matchesStatus;
  }).sort((a, b) => {
    if (sortBy === "newest") return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    if (sortBy === "oldest") return new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
    if (sortBy === "name-asc") return a.name.localeCompare(b.name);
    if (sortBy === "name-desc") return b.name.localeCompare(a.name);
    return 0;
  });

  return (
    <div className="space-y-6">
      {dbError && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-5 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-bold text-red-500 mb-1">Database Permission Error — Projects RLS Policy</p>
            <p className="text-sm text-muted-foreground mb-1">
              Your Supabase database has a restrictive Row Level Security policy blocking project creation. Run this one-time SQL fix in your Supabase dashboard.
            </p>
            <p className="text-xs text-muted-foreground mb-3 font-mono bg-red-500/5 border border-red-500/20 rounded px-2 py-1 inline-block">
              new row violates row-level security policy for table "projects"
            </p>
            <div className="flex gap-2 flex-wrap items-center">
              <Button
                size="sm"
                className="bg-red-500 hover:bg-red-600 text-white font-semibold"
                onClick={() => {
                  const masterSQL = `ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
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

INSERT INTO storage.buckets (id, name, public) VALUES ('files','files',true) ON CONFLICT (id) DO UPDATE SET public=true;
SELECT 'All RLS policies fixed!' AS status;`;
                  window.open(`https://supabase.com/dashboard/project/rfprkxtkvlvxxybqibui/sql/new?content=${encodeURIComponent(masterSQL)}`, '_blank');
                }}
              >
                Open Supabase SQL Editor ↗
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="border-red-500/30 text-red-400 hover:bg-red-500/10"
                onClick={() => {
                  const masterSQL = `ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "projects_select_policy" ON public.projects;
DROP POLICY IF EXISTS "projects_insert_policy" ON public.projects;
DROP POLICY IF EXISTS "projects_update_policy" ON public.projects;
DROP POLICY IF EXISTS "projects_delete_policy" ON public.projects;
CREATE POLICY "projects_select_policy" ON public.projects FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "projects_insert_policy" ON public.projects FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "projects_update_policy" ON public.projects FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "projects_delete_policy" ON public.projects FOR DELETE USING (auth.uid() IS NOT NULL);

ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tasks_select_policy" ON public.tasks;
DROP POLICY IF EXISTS "tasks_insert_policy" ON public.tasks;
DROP POLICY IF EXISTS "tasks_update_policy" ON public.tasks;
DROP POLICY IF EXISTS "tasks_delete_policy" ON public.tasks;
CREATE POLICY "tasks_select_policy" ON public.tasks FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "tasks_insert_policy" ON public.tasks FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "tasks_update_policy" ON public.tasks FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "tasks_delete_policy" ON public.tasks FOR DELETE USING (auth.uid() IS NOT NULL);`;
                  copyToClipboard(masterSQL);
                  toast.success("SQL copied — paste it in Supabase SQL Editor and click Run");
                }}
              >
                Copy SQL
              </Button>
              <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setDbError(null)}>Dismiss</Button>
            </div>
            <p className="text-xs text-muted-foreground mt-2">After running the SQL, refresh this page to continue.</p>
          </div>
          <button className="text-muted-foreground hover:text-foreground ml-2 text-lg leading-none" onClick={() => setDbError(null)}>✕</button>
        </div>
      )}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-4xl font-bold tracking-tight text-foreground mb-2">Projects</h1>
          <p className="text-muted-foreground text-lg">Manage and track your team's initiatives.</p>
        </div>
        <div className="flex items-center gap-3">
          <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
            <DialogTrigger asChild>
              <Button className="bg-primary hover:bg-primary/90 text-white gap-2">
                <Plus className="w-4 h-4" /> New Project
              </Button>
            </DialogTrigger>
          <DialogContent className="glass text-foreground max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-xl font-semibold text-foreground">Create New Project</DialogTitle>
              <p className="text-sm text-muted-foreground">Setup a new project workspace, assign team members, and set milestones.</p>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-6 pt-4">
              <div className="col-span-2 space-y-2">
                <Label>Project Name <span className="text-red-500">*</span></Label>
                <Input value={newProject.name} onChange={e => setNewProject({...newProject, name: e.target.value})} placeholder="e.g. Website Redesign Q3" />
              </div>
              
              {/* Client select removed */}

              <div className="space-y-2">
                <Label>Project Status</Label>
                <select 
                  value={newProject.status} 
                  onChange={e => setNewProject({...newProject, status: e.target.value})}
                  className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <option value="Planning">Planning</option>
                  <option value="Active">Active</option>
                  <option value="Review">In Review</option>
                  <option value="On Hold">On Hold</option>
                </select>
              </div>

              <div className="space-y-2">
                <Label>Priority Level</Label>
                <select className="flex h-10 w-full rounded-md border border-border/50 bg-background/50 px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                  <option>Normal</option>
                  <option>High</option>
                  <option>Urgent</option>
                  <option>Low</option>
                </select>
              </div>

              <div className="space-y-2">
                <Label>Due Date</Label>
                <Input type="date" value={newProject.due} onChange={e => setNewProject({...newProject, due: e.target.value})} />
              </div>

              <div className="col-span-2 space-y-2">
                <Label>Assign Team Members</Label>
                <div className="flex gap-2 flex-wrap p-2 border border-border/50 rounded-md bg-background/50 relative">
                  {selectedMembers.map(memberId => {
                    const member = workspaceMembers.find(m => m.profile_id === memberId);
                    return member ? (
                      <Badge key={memberId} variant="secondary" className="bg-primary/10 text-primary cursor-pointer" onClick={() => setSelectedMembers(selectedMembers.filter(id => id !== memberId))}>
                        {member.profiles?.name || member.profiles?.email} ✕
                      </Badge>
                    ) : null;
                  })}
                  <Badge 
                    variant="outline" 
                    className="border-dashed cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                    onClick={() => setShowMemberSelect(!showMemberSelect)}
                  >
                    + Add Member
                  </Badge>
                  {showMemberSelect && (
                    <div className="absolute top-full left-0 mt-1 w-full bg-background border border-border/50 rounded-md shadow-lg z-10 max-h-48 overflow-y-auto">
                      {workspaceMembers.filter(m => !selectedMembers.includes(m.profile_id)).map(member => (
                        <div 
                          key={member.profile_id} 
                          className="p-2 hover:bg-muted cursor-pointer text-sm"
                          onClick={() => {
                            setSelectedMembers([...selectedMembers, member.profile_id]);
                            setShowMemberSelect(false);
                          }}
                        >
                          {member.profiles?.name || member.profiles?.email}
                        </div>
                      ))}
                      {workspaceMembers.filter(m => !selectedMembers.includes(m.profile_id)).length === 0 && (
                        <div className="p-2 text-muted-foreground text-sm">No more members to add</div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="col-span-2 space-y-2">
                <Label>Project Description</Label>
                <Textarea value={newProject.description} onChange={e => setNewProject({...newProject, description: e.target.value})} className="min-h-[100px]" placeholder="Describe the project goals, scope, and deliverables..." />
              </div>
            </div>
            <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-border/50">
              <Button variant="outline" onClick={() => setIsAddOpen(false)}>Cancel</Button>
              <Button onClick={handleAddProject} className="bg-primary hover:bg-primary/90 text-white px-8">Create Project</Button>
            </div>
          </DialogContent>
        </Dialog>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-4 mb-6">
        <Input 
          placeholder="Search projects..." 
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          className="max-w-xs bg-background/50"
        />
        <select 
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
          className="flex h-10 rounded-md border border-border/50 bg-background/50 px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <option value="All">All Statuses</option>
          <option value="Planning">Planning</option>
          <option value="Active">Active</option>
          <option value="Review">In Review</option>
          <option value="On Hold">On Hold</option>
          <option value="Archived">Archived</option>
        </select>

        <select 
          value={sortBy}
          onChange={e => setSortBy(e.target.value)}
          className="flex h-10 rounded-md border border-border/50 bg-background/50 px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest First</option>
          <option value="name-asc">Name (A-Z)</option>
          <option value="name-desc">Name (Z-A)</option>
        </select>
      </div>

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {filteredProjects.length === 0 && !loading ? (
           <div className="col-span-full text-center p-12 glass-panel rounded-[24px] border border-dashed border-border/50">
             <h3 className="text-lg font-medium text-foreground mb-2">No Projects Found</h3>
             <p className="text-muted-foreground text-sm mb-4">Try adjusting your filters or create a new project.</p>
             <Button onClick={() => setIsAddOpen(true)}>Create Project</Button>
           </div>
        ) : (
          filteredProjects.map((project, i) => (
            <motion.div
              key={project.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.1 }}
            >
              <Card 
                className="p-6 glass-panel hover:border-primary/50 transition-colors cursor-pointer group"
                onClick={() => {
                  setSelectedProjectId(project.id);
                  navigate('/kanban');
                }}
              >
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <Badge variant="outline" className={`mb-3 ${
                      project.status === 'Active' ? 'bg-blue-500/10 text-blue-500 border-blue-500/20' :
                      project.status === 'Review' ? 'bg-orange-500/10 text-orange-500 border-orange-500/20' :
                      'bg-primary/10 text-primary border-primary/20'
                    }`}>
                      {project.status || 'Active'}
                    </Badge>
                    <h3 className="text-xl font-semibold text-foreground group-hover:text-primary transition-colors">{project.name}</h3>
                    <p className="text-xs text-muted-foreground mt-1">Internal</p>
                  </div>
                  
                  <div onClick={e => e.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-foreground">
                          <MoreHorizontal className="w-5 h-5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="glass text-foreground w-48">
                        <DropdownMenuItem className="hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer" onClick={async () => {
                          try {
                            toast.info("Generating project summary...");
                            const { generateAIResponse } = await import('@/lib/ai');
                            const res = await generateAIResponse(`Summarize the status and details of this project: Name: ${project.name}, Status: ${project.status}, Description: ${project.description || 'None'}`, activeWorkspace?.id || '');
                            toast(res, { duration: 15000 });
                          } catch(e: any) { toast.error(e.message); }
                        }}>
                          <Sparkles className="w-4 h-4 mr-2 text-primary" /> AI Summary
                        </DropdownMenuItem>
                        <DropdownMenuItem className="hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer" onClick={() => {
                          setProjectToEdit(project);
                          setIsEditOpen(true);
                        }}>
                          <Pencil className="w-4 h-4 mr-2" /> Edit Project
                        </DropdownMenuItem>
                        <DropdownMenuItem className="hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer" onClick={() => handleDuplicate(project)}>
                          <Copy className="w-4 h-4 mr-2" /> Duplicate
                        </DropdownMenuItem>
                        <DropdownMenuItem className="hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer" onClick={() => {
                          setProjectToEdit(project);
                          setIsEditOpen(true);
                        }}>
                          <CheckCircle2 className="w-4 h-4 mr-2" /> Change Status
                        </DropdownMenuItem>
                        <DropdownMenuSeparator className="bg-border/50" />
                        <DropdownMenuItem className="hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer" onClick={() => handleArchive(project.id)}>
                          <Archive className="w-4 h-4 mr-2" /> Archive
                        </DropdownMenuItem>
                        <DropdownMenuItem className="text-red-500 hover:bg-red-500/10 cursor-pointer" onClick={() => setProjectToDelete(project)}>
                          <Trash2 className="w-4 h-4 mr-2" /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <div className="flex justify-between text-sm mb-2">
                      <span className="text-muted-foreground">Progress</span>
                      <span className="text-white font-medium">{project.progress || 0}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-white/5 overflow-hidden">
                      <div 
                        className="h-full bg-gradient-to-r from-primary to-secondary rounded-full" 
                        style={{ width: `${project.progress || 0}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-4 border-t border-white/5">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Users className="w-4 h-4" />
                      <span>{project.members || 1} members</span>
                    </div>
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Clock className="w-4 h-4" />
                      <span>{project.due_date ? new Date(project.due_date).toLocaleDateString() : 'No date'}</span>
                    </div>
                  </div>
                </div>
              </Card>
            </motion.div>
          ))
        )}
      </div>



      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent className="glass text-foreground max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl font-semibold text-foreground">Edit Project</DialogTitle>
          </DialogHeader>
          {projectToEdit && (
            <div className="grid grid-cols-2 gap-6 pt-4">
              <div className="col-span-2 space-y-2">
                <Label>Project Name <span className="text-red-500">*</span></Label>
                <Input value={projectToEdit.name} onChange={e => setProjectToEdit({...projectToEdit, name: e.target.value})} className="bg-background/50 border-border/50 text-foreground" />
              </div>
              <div className="space-y-2">
                <Label>Project Status</Label>
                <select 
                  value={projectToEdit.status} 
                  onChange={e => setProjectToEdit({...projectToEdit, status: e.target.value})}
                  className="flex h-10 w-full rounded-md border border-border/50 bg-background/50 px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <option value="Planning">Planning</option>
                  <option value="Active">Active</option>
                  <option value="Review">In Review</option>
                  <option value="On Hold">On Hold</option>
                </select>
              </div>
              <div className="col-span-2 space-y-2">
                <Label>Description</Label>
                <textarea 
                  value={projectToEdit.description || ''} 
                  onChange={e => setProjectToEdit({...projectToEdit, description: e.target.value})}
                  className="flex min-h-[80px] w-full rounded-md border border-border/50 bg-background/50 px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" 
                />
              </div>
              <div className="col-span-2 flex justify-end gap-3 pt-4 border-t border-border/50 mt-4">
                <Button variant="outline" onClick={() => setIsEditOpen(false)}>Cancel</Button>
                <Button onClick={handleEditProject} className="bg-primary hover:bg-primary/90 text-white">Save Changes</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      
      <AlertDialog open={!!projectToDelete} onOpenChange={(open) => !open && setProjectToDelete(null)}>
        <AlertDialogContent className="glass text-foreground">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Project</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete "{projectToDelete?.name}"? This action cannot be undone.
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
