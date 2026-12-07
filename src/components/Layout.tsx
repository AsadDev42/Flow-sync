import { getWorkspaceNavigation, getWorkspaceSections, type WorkspaceSection } from "./workspaceNavigation";
import { WorkspaceQuickFind } from "@/components/search/WorkspaceQuickFind";
import { FlowSyncMark } from "@/components/brand/FlowSyncMark";
import RouteBoundary from "./RouteBoundary";
import { notificationDestination } from "@/components/notifications/notificationRouting";
import RoleGuideDialog from "@/components/RoleGuideDialog";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { isPagesDemo } from "@/lib/appRouting";
import { lazy, Suspense, useState, useEffect, useRef, type FormEvent } from "react";
import { Outlet, Link, useLocation, useNavigate } from "react-router-dom";
import { Database, FileText, CreditCard, Menu, Sun, Moon, Bell, LogOut, User, Plus, ChevronDown, Check, PanelLeftClose, PanelLeftOpen, ChevronsLeft, ChevronsRight, CalendarDays, Sparkles, Grid3X3, House, ListTodo, Hash, MessageSquare } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import ScreenRecorder from "./ScreenRecorder";
import GlobalReminders from "./GlobalReminders";
import GlobalAIAssistant from "./GlobalAIAssistant";

const SIDEBAR_PREFERENCE = "flowsync.sidebar.collapsed";
const WORKSPACE_RAIL_PREFERENCE = "flowsync.workspaceRail.collapsed";
const SECTION_RAIL_WIDTH = 56;
const THEME_PREFERENCE = "flowsync.theme.preference";
type ThemePreference = "workspace" | "light" | "dark";

function readThemePreference(): ThemePreference {
  try {
    const saved = localStorage.getItem(THEME_PREFERENCE);
    return saved === "light" || saved === "dark" || saved === "workspace" ? saved : "light";
  } catch {
    return "light";
  }
}

const WorkloadDemoDialog = lazy(() => import("./WorkloadDemoDialog"));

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
  const [mobileWorkspaceSwitcherOpen, setMobileWorkspaceSwitcherOpen] = useState(false);
  const [desktopWorkspaceSwitcherOpen, setDesktopWorkspaceSwitcherOpen] = useState(false);
  const mobileWorkspaceTrigger = useRef<HTMLButtonElement>(null);
  const mobileNavTrigger = useRef<HTMLButtonElement>(null);
  const desktopWorkspaceTrigger = useRef<HTMLButtonElement>(null);
  const workspaceDialogSource = useRef<"mobile" | "desktop" | null>(null);
  useEffect(() => {
    if (!mobileNavOpen) setMobileWorkspaceSwitcherOpen(false);
  }, [mobileNavOpen]);
  const [desktopNavCollapsed, setDesktopNavCollapsed] = useState(() => {
    try { return localStorage.getItem(SIDEBAR_PREFERENCE) === "true"; } catch { return false; }
  });
  useEffect(() => {
    try { localStorage.setItem(SIDEBAR_PREFERENCE, String(desktopNavCollapsed)); } catch { /* In-memory preference still works. */ }
  }, [desktopNavCollapsed]);
  const [desktopWorkspaceRailCollapsed, setDesktopWorkspaceRailCollapsed] = useState(() => {
    try { return localStorage.getItem(WORKSPACE_RAIL_PREFERENCE) === "true"; } catch { return false; }
  });
  useEffect(() => {
    try { localStorage.setItem(WORKSPACE_RAIL_PREFERENCE, String(desktopWorkspaceRailCollapsed)); } catch { /* In-memory preference still works. */ }
  }, [desktopWorkspaceRailCollapsed]);
  const [workloadDemoOpen, setWorkloadDemoOpen] = useState(false);
  const [isCreateWorkspaceOpen, setIsCreateWorkspaceOpen] = useState(false);
  const [newWorkspaceName, setNewWorkspaceName] = useState("");
  const [isCreatingWorkspace, setIsCreatingWorkspace] = useState(false);
  const [createWorkspaceError, setCreateWorkspaceError] = useState("");
  const [workspaceStatus, setWorkspaceStatus] = useState("");
  const workspaceCreatePending = useRef(false);
  const emptyWorkspaceTrigger = useRef<HTMLButtonElement>(null);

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
      setTheme(activeWorkspace.appearance?.themeMode ?? "light");
    }
  }, [activeWorkspace, themePreference, setTheme]);

  const chooseTheme = (preference: ThemePreference) => {
    setThemePreference(preference);
    try {
      localStorage.setItem(THEME_PREFERENCE, preference);
    } catch { /* The in-memory preference still works. */ }
  };

  const nextTheme = resolvedTheme === "dark" ? "light" : "dark";
  const themeAction = `Switch to ${nextTheme} theme`;

  const navGroups = getWorkspaceNavigation(userRole);
  const sections = getWorkspaceSections(userRole);
  const pathname = location.pathname;
  const activeSection = sections.find((section) =>
    section.groups.some(({ items }) => items.some(({ href }) => {
      const path = href.split("?")[0];
      return pathname === path || pathname.startsWith(path + "/");
    })),
  ) ?? sections[0];
  const sectionIcons = { home: House, planner: CalendarDays, ai: Sparkles, more: Grid3X3 };

  const navBadgeClass = (compact: boolean) => compact
    ? "absolute right-0.5 top-0.5 bg-primary px-1 py-0 text-[9px] tabular-nums text-primary-foreground"
    : "bg-primary/20 text-primary text-xs px-1.5 py-0 min-w-[20px] text-center";
  const renderNavGroup = ({ id, title, items }: (typeof navGroups)[number], compact: boolean, desktop: boolean, dense = false) => (
    <div key={id} id={desktop ? `workspace-section-${id}` : undefined} className={dense ? "mb-4 scroll-m-2 last:mb-0" : "mb-3 scroll-m-2 last:mb-0"}>
      {!["home", "main-links"].includes(id) && <h3 className={compact ? "sr-only" : "px-4 pb-1 text-xs font-medium text-muted-foreground"}>{title}</h3>}
      <div className="space-y-0.5 px-2">
        {items.map((item) => {
          const [path, search] = item.href.split("?");
          const currentParams = new URLSearchParams(location.search);
          const queryMatches = search
            ? [...new URLSearchParams(search)].every(([key, value]) => currentParams.get(key) === value)
            : !(dense && path === "/tasks" && currentParams.get("scope") === "mine");
          const exactPath = location.pathname === path;
          const matchesSection = exactPath || (path === "/projects" && location.pathname.startsWith("/projects/"));
          const isActive = matchesSection && queryMatches;
          const link = (
            <Link
              key={item.href}
              to={item.href}
              aria-label={compact ? item.title : undefined}
              aria-current={isActive ? (exactPath ? "page" : "location") : undefined}
              onClick={() => {
                setMobileNavOpen(false);
                if (path === "/projects") {
                  setSelectedProjectId(null);
                }
              }}
              className={`group relative flex items-center rounded-lg text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${compact ? "min-h-9 justify-center px-1 py-2" : dense ? "min-h-8 gap-2.5 px-2.5 py-1" : "min-h-10 gap-3 px-3 py-2"} ${
                isActive 
                  ? dense ? "active-nav-item bg-slate-200 text-slate-950 font-semibold dark:bg-white/10 dark:text-white" : "active-nav-item bg-primary/15 text-primary font-semibold"
                  : "text-foreground/80 font-medium hover:bg-secondary/70 hover:text-foreground"
              }`}
            >
              <item.icon aria-hidden="true" className={`h-4 w-4 shrink-0 ${isActive ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground'}`} />
              {!compact && <span className="min-w-0 flex-1 truncate">{item.title}</span>}
              {path === "/reminders" && remindersCount > 0 && (
                <Badge aria-hidden="true" variant="secondary" className={navBadgeClass(compact)}>{compact && remindersCount > 99 ? "99+" : remindersCount}</Badge>
              )}
              {isActive && !dense && (
                <span aria-hidden="true" className="absolute inset-y-3 left-1 w-0.5 rounded-full bg-primary" />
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
    setWorkspaceStatus(`Now viewing ${ws.name}.`);
  };

  const handleCreateWorkspace = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = newWorkspaceName.trim();
    if (!name || workspaceCreatePending.current) return;
    workspaceCreatePending.current = true;
    setIsCreatingWorkspace(true);
    setCreateWorkspaceError("");
    try {
      await addWorkspace({ name });
      setIsCreateWorkspaceOpen(false);
      setNewWorkspaceName("");
      setWorkspaceStatus(`Workspace ${name} created and selected.`);
    } catch {
      setCreateWorkspaceError("Couldn’t create the workspace. Try again.");
    } finally {
      workspaceCreatePending.current = false;
      setIsCreatingWorkspace(false);
    }
  };

  const renderWorkspaceCreateDialog = () => (
    <Dialog open={isCreateWorkspaceOpen} onOpenChange={(open) => {
      if (!open && workspaceCreatePending.current) return;
      if (!open) setCreateWorkspaceError("");
      setIsCreateWorkspaceOpen(open);
    }}>
      <DialogContent className="sm:max-w-[425px]" onCloseAutoFocus={(event) => {
        const source = workspaceDialogSource.current;
        workspaceDialogSource.current = null;
        const trigger = source === "mobile" ? mobileNavTrigger.current :
          source === "desktop" ? desktopWorkspaceTrigger.current : emptyWorkspaceTrigger.current;
        if (!trigger) return;
        event.preventDefault();
        trigger.focus();
      }}>
        <DialogHeader>
          <DialogTitle>Create Workspace</DialogTitle>
          <DialogDescription>Create a separate place for your team's work.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleCreateWorkspace}>
          <div className="grid gap-2 py-4">
            <Label htmlFor="new-workspace-name">Workspace Name</Label>
            <Input id="new-workspace-name" placeholder="e.g. Acme Corp" value={newWorkspaceName}
              readOnly={isCreatingWorkspace}
              onChange={(event) => {
                setNewWorkspaceName(event.target.value);
                if (createWorkspaceError) setCreateWorkspaceError("");
              }} />
            {createWorkspaceError && <p role="alert" className="text-sm text-destructive">{createWorkspaceError}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={isCreatingWorkspace} onClick={() => {
              setCreateWorkspaceError("");
              setIsCreateWorkspaceOpen(false);
            }}>Cancel</Button>
            <Button type="submit" disabled={isCreatingWorkspace || !newWorkspaceName.trim()}>
              {isCreatingWorkspace ? "Creating workspace…" : "Create Workspace"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );

  const pageSidebarAction = desktopNavCollapsed ? "Expand sidebar" : "Collapse sidebar";
  const renderPageSidebarToggle = (className: string) => (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={pageSidebarAction}
      aria-expanded={!desktopNavCollapsed}
      aria-controls="desktop-page-sidebar"
      title={pageSidebarAction}
      onClick={() => setDesktopNavCollapsed((collapsed) => !collapsed)}
      className={`shrink-0 text-muted-foreground ${className}`}
    >
      {desktopNavCollapsed ? <PanelLeftOpen aria-hidden className="h-5 w-5" /> : <PanelLeftClose aria-hidden className="h-5 w-5" />}
    </Button>
  );

  const sectionRailAction = desktopWorkspaceRailCollapsed ? "Show section shortcuts" : "Hide section shortcuts";
  const desktopNavigationWidth = desktopNavCollapsed ? 56 :
    activeWorkspace?.appearance?.sidebarLayout === "Compact" ? 190 :
    activeWorkspace?.appearance?.sidebarLayout === "Expanded" ? 332 : 294;

  const workspaceSwitcherLabel = `Switch workspace: ${activeWorkspace?.name || "FlowSync"}`;
  const renderWorkspaceIdentity = (compact: boolean, desktop: boolean) => <>
    {activeWorkspace?.logoUrl
      ? <img src={activeWorkspace.logoUrl} alt="" className="size-6 shrink-0 rounded-md bg-white object-cover" />
      : <span className="grid size-6 shrink-0 place-items-center overflow-hidden rounded-md [&>svg]:size-6"><FlowSyncMark /></span>}
    {!compact && <>
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate text-sm font-semibold">{activeWorkspace?.name || "FlowSync"}</span>
        <span className={desktop && !isPreviewingRole ? "sr-only" : "block truncate text-xs text-muted-foreground"}>{isPagesDemo ? `Sample role: ${userRole}` : userRole}</span>
      </span>
      <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
    </>}
  </>;
  const renderWorkspaceOption = (ws: (typeof workspaces)[number]) => <>
    <span aria-hidden className="mr-2 grid size-6 shrink-0 place-items-center rounded bg-primary/10 text-xs text-primary">
      {ws.logoUrl ? <img src={ws.logoUrl} alt="" className="size-6 rounded object-cover" /> : ws.initials}
    </span>
    <span className="min-w-0 flex-1 truncate">{ws.name}</span>
    {activeWorkspace?.id === ws.id && <Check aria-hidden className="ml-2 size-4 shrink-0 text-primary" />}
  </>;
  const addWorkspaceLabel = <><Plus aria-hidden className="mr-2 size-4" /> Add workspace</>;
  const renderWorkspaceSwitcher = (desktop: boolean, compact = false) => {
    const open = desktop ? desktopWorkspaceSwitcherOpen : mobileWorkspaceSwitcherOpen;
    const setOpen = desktop ? setDesktopWorkspaceSwitcherOpen : setMobileWorkspaceSwitcherOpen;
    const trigger = desktop ? desktopWorkspaceTrigger : mobileWorkspaceTrigger;
    const optionId = desktop ? "desktop-workspace-options" : "mobile-workspace-options";
    return (
      <div className={`relative z-50 shrink-0 border-b border-border ${desktop ? "bg-white dark:bg-background" : ""}`}
        onBlur={(event) => {
          if (desktop && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
        }}
        onKeyDown={(event) => {
          if (!desktop || !open || event.key !== "Escape") return;
          event.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }}
      >
        <div className={`flex items-center ${compact ? "flex-col gap-1 px-1 py-2" : desktop ? "h-12 gap-1 px-2" : "h-16 gap-1 pl-2 pr-12"}`}>
          <Button ref={trigger} type="button" variant="ghost" aria-label={workspaceSwitcherLabel}
            aria-expanded={open} aria-controls={optionId}
            className={`min-w-0 gap-2 ${compact ? "size-10 p-0" : desktop ? "h-8 max-w-[13rem] flex-1 justify-start rounded-lg bg-muted/65 px-2" : "h-11 flex-1 justify-start px-2"}`}
            onClick={() => setOpen(!open)}>
            {renderWorkspaceIdentity(compact, desktop)}
          </Button>
          {desktop && renderPageSidebarToggle("h-8 w-8")}
          {desktop && !compact && <Button type="button" variant="ghost" size="icon"
            aria-label={sectionRailAction} aria-expanded={!desktopWorkspaceRailCollapsed} aria-controls="desktop-section-shortcuts"
            title={sectionRailAction} className="size-8 shrink-0 text-muted-foreground"
            onClick={() => setDesktopWorkspaceRailCollapsed((collapsed) => !collapsed)}
          >{desktopWorkspaceRailCollapsed ? <ChevronsRight aria-hidden className="size-4" /> : <ChevronsLeft aria-hidden className="size-4" />}</Button>}
        </div>
        <div id={optionId} hidden={!open} className={desktop ? "absolute left-1 top-full z-[60] w-56 max-w-[calc(100vw-1rem)] pt-1" : undefined}>
          <div className={`max-h-[min(44vh,20rem)] space-y-0.5 overflow-y-auto p-2 ${desktop ? "rounded-lg border border-border bg-popover shadow-lg" : "border-t border-border bg-muted/30"}`}>
            {workspaces.map((ws) => (
              <Button key={ws.id} type="button" variant="ghost" className="w-full justify-start px-2 text-left"
                aria-current={activeWorkspace?.id === ws.id ? "true" : undefined}
                onClick={() => {
                  if (activeWorkspace?.id !== ws.id) handleWorkspaceSwitch(ws);
                  setOpen(false);
                  trigger.current?.focus();
                }}>{renderWorkspaceOption(ws)}</Button>
            ))}
            <Button type="button" variant="ghost" className="w-full justify-start px-2" onClick={() => {
              setOpen(false);
              if (!desktop) setMobileNavOpen(false);
              workspaceDialogSource.current = desktop ? "desktop" : "mobile";
              setIsCreateWorkspaceOpen(true);
            }}>{addWorkspaceLabel}</Button>
          </div>
        </div>
      </div>
    );
  };

  const renderSectionRail = () => (
    <nav id="desktop-section-shortcuts" aria-label="Workspace areas" hidden={desktopWorkspaceRailCollapsed || desktopNavCollapsed}
      className="shrink-0 p-1.5" style={{ width: SECTION_RAIL_WIDTH }}>
      <div className="flex h-full flex-col items-center gap-1.5 overflow-y-auto rounded-[12px] bg-[#14141b] px-1 py-2 text-zinc-300 dark:bg-[#09090e]">
        {sections.map(({ id, title, href }) => {
          const Icon = sectionIcons[id];
          const selected = id === activeSection.id;
          return (
            <Link key={id} to={href} aria-current={selected ? "location" : undefined}
              className={`group flex min-h-[50px] w-full shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg text-[9px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-300 ${selected ? "text-white" : "hover:bg-white/10 hover:text-white"}`}>
              <span className={`grid size-7 place-items-center rounded-[9px] ${selected ? "bg-gradient-to-br from-indigo-500 to-violet-600 shadow-[0_0_13px_#8b5cf6aa]" : ""}`}>
                <Icon aria-hidden className="size-4" />
              </span>
              <span>{title}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );

  const renderCreateMenu = (section: WorkspaceSection) => userRole !== "Client" && (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" aria-label="Create in workspace"
          className="h-8 gap-0.5 rounded-lg bg-background px-2 shadow-sm">
          <Plus aria-hidden className="size-4" /><ChevronDown aria-hidden className="size-3 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => navigate("/tasks?new=1")}><ListTodo className="mr-2 size-4" />New task</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate("/channels")}><Hash className="mr-2 size-4" />Open channels</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate("/messages")}><MessageSquare className="mr-2 size-4" />Open direct messages</DropdownMenuItem>
        {section.id === "ai" && <DropdownMenuItem onSelect={() => navigate("/ai")}><Sparkles className="mr-2 size-4" />Open AI Assistant</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const renderNavigationSidebar = (compact = false, desktop = false) => {
    const contextual = desktop && !compact && !desktopWorkspaceRailCollapsed;
    const groups = contextual ? activeSection.groups : navGroups;
    return (
    <div id={desktop ? "desktop-page-sidebar" : undefined} className={`sidebar-container flex min-h-0 min-w-0 flex-1 flex-col ${contextual ? "border-l border-border bg-slate-50/80 dark:bg-slate-950/35" : "bg-[var(--sidebar-bg,hsl(var(--sidebar-background)))]"}`}>
      {contextual && <div className="flex min-h-12 shrink-0 items-center justify-between gap-2 px-4">
        <h2 className="truncate text-base font-semibold tracking-tight">{activeSection.title}</h2>
        {renderCreateMenu(activeSection)}
      </div>}
      <ScrollArea className={`min-h-0 flex-1 ${contextual ? "py-1" : "py-3"}`}>
        <nav id={compact ? "workspace-pages-compact" : undefined} aria-label="Workspace pages">
          {groups.filter((group) => group.items.length > 0).map((group) => renderNavGroup(group, compact, desktop, contextual))}
        </nav>
      </ScrollArea>
      <div className={`shrink-0 space-y-0.5 border-t border-border p-2 ${contextual ? "bg-slate-50 dark:bg-slate-950/35" : ""}`}>
        {isPagesDemo && backendMode === "local" && <Button variant="ghost" aria-label={compact ? "Scale demo" : undefined} title={compact ? "Scale demo" : undefined} className={`w-full gap-2 text-muted-foreground ${compact ? "px-0" : "justify-start"}`} onClick={() => { setMobileNavOpen(false); setWorkloadDemoOpen(true); }}>
          <Database aria-hidden className="h-4 w-4" /> {!compact && "Scale demo"}
        </Button>}
        <RoleGuideDialog compact={compact} role={userRole} onStopPreview={isPreviewingRole ? clearRolePreview : undefined} onPreviewRole={isPagesDemo && backendMode === "local" ? (nextRole) => { setUserRole(nextRole); setMobileNavOpen(false); } : undefined} />
      </div>
    </div>);
  };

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
          <Button ref={emptyWorkspaceTrigger} onClick={() => setIsCreateWorkspaceOpen(true)}>Create Workspace</Button>
        </div>
        {renderWorkspaceCreateDialog()}
      </div>
    );
  }

  return (
    <div className="flex h-dvh overflow-hidden w-full bg-background">
      <div className="sr-only" role="status">{workspaceStatus}</div>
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
      <Sheet open={mobileNavOpen} onOpenChange={(open) => {
        if (!open) setMobileWorkspaceSwitcherOpen(false);
        setMobileNavOpen(open);
      }}>
        <SheetTrigger asChild>
          <Button ref={mobileNavTrigger} variant="ghost" size="icon" aria-label="Open workspace navigation" className="lg:hidden absolute top-3 left-3 z-50">
            <Menu className="h-5 w-5" />
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="flex w-[min(320px,100vw)] flex-col gap-0 p-0" onEscapeKeyDown={(event) => {
          if (!mobileWorkspaceSwitcherOpen) return;
          event.preventDefault();
          setMobileWorkspaceSwitcherOpen(false);
          mobileWorkspaceTrigger.current?.focus();
        }}>
          <SheetTitle className="sr-only">Workspace navigation</SheetTitle>
          <SheetDescription className="sr-only">Switch workspaces or open a workspace page.</SheetDescription>
          {renderWorkspaceSwitcher(false)}
          {renderNavigationSidebar()}
        </SheetContent>
      </Sheet>

      {/* Desktop Sidebar */}
      <div
        id="desktop-workspace-sidebar"
        className="sidebar-container hidden h-full shrink-0 flex-col border-r border-border bg-[var(--sidebar-bg,hsl(var(--sidebar-background)))] lg:flex"
        style={{ width: desktopNavigationWidth + (desktopWorkspaceRailCollapsed || desktopNavCollapsed ? 0 : SECTION_RAIL_WIDTH) }}
      >
        {renderWorkspaceSwitcher(true, desktopNavCollapsed)}
        <div className="flex min-h-0 flex-1">
          {renderSectionRail()}
          {renderNavigationSidebar(desktopNavCollapsed, true)}
        </div>
      </div>

      {renderWorkspaceCreateDialog()}

      {/* Main Content */}
      <main className="min-w-0 flex-1 flex flex-col overflow-hidden relative bg-white dark:bg-background">
        <header className="header-container z-40 grid h-16 shrink-0 grid-cols-[minmax(2.5rem,1fr)_auto] items-center gap-1 border-b border-border bg-white pl-14 dark:bg-background pr-3 shadow-sm md:grid-cols-[minmax(0,1fr)_min(26rem,max(2.75rem,calc(100%_-_26rem)))_minmax(max-content,1fr)] md:px-4 lg:h-12 lg:px-6">
          <div className="min-w-0 justify-self-center md:col-start-2 md:row-start-1 md:w-full">
            <WorkspaceQuickFind />
          </div>
          <div className="flex items-center justify-end gap-0.5 justify-self-end sm:gap-2 md:col-start-3 md:row-start-1 lg:gap-0.5 xl:gap-2">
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

          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={themeAction}
            title={themeAction}
            onClick={() => chooseTheme(nextTheme)}
            className="text-muted-foreground hover:text-primary dark:hover:text-accent hover:bg-accent/10"
          >
            {nextTheme === "light" ? <Sun aria-hidden="true" className="w-5 h-5" /> : <Moon aria-hidden="true" className="w-5 h-5" />}
          </Button>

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
              {themePreference !== "workspace" && (
                <DropdownMenuItem onSelect={() => chooseTheme("workspace")}>
                  <Sun aria-hidden="true" className="mr-2 h-4 w-4" />
                  <span>Use workspace theme</span>
                </DropdownMenuItem>
              )}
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
          </div>
        </header>
        {isPagesDemo && <p className="shrink-0 border-b border-border bg-slate-50 px-4 py-2 text-xs dark:bg-background text-muted-foreground">Demo workspace. Changes are saved only in this browser. Use sample data only.</p>}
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

