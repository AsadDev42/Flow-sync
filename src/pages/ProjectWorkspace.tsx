import ProjectDiscussion from "@/components/projects/ProjectDiscussion";
import { ProjectFinances } from "@/components/projects/ProjectFinances";
import { canUseLocalProjectFinance } from "@/lib/backend/localProjectFinance";
import ProjectTaskReferences from "@/components/projects/ProjectTaskReferences";
import { backendMode } from "@/lib/backend";
import { isOverdueTask, taskDateLocal } from "@/lib/taskStatus";
import { taskStage } from "@/lib/taskWorkflow";
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, FolderKanban, ListTodo, Users, CalendarDays, Plus, Pencil, ArrowUpRight, MessageSquare } from 'lucide-react';
import { db, computeProjectProgress } from '@/lib/db';
import { useWorkspace } from '@/contexts/WorkspaceContext';
import { projectAccess, isProjectVisible } from '@/lib/projectAccess';
import { PageContainer, PageHeader, EmptyState, StatCard } from '@/components/ui/page-shell';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { toast } from 'sonner';
const TASK_FOCUS_CHOICES = [
  ['all', 'All tasks'], ['mine', 'My open tasks'], ['overdue', 'Overdue'], ['review', 'Needs review'],
] as const;
type TaskFocus = (typeof TASK_FOCUS_CHOICES)[number][0];

export default function ProjectWorkspace() {
  const { projectId } = useParams(); const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const focus: TaskFocus = TASK_FOCUS_CHOICES.find(([id]) => id === params.get('focus'))?.[0] ?? 'all';
  const { activeWorkspace, userProfile, userRole, rolePermissions, teamMembers, setSelectedProjectId } = useWorkspace();
  const tabParam = params.get('tab');
  const discussionAvailable = backendMode === 'local' && userRole !== 'Client';
  const financesAvailable = backendMode === 'local' && canUseLocalProjectFinance(userRole);
  const tab = tabParam === 'tasks' || tabParam === 'members' || (tabParam === 'discussion' && discussionAvailable) || (tabParam === 'finances' && financesAvailable) ? tabParam : 'overview';
  const setTab = (nextTab: string) => {
    if (nextTab !== 'overview' && nextTab !== 'tasks' && nextTab !== 'members' && !(nextTab === 'discussion' && discussionAvailable) && !(nextTab === 'finances' && financesAvailable)) return;
    setParams(previous => {
      const next = new URLSearchParams(previous);
      if (nextTab === 'overview') next.delete('tab');
      else next.set('tab', nextTab);
      if (nextTab !== 'discussion') next.delete('comment');
      return next;
    }, { replace: true });
  };
  const access = projectAccess(userRole, rolePermissions[userRole]);
  const [project, setProject] = useState<any>(null); const [tasks, setTasks] = useState<any[]>([]); const [members, setMembers] = useState<any[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const [addMember, setAddMember] = useState(''); const [busy, setBusy] = useState(false);
  const [taskSearch, setTaskSearch] = useState('');
  const [taskLimit, setTaskLimit] = useState(30);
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
  useEffect(() => { setProject(null); setTasks([]); setMembers([]); setAddMember(''); setTaskSearch(''); setTaskLimit(30); void load(); return () => { ++loadRequest.current; }; }, [projectId, activeWorkspace?.id, userRole, userProfile.id, access.viewAll]);
  useEffect(() => { setTaskLimit(30); }, [focus]);
  const board = () => { setSelectedProjectId(projectId!); navigate(`/kanban?project=${encodeURIComponent(projectId!)}`); };
  const setFocus = (choice: TaskFocus) => {
    setTaskLimit(30);
    setParams(previous => {
      const next = new URLSearchParams(previous);
      next.set('tab', 'tasks');
      if (choice === 'all') next.delete('focus');
      else next.set('focus', choice);
      return next;
    }, { replace: true });
  };
  const progress = computeProjectProgress(tasks);
  if (loading) return <p role="status" className="py-12 text-sm text-muted-foreground">Loading project workspace…</p>;
  if (!project || error) return <EmptyState icon={FolderKanban} title="Project unavailable" description={error} action={<Button asChild><Link to="/projects">Back to projects</Link></Button>} />;
  const search = taskSearch.trim().toLowerCase();
  const names = new Map(teamMembers.map(member => [member.id, member.name]));
  const now = new Date();
  const overdue = (task: any) => taskStage(task.status) !== 'Done' && isOverdueTask(task, now);
  const overdueCount = tasks.filter(overdue).length;
  const upcomingTasks = tasks
    .filter((task) => taskStage(task.status) !== 'Done' && task.due_date && !overdue(task))
    .map((task) => ({ task, date: taskDateLocal(task.due_date) }))
    .filter(({ date }) => Number.isFinite(date.getTime()))
    .sort((a, b) => a.date.getTime() - b.date.getTime() || String(a.task.title).localeCompare(String(b.task.title)))
    .slice(0, 3);
  const visibleTasks = tasks.filter(task => {
    const stage = taskStage(task.status);
    if (focus === 'mine' && (!userProfile.id || task.assignee_id !== userProfile.id || stage === 'Done')) return false;
    if (focus === 'overdue' && !overdue(task)) return false;
    if (focus === 'review' && stage !== 'In Review') return false;
    return !search || [task.title, task.status, names.get(task.assignee_id)].some(value => value?.toLowerCase().includes(search));
  });
  const taskLink = (details: Record<string, string>) => '/tasks?' + new URLSearchParams({
    project: project.id, from: 'project', ...details, ...(focus === 'all' ? {} : { projectFocus: focus }),
  });
  const newTaskLink = taskLink({ new: '1' });
  const compactStat = "min-w-0 p-3 sm:p-5 [&>div:first-child>div]:shrink-0 [&>div:first-child>div]:size-6 sm:[&>div:first-child>div]:size-8";
  return <PageContainer><Link to="/projects" className="text-xs text-muted-foreground inline-flex items-center gap-2 hover:text-primary"><ArrowLeft className="w-3.5 h-3.5" /> All projects</Link>
    <PageHeader className="[overflow-wrap:anywhere]" title={project.name} description={project.description || 'Your team’s shared project workspace.'} badge={<Badge variant="secondary">{project.is_archived ? 'Archived' : project.status}</Badge>} actions={<>{access.edit && <Button variant="outline" onClick={() => navigate(`/projects?project=${encodeURIComponent(project.id)}&edit=${encodeURIComponent(project.id)}`)}><Pencil /> Edit project</Button>}<Button onClick={() => board()}><FolderKanban /> Open task board</Button></>} />
    <section aria-label="Project at a glance" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      <StatCard className={compactStat} label="Total tasks" value={progress.total} icon={ListTodo} />
      <StatCard className={compactStat} label="Completed" value={progress.done} icon={FolderKanban} />
      <StatCard className={compactStat} label="Members" value={members.length} icon={Users} />
      <StatCard className={compactStat} label="Due date" value={<span className="text-base leading-snug">{project.due_date ? taskDateLocal(project.due_date).toLocaleDateString() : 'Not scheduled'}</span>} icon={CalendarDays} />
    </section>
    <Tabs value={tab} onValueChange={setTab}><TabsList className="h-auto max-w-full flex-wrap justify-start"><TabsTrigger value="overview">Overview</TabsTrigger><TabsTrigger value="tasks">Tasks · {tasks.length}</TabsTrigger><TabsTrigger value="members">Members · {members.length}</TabsTrigger>{discussionAvailable && <TabsTrigger value="discussion">Discussion</TabsTrigger>}{financesAvailable && <TabsTrigger value="finances">Finances</TabsTrigger>}</TabsList>
      <TabsContent value="overview" className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(14rem,1fr)]"><Card className="p-6 space-y-5"><h2 className="text-base font-semibold">Project overview</h2><p className="text-sm text-muted-foreground whitespace-pre-wrap leading-7 [overflow-wrap:anywhere]">{project.description || 'Add a description so everyone knows what success looks like.'}</p><div className="border-t border-border pt-5"><div className="flex justify-between text-xs mb-3"><span>Delivery progress</span><span className="font-semibold">{progress.percent}%</span></div><Progress aria-label={`${project.name} progress`} value={progress.percent} /><p className="text-xs text-muted-foreground mt-2">{progress.done} of {progress.total} tasks complete</p></div>{overdueCount > 0 && (
        <Button variant="outline" className="w-full justify-between gap-2" asChild>
          <Link to={`/projects/${encodeURIComponent(project.id)}?tab=tasks&focus=overdue`}>
            <span>{overdueCount} overdue {overdueCount === 1 ? 'task' : 'tasks'}</span><ArrowUpRight aria-hidden />
          </Link>
        </Button>
      )}<div className="flex flex-wrap gap-2">{[...new Set(tasks.map(t => t.status))].map(status => <Badge key={String(status)} variant="outline">{status}: {tasks.filter(t => t.status === status).length}</Badge>)}</div>
        <section aria-labelledby="project-upcoming" className="space-y-2 border-t border-border pt-5">
          <h3 id="project-upcoming" className="text-sm font-semibold text-foreground">Upcoming deadlines</h3>
          {upcomingTasks.length ? <ul className="divide-y divide-border rounded-lg border border-border">
            {upcomingTasks.map(({ task, date }) => (
              <li key={task.id}>
                <Link to={taskLink({ task: task.id })} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-3 py-2.5 text-sm hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                  <span className="min-w-0 flex-[1_1_9rem] font-medium [overflow-wrap:anywhere]">{task.title}</span>
                  <span className="text-xs text-muted-foreground">{date.toLocaleDateString(undefined, { dateStyle: 'medium' })}</span>
                  <ArrowUpRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul> : <p className="text-xs leading-relaxed text-muted-foreground">No open tasks have an upcoming due date.</p>}
        </section>
      </Card><Card className="p-6"><h2 className="text-base font-semibold mb-4">Next steps</h2><div className="space-y-2"><Button variant="outline" className="w-full justify-between" onClick={() => setTab('tasks')}>Review project tasks <ArrowUpRight /></Button><Button variant="outline" className="w-full justify-between" onClick={() => setTab('members')}>View project members <Users /></Button>{discussionAvailable && <Button variant="outline" className="w-full justify-between gap-2" onClick={() => setTab('discussion')}>Open project discussion <MessageSquare aria-hidden /></Button>}{access.tasks && !project.is_archived && <Button className="w-full justify-start" asChild><Link to={newTaskLink}><Plus /> Create first or next task</Link></Button>}</div><p className="text-xs text-muted-foreground leading-relaxed mt-5">{userRole === 'Client' ? 'Client view: review the work and team assigned to this project.' : 'Use the task board to prioritize, assign, and move work through your workflow.'}</p></Card></TabsContent>
      <TabsContent value="tasks" className="mt-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Project tasks</h2>
          {access.tasks && !project.is_archived && (
            <Button size="sm" asChild><Link to={newTaskLink}><Plus /> New task</Link></Button>
          )}
        </div>
        {tasks.length > 0 && <div className="space-y-2">
          <div className="grid grid-cols-1 gap-2 min-[450px]:grid-cols-[minmax(0,24rem)_minmax(9rem,12rem)]">
            <Input value={taskSearch} aria-label="Search project tasks" placeholder="Search project tasks…"
              onChange={event => { setTaskSearch(event.target.value); setTaskLimit(30); }} />
            <select aria-label="Focus project tasks" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              value={focus} onChange={event => {
                const choice = TASK_FOCUS_CHOICES.find(([id]) => id === event.target.value);
                if (choice) setFocus(choice[0]);
              }}>
              {TASK_FOCUS_CHOICES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </div>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            Showing {Math.min(visibleTasks.length, taskLimit)} of {visibleTasks.length} {search || focus !== 'all' ? 'matching tasks' : 'tasks'}
          </p>
        </div>}
        {visibleTasks.length ? (
          <Card className="divide-y divide-border">
            {visibleTasks.slice(0, taskLimit).map(t => (
              <Link key={t.id} to={taskLink({ task: t.id })} className="flex w-full flex-wrap items-center gap-3 p-4 text-left hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                <span className="min-w-0 flex-[1_1_10rem] text-sm font-medium [overflow-wrap:anywhere]">{t.title}</span>
                <Badge variant="outline">{t.status}</Badge>
                <span className="min-w-0 max-w-full text-xs text-muted-foreground [overflow-wrap:anywhere]">{names.get(t.assignee_id) || 'Unassigned'}</span>
                <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
              </Link>
            ))}
          </Card>
        ) : tasks.length > 0 && (search || focus !== 'all') ? <EmptyState icon={ListTodo} title="No matching tasks" description="Try a different search or focus." action={<Button variant="outline" onClick={() => { setTaskSearch(''); setFocus('all'); }}>Clear filters</Button>} />
          : <EmptyState icon={ListTodo} title="No tasks yet" description="Create a task to turn this project into actionable work." />}
        {visibleTasks.length > taskLimit && <Button variant="outline" onClick={() => setTaskLimit(limit => limit + 30)}>Show more project tasks</Button>}
        {backendMode === "local" && access.tasks && !project.is_archived && project.id === projectId && project.workspace_id === activeWorkspace?.id && userProfile.id && (
          <ProjectTaskReferences key={JSON.stringify([activeWorkspace.id, userProfile.id, userRole, project.id])}
            workspaceId={activeWorkspace.id} userId={userProfile.id} targetId={project.id} viewAll={access.viewAll} />
        )}
      </TabsContent>
      {discussionAvailable && project.id === projectId && project.workspace_id === activeWorkspace?.id && <TabsContent value="discussion" className="mt-5">
        <ProjectDiscussion key={JSON.stringify([activeWorkspace.id, userProfile.id, userRole, project.id])}
          workspaceId={activeWorkspace.id} projectId={project.id} commentId={params.get('comment') ?? undefined} />
      </TabsContent>}
      {financesAvailable && activeWorkspace && project.id === projectId && project.workspace_id === activeWorkspace.id && <TabsContent value="finances" className="mt-5">
        <ProjectFinances key={JSON.stringify([activeWorkspace.id, userProfile.id, userRole, project.id])}
          workspaceId={activeWorkspace.id} projectId={project.id} actorId={userProfile.id} />
      </TabsContent>}
      <TabsContent value="members" className="mt-5 space-y-4">{access.members && <div className="flex flex-wrap gap-2"><select aria-label="Add project member" className="h-9 min-w-0 max-w-full rounded-lg border border-input bg-card px-3 text-sm" value={addMember} onChange={e => setAddMember(e.target.value)}><option value="">Select a team member</option>{teamMembers.filter(m => !m.inviteId && m.status !== "Suspended" && m.status !== "Pending" && !members.some(r => r.user_id === m.id)).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select><Button disabled={!addMember || busy} onClick={async () => { setBusy(true); try { await db.projects.members.add(project.id, addMember, activeWorkspace!.id); setAddMember(''); await load(); toast.success('Member added.'); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); } }}>Add member</Button></div>}{members.length ? <Card className="divide-y divide-border">{members.map(m => { const person = teamMembers.find(p => p.id === m.user_id); return <div key={m.id || m.user_id} className="flex items-center gap-3 p-4"><span className="h-9 w-9 shrink-0 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs font-semibold">{(person?.name || m.profiles?.name || 'TM').split(' ').map(s => s[0]).join('').slice(0, 2)}</span><div className="min-w-0 flex-1"><p className="text-sm font-medium [overflow-wrap:anywhere]">{person?.name || m.profiles?.name || 'Team member'}</p><p className="text-xs text-muted-foreground">{person?.role || 'Project member'}</p></div>{access.members && <Button size="sm" variant="ghost" className="shrink-0" aria-label={`Remove ${person?.name || m.profiles?.name || "team member"} from project`} disabled={busy} onClick={async () => { setBusy(true); try { await db.projects.members.remove(m.id); await load(); } catch (e: any) { toast.error(e.message); } finally { setBusy(false); } }}>Remove</Button>}</div>; })}</Card> : <EmptyState icon={Users} title="No project members" description={access.members ? 'Add workspace members to build this project team.' : 'An administrator can assign members to this project.'} />}</TabsContent>
    </Tabs>
  </PageContainer>;
}
