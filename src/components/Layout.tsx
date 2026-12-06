import { WorkspaceQuickFind } from "@/components/search/WorkspaceQuickFind";
import { FlowSyncMark } from "@/components/brand/FlowSyncMark";
import RouteBoundary from "./RouteBoundary";
import { notificationDestination } from "@/components/notifications/notificationRouting";
import RoleGuideDialog from "@/components/RoleGuideDialog";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { isPagesDemo } from "@/lib/appRouting";
import { lazy, Suspense, useState, useEffect, useRef } from "react";
import { Outlet, Link, useLocation, useNavigate } from "react-router-dom";
import { Database, LayoutDashboard, FolderKanban, CheckSquare, ListTodo, Users, MessageSquare, Video, FileText, Calendar, CalendarOff, Wallet, Bot, Settings, CreditCard, Menu, Sun, Moon, Bell, LogOut, User, Plus, Building2, Search, Zap, Hash, BarChart2, Clock, BellRing, Timer, BookOpen, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useWorkspace, UserRole } from "@/contexts/WorkspaceContext";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import ScreenRecorder from "./ScreenRecorder";
import GlobalReminders from "./GlobalReminders";
import GlobalAIAssistant from "./GlobalAIAssistant";

const SIDEBAR_PREFERENCE = "flowsync.sidebar.collapsed";
const THEME_PREFERENCE = "flowsync.theme.preference";
type ThemePreference = "workspace" | "light" | "dark";

function readThemePreference(): ThemePreference {
  try {
    const saved = localStorage.getItem(THEME_PREFERENCE);
    return saved === "light" || saved === "dark" ? saved : "workspace";
  } catch {
    return "workspace";
  }
}

const WorkloadDemoDialog = lazy(() => import("./WorkloadDemoDialog"));

const workspaceItems = [
  { title: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { title: "Projects", href: "/projects", icon: FolderKanban },
  { title: "Task Board", href: "/kanban", icon: CheckSquare },
  { title: "Tasks", href: "/tasks", icon: ListTodo },
];

const collaborationItems = [
  { title: "Channels", href: "/channels", icon: Hash },
  { title: "Messages", href: "/messages", icon: MessageSquare },
  { title: "Calendar", href: "/calendar", icon: Calendar },
  { title: "Reminders", href: "/reminders", icon: BellRing },
  { title: "Leave", href: "/leave", icon: CalendarOff },
  { title: "Payroll", href: "/payroll", icon: Wallet },
  { title: "SOPs", href: "/sops", icon: BookOpen },
  { title: "Files", href: "/files", icon: FileText },
  { title: "Video Recording", href: "/video-recording", icon: Video },
];

const systemItems = [
  { title: "Time Tracker", href: "/time-tracker", icon: Timer },
  { title: "Reports", href: "/reports", icon: BarChart2 },
  { title: "AI Assistant", href: "/ai", icon: Bot },
  { title: "Team", href: "/settings?tab=team", icon: Users },
  { title: "Integrations", href: "/integrations", icon: Zap },
  { title: "Billing", href: "/billing", icon: CreditCard },
  { title: "Settings", href: "/settings", icon: Settings },
];

import { backendMode, db } from "@/lib/backend";
import { db as repoDb } from "@/lib/db";
import { saveRecording } from "@/lib/recordings";
import { reminderBucket } from "./reminders/reminderUtils";

const SHIFT_STATUSES = [
  { label: "Working", dotClass: "bg-green-500" },
  { label: "Away", dotClass: "bg-yellow-500" },
  { label: "In Meeting", dotClass: "bg-red-500" },
  { label: "Offline", dotClass: "bg-gray-400" },
] as const;

export default function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { resolvedTheme, setTheme } = useTheme();
  const [themePreference, setThemePreference] = useState(readThemePreference);
  const { userRole, setUserRole, isPreviewingRole, clearRolePreview, userProfile, workspaces, activeWorkspace, setActiveWorkspace, addWorkspace, isLoadingWorkspaces, setSelectedProjectId } = useWorkspace();
  const { toast } = useToast();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [desktopNavCollapsed, setDesktopNavCollapsed] = useState(() => {
    try { return localStorage.getItem(SIDEBAR_PREFERENCE) === "true"; } catch { return false; }
  });
  useEffect(() => {
    try { localStorage.setItem(SIDEBAR_PREFERENCE, String(desktopNavCollapsed)); } catch { /* In-memory preference still works. */ }
  }, [desktopNavCollapsed]);
  const [workloadDemoOpen, setWorkloadDemoOpen] = useState(false);
  const [isCreateWorkspaceOpen, setIsCreateWorkspaceOpen] = useState(false);
  const [newWorkspaceName, setNewWorkspaceName] = useState("");
  const [newWorkspaceColor, setNewWorkspaceColor] = useState("bg-primary");

  const [notificationMenuOpen, setNotificationMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [remindersCount, setRemindersCount] = useState(0);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const notificationWorkspace = activeWorkspace?.id;
  const notificationUser = currentUser?.id;
  const notificationScope = `${notificationWorkspace || ""}:${notificationUser || ""}`;
  const currentNotificationScope = useRef(notificationScope);
  const mainContentRef = useRef<HTMLDivElement>(null);
  currentNotificationScope.current = notificationScope;

  useEffect(() => {
    let active = true;
    db.auth.getUser().then(({ data: { user } }) => {
      if (active) setCurrentUser(user ?? null);
    }).catch(() => { if (active) setCurrentUser(null); });
    return () => { active = false; };
  }, [userProfile?.id]);

  useEffect(() => {
    setNotifications([]);
    setNotificationMenuOpen(false);
    if (!notificationWorkspace || !notificationUser) return;
    let active = true;
    const fetchNotifications = async () => {
      try {
        const { data, error } = await db.from("notifications")
          .select("id, type, title, content, link, created_at, is_read")
          .eq("workspace_id", notificationWorkspace)
          .eq("user_id", notificationUser)
          .eq("is_read", false)
          .order("created_at", { ascending: false })
          .limit(30);
        if (error) throw error;
        if (active) setNotifications(data || []);
      } catch (error) {
        console.error("Failed to fetch notifications", error);
      }
    };
    void fetchNotifications();
    const subscription = db.channel(`notifications:${notificationWorkspace}:${notificationUser}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${notificationUser}` }, (payload: any) => {
        const row = payload?.eventType === "DELETE" ? payload?.old : payload?.new;
        if (!row?.workspace_id || row.workspace_id === notificationWorkspace) void fetchNotifications();
      }).subscribe();
    return () => {
      active = false;
      db.removeChannel(subscription);
    };
  }, [notificationWorkspace, notificationUser]);

  useEffect(() => {
    if (!activeWorkspace || !currentUser) return;
    
    const fetchRemindersCount = async () => {
      try {
        // Badge = upcoming + overdue (FLOWS §9). Overdue is derived from the
        // due date, not a stored status, so count via the reminders repo and
        // the shared bucket logic rather than a stored-status query.
        const reminders = await repoDb.reminders.list(activeWorkspace.id, currentUser.id);
        const now = new Date();
        const count = (reminders as any[]).filter(r => {
          const bucket = reminderBucket(r, now);
          return bucket === 'upcoming' || bucket === 'overdue';
        }).length;
        setRemindersCount(count);
      } catch (err) {
        console.error("Failed to fetch reminders count", err);
      }
    };
    
    fetchRemindersCount();
    
    const remindersSub = db      .channel(`public:reminders:workspace_id=eq.${activeWorkspace.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reminders', filter: `user_id=eq.${currentUser.id}` }, () => {
        fetchRemindersCount();
      })
      .subscribe();

    return () => {
      db.removeChannel(remindersSub);
    };
  }, [activeWorkspace, currentUser]);

  const handleMarkAllRead = async () => {
    if (!activeWorkspace || !currentUser) return;
    try {
      await (repoDb as any).notifications.markAllRead(activeWorkspace.id, currentUser.id);
      setNotifications([]);
    } catch (err: any) {
      console.error(err);
      toast({ variant: "destructive", title: "Failed to mark notifications as read", description: err?.message || "Please try again." });
    }
  };

  const handleMarkRead = async (notification: { id: string; type?: unknown; link?: unknown }) => {
    if (!notificationWorkspace || !notificationUser) return;
    try {
      const read = await repoDb.notifications.markRead(notification.id, notificationWorkspace, notificationUser);
      if (currentNotificationScope.current !== notificationScope) return;
      if (!read?.is_read) throw new Error("This notification is no longer available.");
      setNotifications((prev) => prev.filter((row) => row.id !== notification.id));
      const destination = notificationDestination(notification);
      if (destination) {
        setNotificationMenuOpen(false);
        navigate(destination);
      }
    } catch (error) {
      toast({ variant: "destructive", title: "Could not open notification", description: error instanceof Error ? error.message : "Please try again." });
    }
  };

  // ── Shift status (B4) ──────────────────────────────────────────────────
  // Stored on the profile's `status` field — the same field DM presence reads.
  const [shiftStatus, setShiftStatus] = useState<string>("Working");
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  useEffect(() => {
    if (!currentUser?.id) return;
    let cancelled = false;
    (async () => {
      try {
        const profile = await (repoDb as any).profiles.get(currentUser.id);
        if (!cancelled && profile?.status) setShiftStatus(profile.status);
      } catch (err) {
        console.error("Failed to load profile status", err);
      }
    })();
    return () => { cancelled = true; };
  }, [currentUser?.id]);

  const handleShiftStatus = async (status: string) => {
    if (!currentUser?.id || isUpdatingStatus || status === shiftStatus) return;
    setIsUpdatingStatus(true);
    try {
      await (repoDb as any).profiles.updateStatus(currentUser.id, status);
      setShiftStatus(status);
    } catch (err: any) {
      console.error(err);
      toast({ variant: "destructive", title: "Failed to update status", description: err?.message || "Please try again." });
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  useEffect(() => {
    if (themePreference !== "workspace") {
      setTheme(themePreference);
    } else if (activeWorkspace) {
      setTheme(activeWorkspace.appearance?.themeMode ?? "system");
    }
  }, [activeWorkspace, themePreference, setTheme]);

  const chooseTheme = (preference: ThemePreference) => {
    setThemePreference(preference);
    try {
      if (preference === "workspace") localStorage.removeItem(THEME_PREFERENCE);
      else localStorage.setItem(THEME_PREFERENCE, preference);
    } catch { /* The in-memory preference still works. */ }
  };

  const isClient = userRole === 'Client';

  const filteredWorkspaceItems = workspaceItems.filter(item => {
    if (isClient) return ['Projects', 'Task Board'].includes(item.title);
    return true;
  });

  const filteredCollaborationItems = collaborationItems.filter(item => {
    if (isClient) return ['Messages', 'Calendar', 'Files'].includes(item.title);
    return true;
  });

  const filteredSystemItems = systemItems.filter(item => {
    if (isClient) return false;
    return true;
  });

  const commsPaths = new Set(["/channels", "/messages"]);
  const operationsPaths = new Set(["/leave", "/payroll", "/time-tracker", "/reports"]);
  const knowledgePaths = new Set(["/files", "/sops", "/video-recording"]);
  const toolsPaths = new Set(["/calendar", "/reminders", "/ai"]);
  const adminRole = ["Super Admin", "Owner", "Admin"].includes(userRole);
  const workItems = [...filteredWorkspaceItems].sort((a, b) => {
    const order = userRole === "Member" ? ["/dashboard", "/tasks", "/projects", "/kanban"] : ["/dashboard", "/projects", "/tasks", "/kanban"];
    return order.indexOf(a.href) - order.indexOf(b.href);
  }).map((item) => userRole === "Member" && item.href === "/tasks" ? { ...item, href: "/tasks?scope=mine", title: "My Tasks" } : item);
  const navGroups = [
    { title: userRole === "Member" ? "My work" : "Work", items: workItems },
    { title: "Chat", items: filteredCollaborationItems.filter((item) => commsPaths.has(item.href)) },
    { title: "Knowledge & files", items: filteredCollaborationItems.filter((item) => knowledgePaths.has(item.href)) },
    { title: "Daily tools", items: [...filteredCollaborationItems, ...filteredSystemItems].filter((item) => toolsPaths.has(item.href)) },
    { title: "Operations", items: [...filteredCollaborationItems, ...filteredSystemItems].filter((item) => operationsPaths.has(item.href)) },
    { title: adminRole ? "Administration" : "Settings & workspace", items: filteredSystemItems.filter((item) => !operationsPaths.has(item.href) && !toolsPaths.has(item.href)) },
  ];

  const renderNavGroup = ({ title, items }: (typeof navGroups)[number], compact: boolean) => (
    <div key={title} className={compact ? "mb-2 border-b border-border pb-2 last:border-0" : "mb-4"}>
      <h4 className={compact ? "sr-only" : "mb-1.5 px-4 text-[11px] font-semibold text-muted-foreground tracking-wider uppercase"}>{title}</h4>
      <div className="space-y-0.5 px-2">
        {items.map((item) => {
          const [path, search] = item.href.split("?");
          const currentParams = new URLSearchParams(location.search);
          const onTeam = location.pathname === "/settings" && currentParams.get("tab") === "team";
          const queryMatches = !search || [...new URLSearchParams(search)].every(([key, value]) => currentParams.get(key) === value);
          const isActive = location.pathname === path && queryMatches && (path !== "/settings" || !!search || !onTeam);
          const link = (
            <Link
              key={item.href}
              to={item.href}
              aria-label={compact ? item.title : undefined}
              aria-current={isActive ? "page" : undefined}
              onClick={() => {
                setMobileNavOpen(false);
                if (item.title === 'Projects') {
                  setSelectedProjectId(null);
                }
              }}
              className={`group flex items-center min-h-10 rounded-lg py-2 text-sm transition-colors relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${compact ? "justify-center px-1" : "gap-3 px-3"} ${
                isActive 
                  ? "active-nav-item bg-primary/10 text-primary font-semibold"
                  : "text-foreground/70 font-semibold hover:bg-secondary/80 hover:text-foreground"
              }`}
            >
              <item.icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground'}`} />
              {!compact && <span className="flex-1">{item.title}</span>}
              {item.title === 'Reminders' && remindersCount > 0 && (
                <Badge variant="secondary" className={compact ? "absolute right-0.5 top-0.5 bg-primary px-1 py-0 text-[9px] tabular-nums text-primary-foreground" : "bg-primary/20 text-primary text-xs px-1.5 py-0 min-w-[20px] text-center"}>{compact && remindersCount > 99 ? "99+" : remindersCount}</Badge>
              )}
              {isActive && (
                <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 bg-primary rounded-r-full" />
              )}
            </Link>
          );
          return compact ? (
            <Tooltip key={item.href}>
              <TooltipTrigger asChild>{link}</TooltipTrigger>
              <TooltipContent side="right">{item.title}</TooltipContent>
            </Tooltip>
          ) : link;
        })}
      </div>
    </div>
  );

  const handleWorkspaceSwitch = (ws: any) => {
    setActiveWorkspace(ws);
    toast({
      title: "Workspace Switched",
      description: `You are now viewing ${ws.name}`,
    });
  };

  const handleCreateWorkspace = async () => {
    if (!newWorkspaceName) return;
    try {
      await addWorkspace({
        name: newWorkspaceName,
      });
      setIsCreateWorkspaceOpen(false);
      setNewWorkspaceName("");
      toast({
        title: "Workspace Created",
        description: `${newWorkspaceName} has been created successfully.`,
      });
    } catch (e: any) {
      toast({
        variant: "destructive",
        title: "Failed to Create Workspace",
        description: e.message || "An unexpected error occurred.",
      });
    }
  };

  const WorkspaceRail = () => (
    <div className="sidebar-container w-[72px] shrink-0 flex flex-col items-center py-4 bg-[var(--sidebar-bg,hsl(var(--sidebar-background)))] border-r border-border h-full">
      <TooltipProvider delayDuration={0}>
        <div className="space-y-4 flex-1 flex flex-col items-center w-full">
          {workspaces.map((ws) => (
            <Tooltip key={ws.id}>
              <TooltipTrigger asChild>
                <button 
                  onClick={() => handleWorkspaceSwitch(ws)}
                  aria-label={`Switch to ${ws.name}`}
                  aria-pressed={activeWorkspace?.id === ws.id}
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center font-bold text-sm transition-all overflow-hidden ${activeWorkspace?.id === ws.id ? "bg-primary text-primary-foreground shadow-lg ring-2 ring-offset-2 ring-offset-background" : "bg-slate-300 dark:bg-slate-800 hover:bg-slate-400 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300"}`}
                >
                  {ws.logoUrl ? (
                    <img src={ws.logoUrl} alt={ws.name} className="w-full h-full object-cover bg-white" />
                  ) : (
                    ws.initials
                  )}
                </button>
              </TooltipTrigger>
              <TooltipContent side="right">{ws.name}</TooltipContent>
            </Tooltip>
          ))}

          <div className="w-8 h-px bg-border my-2" />

          <Tooltip>
            <TooltipTrigger asChild>
              <button 
                onClick={() => setIsCreateWorkspaceOpen(true)}
                aria-label="Add workspace"
                className="w-12 h-12 rounded-2xl border-2 border-dashed border-border flex items-center justify-center text-muted-foreground hover:border-primary hover:text-primary transition-colors"
              >
                <Plus className="w-5 h-5" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right">Add Workspace</TooltipContent>
          </Tooltip>
        </div>
      </TooltipProvider>

      <Dialog open={isCreateWorkspaceOpen} onOpenChange={setIsCreateWorkspaceOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Create Workspace</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="name">Workspace Name</Label>
              <Input 
                id="name" 
                placeholder="e.g. Acme Corp" 
                value={newWorkspaceName}
                onChange={(e) => {
                  setNewWorkspaceName(e.target.value);
                }}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsCreateWorkspaceOpen(false)}>Cancel</Button>
            <Button onClick={handleCreateWorkspace}>Create Workspace</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );

  const renderNavigationSidebar = (compact = false) => (
    <div className="sidebar-container min-w-0 flex-1 flex flex-col h-full bg-[var(--sidebar-bg,hsl(var(--sidebar-background)))] border-r border-border">
      <div className={`h-16 shrink-0 flex items-center border-b border-border gap-3 ${compact ? "justify-center px-2" : "px-6"}`}>
        {activeWorkspace?.logoUrl
          ? <img src={activeWorkspace.logoUrl} alt="" className="h-8 w-8 rounded-lg object-cover bg-white shrink-0" />
          : <FlowSyncMark /> }
        <div className={compact ? "sr-only" : "min-w-0"}>
          <h2 className="truncate text-sm font-bold text-foreground" title={activeWorkspace?.name}>{activeWorkspace?.name || "FlowSync"}</h2>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">{isPagesDemo ? `Sample role: ${userRole}` : userRole}</p>
        </div>
      </div>
      <ScrollArea className="min-h-0 flex-1 py-4">
        <nav id={compact ? "workspace-pages-compact" : undefined} aria-label="Workspace pages">
          {navGroups.filter((group) => group.items.length > 0).map((group) => renderNavGroup(group, compact))}
        </nav>
      </ScrollArea>
      <div className="shrink-0 space-y-0.5 border-t border-border p-2">
        {isPagesDemo && backendMode === "local" && <Button variant="ghost" aria-label={compact ? "Scale demo" : undefined} title={compact ? "Scale demo" : undefined} className={`w-full gap-2 text-muted-foreground ${compact ? "px-0" : "justify-start"}`} onClick={() => { setMobileNavOpen(false); setWorkloadDemoOpen(true); }}>
          <Database aria-hidden className="h-4 w-4" /> {!compact && "Scale demo"}
        </Button>}
        <RoleGuideDialog compact={compact} role={userRole} onStopPreview={isPreviewingRole ? clearRolePreview : undefined} onPreviewRole={isPagesDemo && backendMode === "local" ? (nextRole) => { setUserRole(nextRole); setMobileNavOpen(false); } : undefined} />
      </div>
    </div>
  );

  if (isLoadingWorkspaces) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="text-center space-y-4">
          <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto"></div>
          <p className="text-muted-foreground">Loading workspaces...</p>
        </div>
      </div>
    );
  }

  if (!activeWorkspace) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="text-center space-y-4">
          <h2 className="text-2xl font-bold">No Workspaces Found</h2>
          <p className="text-muted-foreground">Please create a workspace to continue.</p>
          <Button onClick={() => setIsCreateWorkspaceOpen(true)}>Create Workspace</Button>
        </div>
        <Dialog open={isCreateWorkspaceOpen} onOpenChange={setIsCreateWorkspaceOpen}>
          <DialogContent className="sm:max-w-[425px]">
            <DialogHeader>
              <DialogTitle>Create Workspace</DialogTitle>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="grid gap-2">
                <Label htmlFor="name">Workspace Name</Label>
                <Input 
                  id="name" 
                  placeholder="e.g. Acme Corp" 
                  value={newWorkspaceName}
                  onChange={(e) => {
                    setNewWorkspaceName(e.target.value);
                  }}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsCreateWorkspaceOpen(false)}>Cancel</Button>
              <Button onClick={handleCreateWorkspace}>Create Workspace</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  return (
    <div className="flex h-dvh overflow-hidden w-full bg-background">
      <a
        href="#workspace-main-content"
        onClick={(event) => {
          // This app uses hash routes in the Pages demo. Move focus without replacing the route.
          event.preventDefault();
          mainContentRef.current?.focus();
        }}
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[60] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:font-semibold focus:text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        Skip to main content
      </a>
      {/* Mobile Sidebar */}
      <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
        <SheetTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Open workspace navigation" className="lg:hidden absolute top-3 left-3 z-50">
            <Menu className="h-5 w-5" />
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="w-[min(320px,100vw)] p-0 flex">
          <SheetTitle className="sr-only">Workspace navigation</SheetTitle>
          <SheetDescription className="sr-only">Switch workspaces or open a workspace page.</SheetDescription>
          <WorkspaceRail />
          {renderNavigationSidebar()}
        </SheetContent>
      </Sheet>

      {/* Desktop Sidebar */}
      <div id="desktop-workspace-sidebar" className={`hidden lg:flex h-full shrink-0 ${
        desktopNavCollapsed ? "w-[128px]" :
        activeWorkspace?.appearance?.sidebarLayout === 'Compact' ? 'w-[240px]' : 
        activeWorkspace?.appearance?.sidebarLayout === 'Expanded' ? 'w-[380px]' : 
        'w-[288px]'
      }`}>
        <WorkspaceRail />
        {renderNavigationSidebar(desktopNavCollapsed)}
      </div>

      {/* Main Content */}
      <main className="min-w-0 flex-1 flex flex-col overflow-hidden relative">
<header className="header-container h-16 shrink-0 flex items-center justify-end pl-14 pr-3 lg:px-6 gap-1 sm:gap-2 bg-background border-b border-border shadow-sm z-40">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={desktopNavCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!desktopNavCollapsed}
            aria-controls="desktop-workspace-sidebar"
            title={desktopNavCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setDesktopNavCollapsed((collapsed) => !collapsed)}
            className="mr-auto hidden shrink-0 text-muted-foreground lg:inline-flex"
          >
            {desktopNavCollapsed ? <PanelLeftOpen aria-hidden className="h-5 w-5" /> : <PanelLeftClose aria-hidden className="h-5 w-5" />}
          </Button>
          <WorkspaceQuickFind />
          <GlobalReminders />
          <GlobalAIAssistant />
          
          <ScreenRecorder hideIdleTrigger={location.pathname === "/video-recording"} onSave={async (file) => {
            if (!activeWorkspace || !file.blob) return;
            try {
              const { data: { user } } = await db.auth.getUser();
              const userId = user?.id || currentUser?.id;
              if (!userId) return;
              await saveRecording({
                workspaceId: activeWorkspace.id,
                userId,
                blob: file.blob,
                name: file.name,
                durationSeconds: file.durationSeconds ?? 0,
              });
              window.dispatchEvent(new CustomEvent('onScreenRecordingSaved', { detail: file }));
            } catch (err) {
              console.error("Failed to save screen recording", err);
              toast({ variant: "destructive", title: "Failed to save recording", description: (err as any)?.message || "Please try again." });
            }
          }} />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Color theme" title="Color theme" className="text-muted-foreground hover:text-primary dark:hover:text-accent hover:bg-accent/10">
                {resolvedTheme === "dark" ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-40">
              <DropdownMenuLabel>Color theme on this device</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={themePreference} onValueChange={(value) => chooseTheme(value as ThemePreference)}>
                <DropdownMenuRadioItem value="light">Light</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="dark">Dark</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="workspace">Use workspace default</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>

          <Popover open={notificationMenuOpen} onOpenChange={setNotificationMenuOpen}>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Notifications" className="relative hover:text-primary dark:hover:text-accent hover:bg-accent/10">
                <Bell className="w-5 h-5 text-muted-foreground" />
                {notifications.length > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-accent rounded-full border-2 border-background"></span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[min(20rem,calc(100vw-1.5rem))] p-0">
              <div className="p-4 border-b border-border/50 flex items-center justify-between">
                <h3 className="font-semibold text-foreground">Notifications</h3>
                {notifications.length > 0 && (
                  <Badge variant="secondary" className="bg-accent/10 text-primary dark:text-accent">{notifications.length === 30 ? "30+" : notifications.length} New</Badge>
                )}
              </div>
              <ScrollArea className="h-80">
                <div className="p-2 space-y-1">
                  {notifications.length > 0 ? notifications.map((notif) => (
                    <button
                      type="button"
                      key={notif.id}
                      onClick={() => void handleMarkRead(notif)}
                      className="flex w-full gap-3 rounded-lg p-3 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className={`mt-0.5 text-primary dark:text-accent`}>
                        <Bell className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-sm font-medium text-foreground">{notif.title}</p>
                        <p className="text-xs text-muted-foreground line-clamp-1">{notif.content}</p>
                        <p className="text-[10px] text-muted-foreground mt-1">{new Date(notif.created_at).toLocaleString()}</p>
                      </div>
                    </button>
                  )) : (
                    <div className="p-8 text-center text-muted-foreground text-sm">
                      No new notifications
                    </div>
                  )}
                </div>
              </ScrollArea>
              <div className="p-2 border-t border-border/50 flex flex-col gap-1">
                {notifications.length > 0 && (
                  <Button variant="ghost" className="w-full text-xs text-muted-foreground" onClick={handleMarkAllRead}>Mark all as read</Button>
                )}
                <Button variant="ghost" className="w-full text-sm text-primary dark:text-accent" onClick={() => { setNotificationMenuOpen(false); navigate("/notifications"); }}>
                  View All Notifications
                </Button>
              </div>
            </PopoverContent>
          </Popover>
          
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label="Account menu" className="relative ml-1 shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <Avatar className="h-8 w-8 border border-primary/20">
                  <AvatarImage src={userProfile?.avatarUrl || undefined} alt="" />
                  <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">
                    {userProfile?.name?.substring(0, 2).toUpperCase() || "ME"}
                  </AvatarFallback>
                </Avatar>
                <span className={`absolute bottom-0 right-0 w-2.5 h-2.5 border-2 border-background rounded-full ${SHIFT_STATUSES.find(s => s.label === shiftStatus)?.dotClass || "bg-green-500"}`}></span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <div className="flex items-center justify-start gap-2 p-2">
                <div className="flex flex-col space-y-1 leading-none">
                  <p className="font-medium">{userProfile?.name || "User"}</p>
                  <p className="w-[200px] truncate text-sm text-muted-foreground">
                    {userProfile?.email || "user@oneflow.ai"}
                  </p>
                </div>
              </div>
              <DropdownMenuSeparator />
              <div className="px-2 py-1.5">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Shift Status</p>
                <div className="grid grid-cols-2 gap-1">
                  {SHIFT_STATUSES.map(({ label, dotClass }) => (
                    <Button
                      key={label}
                      variant={shiftStatus === label ? "default" : "outline"}
                      size="sm"
                      className="h-8 text-xs justify-start px-2"
                      disabled={isUpdatingStatus}
                      onClick={() => handleShiftStatus(label)}
                      aria-pressed={shiftStatus === label}
                    >
                      <span className={`w-2 h-2 rounded-full ${dotClass} mr-2`}></span>{label}
                    </Button>
                  ))}
                </div>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => navigate('/settings?tab=profile')}>
                <User className="mr-2 h-4 w-4" />
                <span>My Profile</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate('/billing')}>
                <CreditCard className="mr-2 h-4 w-4" />
                <span>Billing</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate('/sops')}>
                <FileText className="mr-2 h-4 w-4" />
                <span>SOPs</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={async () => {
                await db.auth.signOut();
                navigate('/');
              }}>
                <LogOut className="mr-2 h-4 w-4" />
                <span>{isPagesDemo ? "Leave demo" : "Log out"}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>
        {isPagesDemo && <p className="shrink-0 border-b border-border bg-muted px-4 py-2 text-xs text-muted-foreground">Demo workspace. Changes are saved only in this browser. Use sample data only.</p>}
        <div id="workspace-main-content" ref={mainContentRef} tabIndex={-1} className={`min-h-0 flex-1 overflow-y-auto focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring ${
          activeWorkspace?.appearance?.density === 'Compact' ? 'p-2 md:p-4' : 
          activeWorkspace?.appearance?.density === 'Spacious' ? 'p-6 md:p-12' : 
          'p-4 md:p-8'
        }`}>
          <Suspense fallback={<p className="py-4 text-sm text-muted-foreground" role="status">Loading workspace page…</p>}>
            <RouteBoundary><Outlet /></RouteBoundary>
          </Suspense>
        </div>
      </main>
      {workloadDemoOpen && (
        <Suspense fallback={null}>
          <WorkloadDemoDialog open onOpenChange={setWorkloadDemoOpen} />
        </Suspense>
      )}
    </div>
  );
}

