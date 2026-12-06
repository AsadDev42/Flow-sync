import ProjectTaskReferences from "@/components/projects/ProjectTaskReferences";
import { backendMode } from "@/lib/backend";
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, FolderKanban, ListTodo, Users, CalendarDays, Plus, Pencil, ArrowUpRight } from 'lucide-react';
import { db, computeProjectProgress } from '@/lib/db';
import { useWorkspace } from '@/contexts/WorkspaceContext';
import { projectAccess, isProjectVisible } from '@/lib/projectAccess';
import { PageContainer, PageHeader, EmptyState, StatCard } from '@/components/ui/page-shell';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { toast } from 'sonner';
export default function ProjectWorkspace() {
  const { projectId } = useParams(); const navigate = useNavigate();
  const { activeWorkspace, userProfile, userRole, rolePermissions, teamMembers, setSelectedProjectId } = useWorkspace();
  const access = projectAccess(userRole, rolePermissions[userRole]);
  const [project, setProject] = useState<any>(null); const [tasks, setTasks] = useState<any[]>([]); const [members, setMembers] = useState<any[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const [tab, setTab] = useState('overview'); const [taskOpen, setTaskOpen] = useState(false); const [title, setTitle] = useState(''); const [assignee, setAssignee] = useState(''); const [addMember, setAddMember] = useState(''); const [busy, setBusy] = useState(false);
  const loadRequest = useRef(0);
  async function load() {
    const request = ++loadRequest.current;
    if (!activeWorkspace || !projectId) return;
    setLoading(true); setError('');
    try {
      const list = await db.projects.list(activeWorkspace.id); const p = list.find(r => r.id === projectId); if (!p) throw new Error('Project not found in this workspace.');
      const [t, m] = await Promise.all([db.tasks.list(projectId), db.projects.members.list(projectId)]);
      if (!isProjectVisible({ ...p, project_members: m }, userProfile.id, access.viewAll, t.filter(r => r.assignee_id === userProfile.id).map(r => r.project_id))) throw new Error('This project is not assigned to you.');
      if (request !== loadRequest.current) return;
      setProject(p); setTasks(t || []); setMembers(m || []);
    } catch (e: any) { if (request === loadRequest.current) { setError(e.message); setProject(null); } }
    finally { if (request === loadRequest.current) setLoading(false); }
  }
  useEffect(() => { setProject(null); setTasks([]); setMembers([]); setTab('overview'); setTaskOpen(false); setAddMember(''); void load(); return () => { ++loadRequest.current; }; }, [projectId, activeWorkspace?.id, userRole, userProfile.id, access.viewAll]);
  const board = (taskId?: string) => { setSelectedProjectId(projectId!); navigate(`/kanban?project=${encodeURIComponent(projectId!)}${taskId ? '&task=' + encodeURIComponent(taskId) : ''}`); };
  const progress = computeProjectProgress(tasks);
  if (loading) return <p role="status" className="py-12 text-sm text-muted-foreground">Loading project workspace…</p>;
  if (!project || error) return <EmptyState icon={FolderKanban} title="Project unavailable" description={error} action={<Button asChild><Link to="/projects">Back to projects</Link></Button>} />;
  return <PageContainer><Link to="/projects" className="text-xs text-muted-foreground inline-flex items-center gap-2 hover:text-primary"><ArrowLeft className="w-3.5 h-3.5" /> All projects</Link>
    <PageHeader title={project.name} description={project.description || 'Your team’s shared project workspace.'} badge={<Badge variant="secondary">{project.is_archived ? 'Archived' : project.status}</Badge>} actions={<>{access.edit && <Button variant="outline" onClick={() => navigate(`/projects?project=${encodeURIComponent(project.id)}&edit=${encodeURIComponent(project.id)}`)}><Pencil /> Edit project</Button>}<Button onClick={() => board()}><FolderKanban /> Open task board</Button></>} />
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-4"><StatCard label="Total tasks" value={progress.total} icon={ListTodo} /><StatCard label="Completed" value={progress.done} icon={FolderKanban} /><StatCard label="Members" value={members.length} icon={Users} /><StatCard label="Due date" value={<span className="text-base">{project.due_date ? new Date(project.due_date).toLocaleDateString() : 'Not scheduled'}</span>} icon={CalendarDays} /></div>
    <Tabs value={tab} onValueChange={setTab}><TabsList><TabsTrigger value="overview">Overview</TabsTrigger><TabsTrigger value="tasks">Tasks · {tasks.length}</TabsTrigger><TabsTrigger value="members">Members · {members.length}</TabsTrigger></TabsList>
      <TabsContent value="overview" className="mt-5 grid lg:grid-cols-[2fr_1fr] gap-5"><Card className="p-6 space-y-5"><h2 className="text-base font-semibold">Project overview</h2><p className="text-sm text-muted-foreground whitespace-pre-wrap leading-7">{project.description || 'Add a description so everyone knows what success looks like.'}</p><div className="border-t border-border pt-5"><div className="flex justify-between text-xs mb-3"><span>Delivery progress</span><span className="font-semibold">{progress.percent}%</span></div><Progress value={progress.percent} /><p className="text-xs text-muted-foreground mt-2">{progress.done} of {progress.total} tasks complete</p></div><div className="flex flex-wrap gap-2">{[...new Set(tasks.map(t => t.status))].map(status => <Badge key={String(status)} variant="outline">{status}: {tasks.filter(t => t.status === status).length}</Badge>)}</div></Card><Card className="p-6"><h2 className="text-base font-semibold mb-4">Next steps</h2><div className="space-y-2"><Button variant="outline" className="w-full justify-between" onClick={() => setTab('tasks')}>Review project tasks <ArrowUpRight /></Button><Button variant="outline" className="w-full justify-between" onClick={() => setTab('members')}>View project members <Users /></Button>{access.tasks && !project.is_archived && <Button className="w-full justify-start" onClick={() => { setTitle(''); setTaskOpen(true); }}><Plus /> Create first or next task</Button>}</div><p className="text-xs text-muted-foreground leading-relaxed mt-5">{userRole === 'Client' ? 'Client view: review the work and team assigned to this project.' : 'Use the task board to prioritize, assign, and move work through your workflow.'}</p></Card></TabsContent>
      <TabsContent value="tasks" className="mt-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Project tasks</h2>
          {access.tasks && !project.is_archived && (
            <Button size="sm" onClick={() => { setTitle(''); setTaskOpen(true); }}><Plus /> New task</Button>
          )}
        </div>
        {tasks.length ? (
          <Card className="divide-y divide-border">
            {tasks.map(t => (
              <button key={t.id} onClick={() => board(t.id)} className="flex w-full flex-wrap items-center gap-3 p-4 text-left hover:bg-muted/40">
                <span className="min-w-[150px] flex-1 break-words text-sm font-medium">{t.title}</span>
                <Badge variant="outline">{t.status}</Badge>
                <span className="text-xs text-muted-foreground">{teamMembers.find(m => m.id === t.assignee_id)?.name || 'Unassigned'}</span>
                <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
              </button>
            ))}
          </Card>
        ) : <EmptyState icon={ListTodo} title="No tasks yet" description="Create a task to turn this project into actionable work." />}
        {backendMode === "local" && access.tasks && !project.is_archived && project.id === projectId && project.workspace_id === activeWorkspace?.id && userProfile.id && (
          <ProjectTaskReferences key={JSON.stringify([activeWorkspace.id, userProfile.id, userRole, project.id])}
            workspaceId={activeWorkspace.id} userId={userProfile.id} targetId={project.id} viewAll={access.viewAll} />
        )}
      </TabsContent>
      <TabsContent value="members" className="mt-5 space-y-4">{access.members && <div className="flex flex-wrap gap-2"><select aria-label="Add project member" className="border border-input rounded-lg bg-card px-3 h-9 text-sm" value={addMember} onChange={e => setAddMember(e.target.value)}><option value="">Select a team member</option>{teamMembers.filter(m => !m.inviteId && !members.some(r => r.user_id === m.id)).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select><Button disabled={!addMember || busy} onClick={async () => { setBusy(true); try { await db.projects.members.add(project.id, addMember, activeWorkspace!.id); setAddMember(''); await load(); toast.success('Member added.'); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); } }}>Add member</Button></div>}{members.length ? <Card className="divide-y divide-border">{members.map(m => { const person = teamMembers.find(p => p.id === m.user_id); return <div key={m.id || m.user_id} className="flex items-center gap-3 p-4"><span className="rounded-full w-9 h-9 bg-primary/10 text-primary flex items-center justify-center text-xs font-semibold">{(person?.name || m.profiles?.name || 'TM').split(' ').map(s => s[0]).join('').slice(0, 2)}</span><div className="flex-1"><p className="text-sm font-medium">{person?.name || m.profiles?.name || 'Team member'}</p><p className="text-xs text-muted-foreground">{person?.role || 'Project member'}</p></div>{access.members && <Button size="sm" variant="ghost" disabled={busy} onClick={async () => { setBusy(true); try { await db.projects.members.remove(m.id); await load(); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); } }}>Remove</Button>}</div>; })}</Card> : <EmptyState icon={Users} title="No project members" description={access.members ? 'Add workspace members to build this project team.' : 'An administrator can assign members to this project.'} />}</TabsContent>
    </Tabs>
    <Dialog open={taskOpen} onOpenChange={setTaskOpen}><DialogContent><DialogHeader><DialogTitle>Create project task</DialogTitle><DialogDescription>This task will be added to {project.name}.</DialogDescription></DialogHeader><form className="space-y-4" onSubmit={async e => { e.preventDefault(); if (!access.tasks || busy) return; setBusy(true); try { await db.tasks.create({ title: title.trim(), project_id: project.id, workspace_id: activeWorkspace!.id, status: 'To Do', priority: 'Medium', assignee_id: assignee || userProfile.id, created_by: userProfile.id }); setTaskOpen(false); setTab('tasks'); await load(); toast.success('Task created.'); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); } }}><Label htmlFor="project-task-title">Task title</Label><Input id="project-task-title" required value={title} onChange={e => setTitle(e.target.value)} /><Label htmlFor="project-task-assignee">Assignee</Label><select id="project-task-assignee" value={assignee} onChange={e => setAssignee(e.target.value)} className="w-full border rounded-lg bg-card px-3 h-9 text-sm"><option value="">Assign to me</option>{teamMembers.filter(m => !m.inviteId).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select><DialogFooter><Button disabled={busy || !title.trim()}>{busy ? 'Creating…' : 'Create task'}</Button></DialogFooter></form></DialogContent></Dialog>
  </PageContainer>;
}
