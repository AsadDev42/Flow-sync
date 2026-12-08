import { dashboardProjectProgress, openAssignmentsByMember, projectsNeedingAttention } from "@/components/dashboard/dashboardItems";
import { isProjectVisible } from "@/lib/projectVisibility";
import RoleHome from "@/components/dashboard/RoleHome";
import StartHereGuide from "@/components/dashboard/StartHereGuide";
import WorkspaceTaskSummary from "@/components/dashboard/WorkspaceTaskSummary";
import { taskAccess } from "@/lib/taskAccess";
import { isDoneTask, isOverdueTask } from "@/lib/taskStatus";
import { useState, useEffect } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ScrollArea } from "@/components/ui/scroll-area";
import { 
  AlertCircle, Clock, CheckCircle2, Video, FileText, MessageSquare, 
  Users, CheckSquare, Calendar as CalendarIcon, Activity, AlertTriangle,
  PlayCircle, Database, ShieldCheck, ShieldAlert, BellRing, CalendarOff,
  FolderKanban, LayoutDashboard, Settings2, EyeOff, GripHorizontal, Maximize2, Minimize2,
  TrendingUp, Check, ChevronUp, ChevronDown, type LucideIcon
} from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator, DropdownMenuLabel, DropdownMenuCheckboxItem } from "@/components/ui/dropdown-menu";

import { useWorkspace, UserRole } from "@/contexts/WorkspaceContext";
import { backendMode, db as client } from "@/lib/backend";
import { db } from "@/lib/db";
import { dayRange, entryElapsedSeconds, filterEntriesByRange, formatHM, formatHMS, sumEntriesSeconds, weekRange } from "@/lib/time";

// Widget Definitions
type WidgetId = 'kpis' | 'ai' | 'action_center' | 'my_work' | 'schedule' | 'project_health' | 'team_capacity' | 'recent_activity' | 'recent_files' | 'recent_messages' | 'time_tracker' | 'db_health' | 'reminders' | 'leave_approvals';
type WidgetSize = 'sm' | 'md' | 'lg' | 'xl';

interface WidgetConfig {
  id: WidgetId;
  visible: boolean;
  size: WidgetSize;
  order: number;
}

const WIDGET_REGISTRY: Record<WidgetId, { title: string; defaultSize: WidgetSize; allowedRoles: UserRole[] }> = {
  kpis: { title: "Executive Overview", defaultSize: "xl", allowedRoles: ['Super Admin', 'Owner', 'Admin'] },
  ai: { title: "My task summary", defaultSize: "xl", allowedRoles: ['Super Admin', 'Owner', 'Admin', 'Manager', 'Team Lead'] },
  action_center: { title: "Projects needing attention", defaultSize: "xl", allowedRoles: ['Super Admin', 'Owner', 'Admin', 'Manager', 'Team Lead', 'Member', 'Client'] },
  my_work: { title: "Assigned tasks", defaultSize: "lg", allowedRoles: ['Super Admin', 'Owner', 'Admin', 'Manager', 'Team Lead', 'Member', 'Client'] },
  schedule: { title: "Schedule", defaultSize: "md", allowedRoles: ['Super Admin', 'Owner', 'Admin', 'Manager', 'Team Lead', 'Member', 'Client'] },
  project_health: { title: "Project Health", defaultSize: "lg", allowedRoles: ['Super Admin', 'Owner', 'Admin', 'Manager', 'Team Lead'] },
  team_capacity: { title: "Team workload", defaultSize: "md", allowedRoles: ['Super Admin', 'Owner', 'Admin', 'Manager'] },
  recent_activity: { title: "Recent Activity", defaultSize: "md", allowedRoles: ['Super Admin', 'Owner', 'Admin', 'Manager', 'Team Lead', 'Member'] },
  recent_files: { title: "Recent Files", defaultSize: "md", allowedRoles: ['Super Admin', 'Owner', 'Admin', 'Manager', 'Team Lead', 'Member', 'Client'] },
  recent_messages: { title: "Recent Messages", defaultSize: "md", allowedRoles: ['Super Admin', 'Owner', 'Admin', 'Manager', 'Team Lead', 'Member'] },
  time_tracker: { title: "Active Timers", defaultSize: "md", allowedRoles: ['Super Admin', 'Owner', 'Admin', 'Manager', 'Team Lead', 'Member'] },
  db_health: { title: "Data connectivity", defaultSize: "xl", allowedRoles: ['Super Admin'] },
  reminders: { title: "Upcoming reminders", defaultSize: "md", allowedRoles: ['Super Admin', 'Owner', 'Admin', 'Manager', 'Team Lead', 'Member', 'Client'] },
  leave_approvals: { title: "Leave Approvals", defaultSize: "md", allowedRoles: ['Super Admin', 'Owner', 'Admin', 'Manager', 'Team Lead'] },
};

type KpiData = { completedTasks: number | null; activeProjects: number | null; onlineTeam: number | null; hoursTracked: number | null };
type DashboardFeed = "ownTasks" | "workspaceTasks" | "projects" | "approvals" | "activity" | "files" | "messages" | "team" | "schedule" | "timers" | "reminders";

const unavailableFeeds: Record<DashboardFeed, boolean> = {
  ownTasks: false, workspaceTasks: false, projects: false, approvals: false,
  activity: false, files: false, messages: false, team: false, schedule: false, timers: false, reminders: false,
};

const widgetFeed: Partial<Record<WidgetId, DashboardFeed>> = {
  my_work: "ownTasks", schedule: "schedule", recent_activity: "activity", recent_files: "files",
  recent_messages: "messages", time_tracker: "timers", reminders: "reminders", leave_approvals: "approvals",
};

// A successful empty collection is distinct from a rejected or failed read.
async function readDashboardRows(query: PromiseLike<{ data: any[] | null; error?: unknown }>): Promise<any[] | null> {
  try {
    const result = await query;
    return result.error || !Array.isArray(result.data) ? null : result.data;
  } catch {
    return null;
  }
}

async function loadMyRecentMessages(workspaceId: string) {
  try {
    // This widget leads to Messages, so preview only DMs the user belongs to.
    const channels = await db.channels.listDirect(workspaceId);
    const idList = (channels ?? []).map((channel: any) => channel.id).filter(Boolean);
    if (!idList.length) return [];
    return readDashboardRows(client.from('messages')
      .select('id, channel_id, content, created_at, profiles:user_id(name, avatar_url)')
      .in('channel_id', idList)
      .order('created_at', { ascending: false }).limit(5));
  } catch {
    return null;
  }
}

const getDefaultLayout = (role: UserRole): WidgetConfig[] => {
  const layout: WidgetConfig[] = [];
  let order = 0;

  const add = (id: WidgetId, size?: WidgetSize) => {
    // Roles must still be allowed by the widget registry after a reset.
    if (!WIDGET_REGISTRY[id].allowedRoles.includes(role)) return;
    layout.push({ id, visible: true, size: size || WIDGET_REGISTRY[id].defaultSize, order: order++ });
  };

  if (role === 'Super Admin') {
    add('db_health', 'xl');
    add('kpis', 'xl');
    add('project_health', 'lg');
    add('team_capacity', 'md');
    add('recent_activity', 'xl');
    add('leave_approvals', 'md');
    add('ai', 'xl');
    add('action_center', 'xl');
    add('my_work', 'lg');
    add('schedule', 'md');
    add('reminders', 'md');
  } else if (role === 'Owner') {
    add('kpis', 'xl');
    add('project_health', 'lg');
    add('team_capacity', 'md');
    add('action_center', 'xl');
    add('leave_approvals', 'md');
    add('recent_activity', 'xl');
    add('ai', 'xl');
    add('my_work', 'lg');
    add('schedule', 'md');
    add('reminders', 'md');
  } else if (role === 'Admin') {
    add('leave_approvals', 'md');
    add('team_capacity', 'md');
    add('recent_activity', 'md');
    add('project_health', 'lg');
    add('schedule', 'md');
    add('kpis', 'xl');
    add('my_work', 'lg');
    add('reminders', 'md');
  } else if (role === 'Manager' || role === 'Team Lead') {
    add('project_health', 'lg');
    add('leave_approvals', 'md');
    add('team_capacity', 'md');
    add('schedule', 'md');
    add('my_work', 'lg');
    add('reminders', 'md');
    add('action_center', 'xl');
    add('recent_activity', 'xl');
  } else if (role === 'Client') {
    add('action_center', 'xl');
    add('schedule', 'md');
    add('recent_files', 'xl');
  } else {
    add('my_work', 'lg');
    add('time_tracker', 'md');
    add('schedule', 'md');
    add('reminders', 'md');
    add('recent_messages', 'md');
    add('recent_files', 'md');
    add('recent_activity', 'md');
  }

  (Object.keys(WIDGET_REGISTRY) as WidgetId[]).forEach(id => {
    if (!layout.find(w => w.id === id) && WIDGET_REGISTRY[id].allowedRoles.includes(role)) {
      layout.push({ id, visible: false, size: WIDGET_REGISTRY[id].defaultSize, order: order++ });
    }
  });

  return layout.sort((a, b) => a.order - b.order);
};

const widgetLinkFocus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
const widgetRecord = (path: string, params: Record<string, string>) => `${path}?${new URLSearchParams(params)}`;

export default function Dashboard() {
  const { activeWorkspace, userProfile, userRole } = useWorkspace();
  return <WorkspaceDashboard key={JSON.stringify([activeWorkspace?.id, userProfile?.id, userRole])} />;
}

function WorkspaceDashboard() {
  const navigate = useNavigate();
  const reducedMotion = useReducedMotion();
  const { activeWorkspace, userProfile, userRole, rolePermissions } = useWorkspace();
  const taskPermissions = taskAccess(userRole, rolePermissions[userRole]);
  const [layout, setLayout] = useState<WidgetConfig[]>([]);
  const [isEditMode, setIsEditMode] = useState(false);
  const [data, setData] = useState({
    tasks: [] as any[],
    projects: [] as any[],
    meetings: [] as any[],
    activity: [] as any[],
    files: [] as any[],
    messages: [] as any[],
    team: [] as any[],
    timers: [] as any[],
    timeEntries: [] as any[],
    capacityTasks: [] as any[],
    reminders: [] as any[],
    leavePending: [] as any[],
    known: unavailableFeeds,
    kpis: { completedTasks: null, activeProjects: null, onlineTeam: null, hoursTracked: null } as KpiData,
  });
  const [loading, setLoading] = useState(true);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    if (!activeWorkspace || !userRole) return;
    const savedLayout = localStorage.getItem(`oneflow_dash_layout_${activeWorkspace.id}_${userProfile?.id}`);
    if (savedLayout) {
      try {
        const parsed = JSON.parse(savedLayout);
        const defaultL = getDefaultLayout(userRole);
        const merged = parsed.filter((w: any) => WIDGET_REGISTRY[w.id as WidgetId]?.allowedRoles.includes(userRole));
        defaultL.forEach(dw => {
          if (!merged.find((mw: any) => mw.id === dw.id)) merged.push({...dw, visible: false});
        });
        setLayout(merged.sort((a: any, b: any) => a.order - b.order));
      } catch (e) {
        setLayout(getDefaultLayout(userRole));
      }
    } else {
      setLayout(getDefaultLayout(userRole));
    }
  }, [activeWorkspace, userRole, userProfile?.id]);

  const saveLayout = (newLayout: WidgetConfig[]) => {
    setLayout(newLayout);
    if (activeWorkspace && userProfile?.id) {
      localStorage.setItem(`oneflow_dash_layout_${activeWorkspace.id}_${userProfile.id}`, JSON.stringify(newLayout));
    }
  };

  useEffect(() => {
    if (!activeWorkspace || !userProfile?.id) return;

    let cancelled = false;
    const fetchData = async () => {
      const workspaceId = activeWorkspace.id;
      const userId = userProfile.id;
      const isAdminRole = ['Super Admin', 'Owner', 'Admin'].includes(userRole);
      const seesWorkspaceWork = isAdminRole || ['Manager', 'Team Lead'].includes(userRole);
      setLoading(true);
      try {
        const [projects, activity, files, messages, team, tasks, reminders, workspaceTasks, leaveAll, meetingsData, timeEntries] = await Promise.all([
          db.projects.list(workspaceId).catch(() => null),
          readDashboardRows(client.from('activity_logs').select('*').eq('workspace_id', workspaceId).order('created_at', { ascending: false }).limit(10)),
          readDashboardRows(client.from('files').select('*').eq('workspace_id', workspaceId).order('created_at', { ascending: false }).limit(5)),
          userRole === 'Client' ? [] : loadMyRecentMessages(workspaceId),
          readDashboardRows(client.from('workspace_members').select('*, profiles(name, avatar_url, status)').eq('workspace_id', workspaceId)),
          readDashboardRows(client.from('tasks').select('*').eq('workspace_id', workspaceId).eq('assignee_id', userId)),
          readDashboardRows(client.from('reminders').select('*').eq('workspace_id', workspaceId).eq('user_id', userId).eq('status', 'Upcoming').order('due_date', { ascending: true }).limit(5)),
          seesWorkspaceWork ? readDashboardRows(client.from('tasks').select('id, assignee_id, status, is_archived, project_id').eq('workspace_id', workspaceId)) : null,
          db.leaveRequests.list(workspaceId, isAdminRole ? { status: 'pending' } : { status: 'pending', approverId: userId }).catch(() => null),
          db.calendar.list(workspaceId).catch(() => null),
          db.timeEntries.list(workspaceId, userId).catch(() => null),
        ]);
        if (cancelled) return;

        const leavePending = (leaveAll ?? []).filter((request) =>
          request.user_id !== userId && (isAdminRole || request.approver_id === userId),
        );
        const capacityTasks = (workspaceTasks ?? []).filter((task: any) => !task.is_archived);
        const myEntries = (timeEntries ?? []).filter((entry) => entry.user_id === userId);
        const week = weekRange(new Date());
        const myWeekSeconds = sumEntriesSeconds(filterEntriesByRange(myEntries, week.from, week.to));
        const hoursTracked = Math.round((myWeekSeconds / 3600) * 10) / 10;

        const nameByProfileId = new Map<string, string>(
          (team ?? []).map((m: any) => [m.profile_id || m.user_id, m.profiles?.name as string])
        );
        const openTimers = myEntries
          .filter((e: any) => !e.end_time)
          .map((e: any) => ({ ...e, user_name: nameByProfileId.get(e.user_id) || userProfile.name || 'My timer' }));

        const visibleProjects = (projects ?? []).filter((project: any) => isProjectVisible(userRole, userId, project));
        const projectIds = new Set(visibleProjects.map((project) => project.id));
        const visibleTasks = (tasks ?? []).filter((task: any) => userRole !== "Client" || projectIds.has(task.project_id));
        setData({
          projects: visibleProjects,
          activity: activity ?? [],
          files: files ?? [],
          messages: messages ?? [],
          team: team ?? [],
          tasks: visibleTasks,
          meetings: meetingsData || [],
          reminders: reminders ?? [],
          leavePending,
          known: {
            ownTasks: tasks !== null && (userRole !== "Client" || projects !== null),
            workspaceTasks: workspaceTasks !== null,
            projects: projects !== null,
            approvals: leaveAll !== null,
            activity: activity !== null, files: files !== null, messages: messages !== null,
            team: team !== null, schedule: meetingsData !== null, timers: timeEntries !== null, reminders: reminders !== null,
          },
          timers: openTimers,
          timeEntries: myEntries,
          capacityTasks,
          kpis: {
            completedTasks: workspaceTasks === null ? null : capacityTasks.filter(isDoneTask).length,
            activeProjects: projects === null ? null : visibleProjects.filter((project) => project.status === 'Active' && !project.is_archived).length,
            // Presence lives on profiles.status (the shift-status field), NOT on
            // workspace_members.status (membership lifecycle) — same fix as the
            // Messages presence dot in Phase 5. Online + Working count as online,
            // matching Messages.presenceFor.
            onlineTeam: team?.filter((m: any) => ['Online', 'Working'].includes(m.profiles?.status)).length ?? null,
            hoursTracked: timeEntries === null ? null : hoursTracked,
          }
        });
      } catch (error) {
        if (cancelled) return;
        setData((previous) => ({
          ...previous,
          projects: [], known: unavailableFeeds,
          kpis: { completedTasks: null, activeProjects: null, onlineTeam: null, hoursTracked: null },
        }));
        console.error('Error fetching dashboard data:', error);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchData();
    return () => { cancelled = true; };
  }, [activeWorkspace, userProfile?.id, userProfile?.name, userRole, loadAttempt]);

  const [draggedWidget, setDraggedWidget] = useState<WidgetId | null>(null);

  const handleDragStart = (e: React.DragEvent, id: WidgetId) => {
    setDraggedWidget(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
    setTimeout(() => {
      if (e.target instanceof HTMLElement) e.target.style.opacity = '0.4';
    }, 0);
  };

  const handleDragEnd = (e: React.DragEvent) => {
    setDraggedWidget(null);
    if (e.target instanceof HTMLElement) e.target.style.opacity = '1';
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const handleDrop = (e: React.DragEvent, targetId: WidgetId) => {
    e.preventDefault();
    if (!draggedWidget || draggedWidget === targetId) return;
    const newLayout = [...layout];
    const draggedIndex = newLayout.findIndex(w => w.id === draggedWidget);
    const targetIndex = newLayout.findIndex(w => w.id === targetId);
    if (draggedIndex === -1 || targetIndex === -1) return;
    const [removed] = newLayout.splice(draggedIndex, 1);
    newLayout.splice(targetIndex, 0, removed);
    newLayout.forEach((w, i) => w.order = i);
    saveLayout(newLayout);
  };

  const shiftWidget = (id: WidgetId, direction: -1 | 1) => {
    const visible = layout.filter((widget) => widget.visible);
    const index = visible.findIndex((widget) => widget.id === id);
    const neighbor = visible[index + direction];
    if (index < 0 || !neighbor) return;
    const current = visible[index];
    saveLayout(layout.map((widget) =>
      widget.id === id ? { ...widget, order: neighbor.order }
        : widget.id === neighbor.id ? { ...widget, order: current.order } : widget,
    ).sort((a, b) => a.order - b.order));
  };

  const toggleWidgetVisibility = (id: WidgetId) => {
    const newLayout = layout.map(w => w.id === id ? { ...w, visible: !w.visible } : w);
    saveLayout(newLayout);
  };

  const changeWidgetSize = (id: WidgetId, newSize: WidgetSize) => {
    const newLayout = layout.map(w => w.id === id ? { ...w, size: newSize } : w);
    saveLayout(newLayout);
  };

  const resetLayout = () => {
    saveLayout(getDefaultLayout(userRole));
    toast.success("Layout reset to defaults");
  };

  const getColSpan = (size: WidgetSize) => {
    switch(size) {
      case 'sm': return 'col-span-12 md:col-span-4 lg:col-span-3';
      case 'md': return 'col-span-12 md:col-span-6 lg:col-span-4';
      case 'lg': return 'col-span-12 lg:col-span-8';
      case 'xl': return 'col-span-12';
      default: return 'col-span-12';
    }
  };

  const renderWidgetContent = (id: WidgetId) => {
    const feed = widgetFeed[id];
    if (feed && !data.known[feed]) {
      return <Card className="h-full rounded-2xl p-5">
        <h2 className="text-sm font-semibold">{WIDGET_REGISTRY[id].title}</h2>
        <p className="mt-2 text-sm text-muted-foreground">Could not load this information.</p>
      </Card>;
    }
    switch(id) {
      case 'kpis': return <KPIWidget data={data.kpis} />;
      case 'ai': return activeWorkspace?.id && userProfile?.id ? <WorkspaceTaskSummary workspaceId={activeWorkspace.id} userId={userProfile.id} /> : null;
      case 'action_center': return <ActionCenterWidget projects={data.projects} available={data.known.projects} />;
      case 'my_work': return <MyWorkWidget tasks={data.tasks} navigate={navigate} canComplete={taskPermissions.edit} setTasks={(t: any) => setData(p => ({...p, tasks: typeof t === 'function' ? t(p.tasks) : t}))} />;
      case 'schedule': return <ScheduleWidget meetings={data.meetings} navigate={navigate} />;
      case 'project_health': return <ProjectHealthWidget projects={data.projects} tasks={data.known.workspaceTasks ? data.capacityTasks : null} projectsAvailable={data.known.projects} />;
      case 'team_capacity': return <TeamCapacityWidget team={data.team} tasks={data.capacityTasks} available={data.known.workspaceTasks && data.known.team} />;
      case 'recent_activity': return <RecentActivityWidget activity={data.activity} navigate={navigate} />;
      case 'recent_files': return <RecentFilesWidget files={data.files} navigate={navigate} />;
      case 'recent_messages': return <RecentMessagesWidget messages={data.messages} navigate={navigate} />;
      case 'time_tracker': {
        const today = dayRange(new Date());
        const myTodaySeconds = sumEntriesSeconds(filterEntriesByRange((data.timeEntries || []).filter((e: any) => e.user_id === userProfile?.id), today.from, today.to));
        return <TimeTrackerWidget timers={data.timers} todaySeconds={myTodaySeconds} navigate={navigate} />;
      }
      case 'reminders': return <RemindersWidget reminders={data.reminders} navigate={navigate} setReminders={(t: any) => setData(p => ({...p, reminders: typeof t === 'function' ? t(p.reminders) : t}))} />;
      case 'leave_approvals': return <LeaveApprovalsWidget requests={data.leavePending} navigate={navigate} />;
      case 'db_health': return userRole === 'Super Admin' ? <DatabaseHealthPanel /> : null;
      default: return null;
    }
  };

  const currentHour = new Date().getHours();
  const greeting = currentHour < 12 ? "Good morning" : currentHour < 17 ? "Good afternoon" : "Good evening";

  const visibleWidgets = layout.filter((widget) => widget.visible && WIDGET_REGISTRY[widget.id].allowedRoles.includes(userRole));
  const someDataUnavailable = !loading && visibleWidgets.some(({ id }) => {
    const feed = widgetFeed[id];
    if (feed) return !data.known[feed];
    if (id === "kpis") return Object.values(data.kpis).some((value) => value === null);
    if (id === "action_center") return !data.known.projects;
    if (id === "project_health") return !data.known.projects || !data.known.workspaceTasks;
    return id === "team_capacity" && (!data.known.team || !data.known.workspaceTasks);
  });
  const myOpen = data.tasks.filter((task) => !task.is_archived && !isDoneTask(task));
  const metrics = loading ? {} : {
    myWork: data.known.ownTasks ? myOpen.length : null,
    myOverdue: data.known.ownTasks ? myOpen.filter((task) => isOverdueTask(task)).length : null,
    pendingLeave: data.known.approvals ? data.leavePending.length : null,
    activeProjects: data.known.projects ? data.projects.filter((project) => project.status === "Active" && !project.is_archived).length : null,
    workspaceReview: data.known.workspaceTasks ? data.capacityTasks.filter((task) => task.status === "In Review").length : null,
  };

  return (
    <div className="space-y-6 pb-24 max-w-[1600px] mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-foreground mb-2">
            {isEditMode ? "Customize Dashboard" : `${greeting}, ${userProfile?.name?.split(' ')[0] || 'User'}`}
          </h1>
          {!isEditMode && (
            <p className="text-sm text-muted-foreground">{activeWorkspace?.name || "Workspace"} dashboard</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isEditMode ? (
            <>
              <Button variant="outline" onClick={resetLayout}>Reset to Default</Button>
              <Button onClick={() => setIsEditMode(false)}>Done Editing</Button>
            </>
          ) : (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" className="rounded-full" aria-label="Customize dashboard">
                  <Settings2 className="w-4 h-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>Dashboard Layout</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => setIsEditMode(true)}>
                  <LayoutDashboard className="w-4 h-4 mr-2" /> Customize Widgets
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Toggle Widgets</DropdownMenuLabel>
                {layout.map(w => (
                  <DropdownMenuCheckboxItem 
                    key={w.id} 
                    checked={w.visible} 
                    onCheckedChange={() => toggleWidgetVisibility(w.id)}
                  >
                    {WIDGET_REGISTRY[w.id].title}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      {!isEditMode && backendMode === "local" && activeWorkspace && userProfile?.id && (
        <StartHereGuide role={userRole} profileId={userProfile.id} />
      )}

      {!isEditMode && <RoleHome role={userRole} metrics={metrics} hasAssignedApprovals={data.known.approvals && !loading && data.leavePending.length > 0} />}

      {someDataUnavailable && (
        <aside aria-label="Dashboard data status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/50 p-4">
          <p role="status" className="text-sm">Some dashboard data could not be loaded. The rest is still available.</p>
          <Button type="button" variant="outline" size="sm" onClick={() => setLoadAttempt((attempt) => attempt + 1)}>Retry dashboard</Button>
        </aside>
      )}

      {loading ? (
        <div role="status" className="flex items-center justify-center h-64">
          <span className="sr-only">Loading dashboard data…</span>
          <div aria-hidden className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      ) : (
        <div className="grid grid-cols-12 gap-4 sm:gap-6">
          <AnimatePresence>
            {visibleWidgets.map((widget, visibleIndex) => (
              <motion.div
                key={widget.id}
                layout={!reducedMotion}
                initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reducedMotion ? undefined : { opacity: 0 }}
                transition={{ duration: reducedMotion ? 0 : 0.18 }}
                className={`${getColSpan(widget.size)} relative group min-w-0`}
                draggable={isEditMode}
                onDragStartCapture={(e: any) => handleDragStart(e, widget.id)}
                onDragEndCapture={handleDragEnd}
                onDragOverCapture={handleDragOver}
                onDropCapture={(e: any) => handleDrop(e, widget.id)}
              >
                {isEditMode && (
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-2">
                    <div className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      <GripHorizontal aria-hidden="true" className="h-4 w-4 shrink-0 cursor-move" />
                      <span>{WIDGET_REGISTRY[widget.id].title}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <Button variant="ghost" size="icon" className="h-9 w-9" aria-label={`Move ${WIDGET_REGISTRY[widget.id].title} up`} disabled={visibleIndex === 0} onClick={() => shiftWidget(widget.id, -1)}><ChevronUp className="h-4 w-4" /></Button>
                      <Button variant="ghost" size="icon" className="h-9 w-9" aria-label={`Move ${WIDGET_REGISTRY[widget.id].title} down`} disabled={visibleIndex === visibleWidgets.length - 1} onClick={() => shiftWidget(widget.id, 1)}><ChevronDown className="h-4 w-4" /></Button>
                      <Button variant="ghost" size="icon" className="h-9 w-9" aria-label={`Make ${WIDGET_REGISTRY[widget.id].title} medium`} aria-pressed={widget.size === 'md'} onClick={() => changeWidgetSize(widget.id, 'md')}><Minimize2 className="h-4 w-4" /></Button>
                      <Button variant="ghost" size="icon" className="h-9 w-9" aria-label={`Make ${WIDGET_REGISTRY[widget.id].title} large`} aria-pressed={widget.size === 'lg'} onClick={() => changeWidgetSize(widget.id, 'lg')}><LayoutDashboard className="h-4 w-4" /></Button>
                      <Button variant="ghost" size="icon" className="h-9 w-9" aria-label={`Make ${WIDGET_REGISTRY[widget.id].title} full width`} aria-pressed={widget.size === 'xl'} onClick={() => changeWidgetSize(widget.id, 'xl')}><Maximize2 className="h-4 w-4" /></Button>
                      <Button variant="ghost" size="icon" className="h-9 w-9 text-destructive" aria-label={`Hide ${WIDGET_REGISTRY[widget.id].title}`} onClick={() => toggleWidgetVisibility(widget.id)}><EyeOff className="h-4 w-4" /></Button>
                    </div>
                  </div>
                )}
                <div className={`${!isEditMode ? 'h-full' : ''} ${draggedWidget === widget.id ? 'opacity-50' : ''}`}>
                  {renderWidgetContent(widget.id)}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>

          {layout.filter(w => w.visible).length === 0 && (
            <div className="col-span-12 p-12 text-center border-2 border-dashed border-border rounded-2xl">
              <LayoutDashboard className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-50" />
              <h3 className="text-xl font-semibold mb-2">Your dashboard is empty</h3>
              <Button onClick={() => setIsEditMode(true)}>Customize Dashboard</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function KPIWidget({ data }: { data: KpiData }) {
  const kpis: Array<{ title: string; value: number | null; icon: LucideIcon; color: string; bg: string; trend?: string }> = [
    { title: "Active Projects", value: data.activeProjects, icon: FolderKanban, color: "text-primary", bg: "bg-primary/10" },
    { title: "Completed Tasks", value: data.completedTasks, icon: CheckCircle2, color: "text-secondary-foreground", bg: "bg-secondary" },
    { title: "Online Team", value: data.onlineTeam, icon: Users, color: "text-muted-foreground", bg: "bg-muted" },
    { title: "Hours Tracked", value: data.hoursTracked, icon: Clock, color: "text-accent-foreground", bg: "bg-accent", trend: "This week" },
  ];
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 h-full">
      {kpis.map((kpi, i) => (
        <Card key={i} className="p-5 glass-panel rounded-2xl flex flex-col justify-between">
          <div className="flex items-start justify-between mb-2">
            <div className={`p-2.5 rounded-xl ${kpi.bg}`}>
              <kpi.icon className={`w-5 h-5 ${kpi.color}`} />
            </div>
            {kpi.trend && (
              <span className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                <TrendingUp className="w-3 h-3" /> {kpi.trend}
              </span>
            )}
          </div>
          <div>
            <h3 className="mb-1 font-bold text-foreground">
              {kpi.value === null ? <span className="text-sm text-muted-foreground">Unavailable</span> : <span className="text-3xl">{kpi.value}</span>}
            </h3>
            <p className="text-sm text-muted-foreground font-medium">{kpi.title}</p>
          </div>
        </Card>
      ))}
    </div>
  );
}

const ATTENTION_PREVIEW_LIMIT = 6;

function ActionCenterWidget({ projects, available }: { projects: any[], available: boolean }) {
  const attention = projectsNeedingAttention(projects);
  const preview = attention.slice(0, ATTENTION_PREVIEW_LIMIT);
  return (
    <Card className="glass-panel flex h-full flex-col rounded-2xl">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 p-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <AlertCircle aria-hidden="true" className="h-4 w-4 text-muted-foreground" /> Projects needing attention
        </h2>
        {attention.length > preview.length && (
          <span className="text-xs tabular-nums text-muted-foreground">Showing {preview.length} of {attention.length}</span>
        )}
      </div>
      <ScrollArea className="flex-1">
        {attention.length === 0 ? (
          <p className="p-5 text-sm text-muted-foreground">{!available ? "Could not load projects." : projects.length ? "No projects are past due or on hold." : "No projects to review."}</p>
        ) : (
          <ul className="divide-y divide-border/50">
            {preview.map(({ project, reason }) => (
              <li key={project.id}>
                <Link to={widgetRecord("/projects", { project: project.id })} className={`flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-muted/40 ${widgetLinkFocus}`}>
                  <span className="min-w-0 break-words font-medium text-foreground">{project.name}</span>
                  <Badge variant={reason === "Past due" ? "destructive" : "outline"} className="shrink-0">{reason}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </ScrollArea>
    </Card>
  );
}

function MyWorkWidget({ tasks: assignedTasks, navigate, setTasks, canComplete }: { tasks: any[], navigate: any, setTasks: any, canComplete: boolean }) {
  const tasks = assignedTasks.filter((task) => !task.is_archived && !isDoneTask(task));
  const handleComplete = async (e: React.MouseEvent, task: any) => {
    e.stopPropagation();
    if (!canComplete) return;
    try {
      await db.tasks.update(task.id, { status: 'Done' });
      setTasks((prev: any[]) => prev.filter(t => t.id !== task.id));
      toast.success("Task completed");
    } catch (err: any) {
      // Surface the failure and leave local state untouched.
      toast.error("Failed to complete task: " + (err?.message ?? "Unknown error"));
    }
  };
  return (
    <Card className="glass-panel rounded-2xl h-full flex flex-col">
      <div className="p-5 border-b border-border/50 flex items-center justify-between">
        <h2 className="text-sm font-bold tracking-wider text-muted-foreground uppercase flex items-center gap-2"><CheckSquare className="w-4 h-4" /> Assigned tasks</h2>
        <Button variant="ghost" size="sm" onClick={() => navigate('/tasks?scope=mine')} className="text-xs h-8">My tasks</Button>
      </div>
      <ScrollArea className="flex-1">
        <div className="divide-y divide-border/50">
          {tasks.length === 0 ? <div className="p-8 text-center text-sm text-muted-foreground">No open tasks assigned to you.</div> : tasks.slice(0, 10).map((task) => (
            <div key={task.id} className="p-4 hover:bg-black/5 dark:hover:bg-white/5 transition-colors flex items-center justify-between group">
              <div className="flex min-w-0 w-full items-start gap-3">
                {canComplete && <Button variant="outline" size="icon" className="h-9 w-9 shrink-0 rounded-md border-border text-muted-foreground hover:text-primary hover:border-primary" aria-label={`Complete ${task.title}`} onClick={(e) => handleComplete(e, task)}><Check className="w-4 h-4" /></Button>}
                <Link to={widgetRecord("/tasks", { scope: "mine", task: task.id })} className={`min-w-0 flex-1 rounded-md py-1.5 ${widgetLinkFocus}`}>
                  <h4 className="font-medium text-sm text-foreground hover:text-primary break-words transition-colors">{task.title}</h4>
                  <div className="flex items-center gap-2 mt-1">
                    <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${task.priority === 'High' ? 'bg-destructive/10 text-destructive' : 'bg-primary/10 text-primary'}`}>{task.priority || 'Medium'}</span>
                  </div>
                </Link>
              </div>
            </div>
          ))}
        </div>
      </ScrollArea>
    </Card>
  );
}

function ScheduleWidget({ meetings, navigate }: { meetings: any[], navigate: any }) {
  const upcoming = meetings.filter(m => new Date(m.start_time) >= new Date()).slice(0, 5);
  return (
    <Card className="glass-panel rounded-2xl h-full flex flex-col">
      <div className="p-5 border-b border-border/50 flex items-center justify-between">
        <h2 className="text-sm font-bold tracking-wider text-muted-foreground uppercase flex items-center gap-2"><CalendarIcon className="w-4 h-4" /> Schedule</h2>
        <Button variant="ghost" size="sm" onClick={() => navigate('/calendar')} className="text-xs h-8">Calendar</Button>
      </div>
      <ScrollArea className="flex-1 p-5">
        <div className="space-y-4">
          {upcoming.length === 0 ? <div className="py-8 text-center text-sm text-muted-foreground">No upcoming meetings.</div> : upcoming.map((event) => (
            <Link key={event.id} to={widgetRecord("/calendar", { event: event.id })} className={`flex min-w-0 items-start gap-4 rounded-xl group ${widgetLinkFocus}`}>
              <div className="w-5 h-5 rounded-full border-[3px] border-background shrink-0 bg-primary mt-1" />
              <div className="min-w-0 flex-1 p-3 rounded-xl border bg-background/50 border-border/50 transition-colors">
                <p className="text-[11px] font-bold tracking-wider uppercase mb-1 text-primary">{new Date(event.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
                <p className="text-sm font-semibold text-foreground leading-tight break-words">{event.title}</p>
              </div>
            </Link>
          ))}
        </div>
      </ScrollArea>
    </Card>
  );
}

function DashboardWidgetActionHeader({ icon: Icon, title, action, to }: {
  icon: LucideIcon;
  title: string;
  action: string;
  to: string;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-border/50 p-5">
      <h2 className="flex min-w-0 flex-auto items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">
        <Icon aria-hidden className="size-4 shrink-0" />
        <span className="min-w-0 break-words">{title}</span>
      </h2>
      <Button asChild variant="ghost" size="sm" className="h-auto min-h-8 max-w-full shrink-0 whitespace-normal break-words text-left text-xs">
        <Link to={to}>{action}</Link>
      </Button>
    </div>
  );
}

function ProjectHealthWidget({ projects, tasks, projectsAvailable }: {
  projects: { id: string; name: string; status?: string }[];
  tasks: Parameters<typeof dashboardProjectProgress>[1] | null;
  projectsAvailable: boolean;
}) {
  const shown = projects.slice(0, 5);
  const progress = tasks ? dashboardProjectProgress(shown.map((project) => project.id), tasks) : null;
  return (
    <Card className="glass-panel rounded-2xl h-full flex flex-col">
      <DashboardWidgetActionHeader icon={Activity} title="Project Health" action="All projects" to="/projects" />
      <ScrollArea className="flex-1 p-5">
        <div className="space-y-4">
          {!projectsAvailable ? <p className="text-center py-8 text-sm text-muted-foreground">Projects could not be loaded.</p>
            : shown.length === 0 ? <p className="text-center py-8 text-sm text-muted-foreground">No projects.</p>
            : shown.map((project) => {
              const count = progress?.get(project.id);
              return (
            <Link key={project.id} to={widgetRecord("/projects", { project: project.id })} className={`block min-w-0 rounded-xl border border-border/50 bg-background/50 p-4 transition-colors hover:border-primary/30 ${widgetLinkFocus}`}>
              <div className="flex items-center justify-between gap-2 mb-2">
                <h3 className="font-semibold text-sm text-foreground truncate">{project.name}</h3>
                <Badge variant="outline" className="shrink-0 text-[10px]">{project.status || 'Active'}</Badge>
              </div>
              {count?.total ? <div className="flex items-center gap-3">
                <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden" aria-hidden="true"><div className="h-full bg-primary" style={{ width: `${count.percent}%` }} /></div>
                <span className="text-xs font-medium text-muted-foreground">{count.percent}% <span className="sr-only">({count.done} of {count.total} tasks done)</span></span>
              </div> : <p className="text-xs text-muted-foreground">{count ? "No tasks yet" : "Progress unavailable"}</p>}
            </Link>
          ); })}
        </div>
      </ScrollArea>
    </Card>
  );
}

function TeamCapacityWidget({ team, tasks, available }: { team: any[], tasks: any[], available: boolean }) {
  const totals = openAssignmentsByMember(tasks);
  const busiest = team
    .map((member) => ({ member, count: totals.get(member.profile_id ?? member.user_id) ?? 0 }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);
  return (
    <Card className="glass-panel rounded-2xl h-full flex flex-col">
      <DashboardWidgetActionHeader icon={Users} title="Team Workload" action="Team directory" to="/settings?tab=team" />
      <ScrollArea className="flex-1 p-5">
        <div className="space-y-4">
          {!available ? <p className="text-sm text-muted-foreground">Could not load assigned tasks.</p> : team.length === 0 ? <p className="text-sm text-muted-foreground">No team members.</p> : busiest.map(({ member, count }) => {
            return (
              <div key={member.profile_id ?? member.user_id} className="flex items-center gap-3">
                <Avatar className="w-8 h-8"><AvatarImage src={member.profiles?.avatar_url} /><AvatarFallback>{member.profiles?.name?.substring(0, 2).toUpperCase()}</AvatarFallback></Avatar>
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between items-center gap-2"><p className="text-sm font-medium truncate">{member.profiles?.name || 'Team member'}</p><span className="shrink-0 text-xs text-muted-foreground tabular-nums">{count} open</span></div>
                </div>
              </div>
            )
          })}
        </div>
      </ScrollArea>
    </Card>
  );
}

function RecentActivityWidget({ activity, navigate }: { activity: any[], navigate: any }) {
  return (
    <Card className="glass-panel rounded-2xl h-full flex flex-col">
      <div className="p-5 border-b border-border/50 flex items-center justify-between"><h2 className="text-sm font-bold tracking-wider text-muted-foreground uppercase flex items-center gap-2"><Activity className="w-4 h-4" /> Recent Activity</h2></div>
      <ScrollArea className="flex-1">
        <div className="divide-y divide-border/50">
          {activity.length === 0 ? <div className="p-8 text-center text-sm text-muted-foreground">No recent activity.</div> : activity.map((item, i) => (
            <div key={i} className="flex items-start gap-3 p-4 hover:bg-black/5 dark:hover:bg-white/5 transition-colors">
              <div className="p-2 rounded-full bg-primary/10 text-primary shrink-0 mt-0.5"><Activity className="w-3.5 h-3.5" /></div>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-foreground"><span className="font-medium">{item.user_name || 'User'}</span> {item.action} <span className="font-medium">{item.target_name}</span></p>
                <p className="text-[10px] text-muted-foreground mt-1 uppercase">{new Date(item.created_at).toLocaleString()}</p>
              </div>
            </div>
          ))}
        </div>
      </ScrollArea>
    </Card>
  );
}

function RecentFilesWidget({ files, navigate }: { files: any[], navigate: any }) {
  return (
    <Card className="glass-panel rounded-2xl h-full flex flex-col">
      <div className="p-5 border-b border-border/50 flex items-center justify-between"><h2 className="text-sm font-bold tracking-wider text-muted-foreground uppercase flex items-center gap-2"><FileText className="w-4 h-4" /> Recent Files</h2><Button variant="ghost" size="sm" onClick={() => navigate('/files')} className="text-xs h-8">All Files</Button></div>
      <ScrollArea className="flex-1 p-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {files.length === 0 ? <div className="col-span-full text-center py-8 text-sm text-muted-foreground">No files.</div> : files.map((file) => (
            <Link key={file.id} to={widgetRecord("/files", { file: file.id })} className={`flex min-w-0 items-center gap-3 rounded-xl border border-border/50 bg-background/50 p-3 transition-colors hover:border-primary/30 ${widgetLinkFocus}`}>
              <div className="p-2 bg-primary/10 text-primary rounded-lg shrink-0"><FileText className="w-4 h-4" /></div>
              <div className="min-w-0 flex-1"><p className="text-xs font-medium truncate">{file.name}</p><p className="text-[10px] text-muted-foreground mt-0.5">{(file.size / 1024 / 1024).toFixed(1)} MB</p></div>
            </Link>
          ))}
        </div>
      </ScrollArea>
    </Card>
  );
}

function RecentMessagesWidget({ messages, navigate }: { messages: any[], navigate: any }) {
  return (
    <Card className="glass-panel rounded-2xl h-full flex flex-col">
      <div className="p-5 border-b border-border/50 flex items-center justify-between"><h2 className="text-sm font-bold tracking-wider text-muted-foreground uppercase flex items-center gap-2"><MessageSquare className="w-4 h-4" /> Recent Messages</h2><Button variant="ghost" size="sm" onClick={() => navigate('/messages')} className="text-xs h-8">Open Chat</Button></div>
      <ScrollArea className="flex-1">
        <div className="divide-y divide-border/50">
          {messages.length === 0 ? <div className="p-8 text-center text-sm text-muted-foreground">No messages.</div> : messages.map((msg) => (
            <Link key={msg.id} to={msg.channel_id ? widgetRecord("/messages", { chat: msg.channel_id, msg: msg.id }) : "/messages"} className={`block p-4 transition-colors hover:bg-muted/50 ${widgetLinkFocus}`}>
              <div className="flex items-center gap-3 mb-1"><Avatar className="w-6 h-6"><AvatarImage src={msg.profiles?.avatar_url} /><AvatarFallback className="text-[10px]">{msg.profiles?.name?.substring(0,2).toUpperCase()}</AvatarFallback></Avatar><span className="text-xs font-semibold">{msg.profiles?.name || 'User'}</span></div>
              <p className="text-sm text-muted-foreground line-clamp-2 break-words pl-9">{msg.content}</p>
            </Link>
          ))}
        </div>
      </ScrollArea>
    </Card>
  );
}

function TimeTrackerWidget({ timers, todaySeconds, navigate }: { timers: any[], todaySeconds?: number, navigate: any }) {
  const [, setTick] = useState(0);
  const hasTimers = !!timers && timers.length > 0;
  useEffect(() => {
    if (!hasTimers) return;
    const id = setInterval(() => setTick(t => t + 1), 1000);
    return () => clearInterval(id);
  }, [hasTimers]);

  const now = new Date();
  const visible = (timers || []).slice(0, 4);
  const extra = (timers || []).length - visible.length;

  return (
    <Card className="glass-panel rounded-2xl h-full flex flex-col">
      <div className="p-5 border-b border-border/50 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold tracking-wider text-muted-foreground uppercase flex items-center gap-2"><Clock className="w-4 h-4" /> Active Timers</h2>
          {typeof todaySeconds === 'number' && (
            <p className="text-xs text-muted-foreground mt-1">Today: {formatHM(todaySeconds)}</p>
          )}
        </div>
        <Button variant="ghost" size="sm" onClick={() => navigate('/time-tracker')} className="text-xs h-8">{hasTimers ? "Time tracker" : "Start tracking"}</Button>
      </div>
      {visible.length === 0 ? (
        <div className="flex-1 p-5 flex flex-col items-center justify-center">
          <div className="text-center"><div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4"><PlayCircle className="w-8 h-8 text-primary ml-1" /></div><p className="text-sm font-medium mb-1">No active timers</p></div>
        </div>
      ) : (
        <div className="flex-1 p-5">
          <div className="space-y-3">
            {visible.map((timer) => {
              const name = timer.user_name || 'Team member';
              const label = timer.task_title || timer.project_name || timer.description || 'Time tracking';
              return (
                <div key={timer.id} className="flex items-center gap-3">
                  <Avatar className="w-8 h-8 shrink-0"><AvatarFallback>{name.substring(0, 2).toUpperCase()}</AvatarFallback></Avatar>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate text-foreground">{name}</p>
                    <p className="text-xs text-muted-foreground truncate">{label}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-medium text-foreground tabular-nums">{formatHMS(entryElapsedSeconds(timer, now))}</p>
                    {timer.paused_at && <p className="text-[10px] text-muted-foreground">Paused</p>}
                  </div>
                </div>
              );
            })}
            {extra > 0 && <p className="text-xs text-muted-foreground">+{extra} more active {extra === 1 ? 'timer' : 'timers'}</p>}
          </div>
          <Button variant="outline" size="sm" className="w-full mt-4" onClick={() => navigate('/reports')}>View Reports</Button>
        </div>
      )}
    </Card>
  );
}

function DatabaseHealthPanel() {
  const isDemo = backendMode === 'local';
  const [healthStatus, setHealthStatus] = useState<Record<string, { status: 'checking' | 'ok' | 'error', message?: string }>>({});
  const [isChecking, setIsChecking] = useState(false);
  const tablesToCheck = ['profiles', 'organizations', 'organization_members', 'workspaces', 'projects', 'tasks', 'kanban_columns', 'channels', 'messages', 'folders', 'files', 'calendar_events'];
  const checkHealth = async () => {
    setIsChecking(true);
    const newStatus: Record<string, { status: 'checking' | 'ok' | 'error', message?: string }> = {};
    tablesToCheck.forEach(t => newStatus[t] = { status: 'checking' });
    setHealthStatus({ ...newStatus });
    for (const table of tablesToCheck) {
      try {
        const { error } = await client.from(table as any).select('id').limit(1);
        newStatus[table] = error ? { status: 'error', message: 'Not reachable' } : { status: 'ok' };
      } catch { newStatus[table] = { status: 'error', message: 'Not reachable' }; }
      setHealthStatus({ ...newStatus });
    }
    setIsChecking(false);
  };
  return (
    <Card className="glass-panel rounded-2xl h-full flex flex-col border-destructive/20">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 p-4 sm:p-5">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground"><Database className="h-4 w-4 text-primary" /> {isDemo ? 'Demo data connectivity' : 'Workspace data connectivity'}</h2>
          <p className="mt-1 text-xs text-muted-foreground">{isDemo ? 'Checks this browser’s sample data, not a production database.' : 'Checks whether this session can read each data collection.'}</p>
        </div>
        <Button variant="outline" size="sm" onClick={checkHealth} disabled={isChecking}>{isChecking ? 'Checking…' : 'Check data'}</Button>
      </div>
      {Object.keys(healthStatus).length === 0 ? <p className="p-4 text-sm text-muted-foreground">No data check has run yet.</p> : (
      <ScrollArea className="flex-1 p-3">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {tablesToCheck.map((table) => {
            const status = healthStatus[table];
            return (
              <div key={table} className="p-3 rounded-xl bg-background/80 border border-border/50">
                <div className="flex items-center gap-2 mb-2">{status?.status === 'ok' ? <ShieldCheck className="w-4 h-4 text-primary" /> : status?.status === 'error' ? <ShieldAlert className="w-4 h-4 text-destructive" /> : <div className="w-4 h-4 rounded-full border-2 border-primary border-t-transparent animate-spin" />}<span className="text-xs font-semibold truncate">{table}</span></div>
                <span className={`text-[10px] font-medium ${status?.status === 'ok' ? 'text-primary' : 'text-destructive'}`}>{status?.status === 'ok' ? 'Readable' : status?.message}</span>
              </div>
            );
          })}
        </div>
      </ScrollArea>
      )}
    </Card>
  );
}

function RemindersWidget({ reminders, navigate, setReminders }: { reminders: any[], navigate: any, setReminders: any }) {
  const handleComplete = async (e: React.MouseEvent, reminder: any) => {
    e.stopPropagation();
    try {
      await db.reminders.complete(reminder.id);
      setReminders((prev: any[]) => prev.filter(r => r.id !== reminder.id));
      toast.success("Reminder completed");
    } catch (err: any) {
      // Surface the failure and leave local state untouched.
      toast.error("Failed to complete reminder: " + (err?.message ?? "Unknown error"));
    }
  };
  return (
    <Card className="glass-panel rounded-2xl h-full flex flex-col">
      <div className="p-5 border-b border-border/50 flex items-center justify-between">
        <h2 className="text-sm font-bold tracking-wider text-muted-foreground uppercase flex items-center gap-2">
          <BellRing className="w-4 h-4" /> Upcoming Reminders
        </h2>
        <Button variant="ghost" size="sm" onClick={() => navigate('/reminders')} className="text-xs h-8">All reminders</Button>
      </div>
      <ScrollArea className="flex-1">
        <div className="divide-y divide-border/50">
          {reminders.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">No upcoming reminders.</div>
          ) : reminders.map((reminder) => (
            <div key={reminder.id} className="p-4 hover:bg-black/5 dark:hover:bg-white/5 transition-colors flex items-center justify-between group">
              <div className="flex min-w-0 w-full items-start gap-3">
                <Button variant="outline" size="icon" className="h-9 w-9 shrink-0 rounded-md border-border text-muted-foreground hover:text-primary hover:border-primary" aria-label={`Complete ${reminder.title}`} onClick={(e) => handleComplete(e, reminder)}>
                  <Check className="w-4 h-4" />
                </Button>
                <Link to={widgetRecord("/reminders", { reminder: reminder.id })} className={`min-w-0 flex-1 rounded-md py-1.5 ${widgetLinkFocus}`}>
                  <h4 className="font-medium text-sm text-foreground hover:text-primary break-words transition-colors">{reminder.title}</h4>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                      {new Date(reminder.due_date).toLocaleDateString()}
                    </span>
                  </div>
                </Link>
              </div>
            </div>
          ))}
        </div>
      </ScrollArea>
    </Card>
  );
}

function LeaveApprovalsWidget({ requests, navigate }: { requests: any[], navigate: any }) {
  const visible = (requests || []).slice(0, 3);
  const fmtDate = (key: string) =>
    new Date(`${key}T12:00:00`).toLocaleDateString([], { day: 'numeric', month: 'short' });
  return (
    <Card className="glass-panel rounded-2xl h-full flex flex-col">
      <div className="p-5 border-b border-border/50 flex items-center justify-between">
        <h2 className="text-sm font-bold tracking-wider text-muted-foreground uppercase flex items-center gap-2">
          <CalendarOff className="w-4 h-4" /> Leave Approvals
          {requests.length > 0 && (
            <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-xs">{requests.length}</Badge>
          )}
        </h2>
        <Button variant="ghost" size="sm" onClick={() => navigate('/leave?tab=approvals')} className="text-xs h-8">Review</Button>
      </div>
      <ScrollArea className="flex-1">
        {visible.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground">No leave requests waiting for you.</div>
        ) : (
          <div className="divide-y divide-border/50">
            {visible.map((req) => (
              <div
                key={req.id}
                className="p-4 hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
                onClick={() => navigate('/leave?tab=approvals')}
              >
                <p className="text-sm font-medium text-foreground">{req.user_name || 'Team member'}</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {req.type_name || 'Leave'} · {fmtDate(req.start_date)} – {fmtDate(req.end_date)} · {req.days_count}{' '}
                  {req.days_count === 1 ? 'day' : 'days'}
                </p>
              </div>
            ))}
            {requests.length > visible.length && (
              <p className="p-3 text-xs text-muted-foreground text-center">
                +{requests.length - visible.length} more waiting
              </p>
            )}
          </div>
        )}
      </ScrollArea>
    </Card>
  );
}
