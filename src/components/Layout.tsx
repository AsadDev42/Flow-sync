import { getActiveWorkspaceSection, getWorkspaceSections } from "./workspaceNavigation";
import { WorkspaceQuickFind } from "@/components/search/WorkspaceQuickFind";
import { FlowSyncMark } from "@/components/brand/FlowSyncMark";
import RouteBoundary from "./RouteBoundary";
import { notificationDestination } from "@/components/notifications/notificationRouting";
import RoleGuideDialog from "@/components/RoleGuideDialog";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { isPagesDemo } from "@/lib/appRouting";
import { lazy, Suspense, useState, useEffect, useRef, type FormEvent } from "react";
import { Outlet, Link, useLocation, useNavigate } from "react-router-dom";
import { CircleHelp, Database, Settings, FileText, CreditCard, Menu, Sun, Moon, Bell, LogOut, User, Plus, ChevronDown, Check, CalendarDays, House, ListTodo, MessageSquare, Timer, Wallet, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tooltip, TooltipContent, TooltipPortal, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import "./workspaceShell.css";
import GlobalReminders from "./GlobalReminders";
import GlobalAIAssistant from "./GlobalAIAssistant";

const THEME_PREFERENCE = "flowsync.theme.preference";
const WORKSPACE_PANEL_PREFERENCE = "flowsync.workspace-panel.collapsed";

function readWorkspacePanelPreference() {
  try {
    return localStorage.getItem(WORKSPACE_PANEL_PREFERENCE) === "true";
  } catch {
    return false;
  }
}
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
  const [desktopPanelCollapsed, setDesktopPanelCollapsed] = useState(readWorkspacePanelPreference);
  const panelCollapseButton = useRef<HTMLButtonElement>(null);
  const panelExpandButton = useRef<HTMLButtonElement>(null);
  const restorePanelToggleFocus = useRef(false);

  useEffect(() => {
    if (!restorePanelToggleFocus.current) return;
    restorePanelToggleFocus.current = false;
    (desktopPanelCollapsed ? panelExpandButton : panelCollapseButton).current?.focus();
  }, [desktopPanelCollapsed]);

  const updatePanelPreference = (collapsed: boolean) => {
    setDesktopPanelCollapsed(collapsed);
    try {
      localStorage.setItem(WORKSPACE_PANEL_PREFERENCE, String(collapsed));
    } catch {
      // The current tab can still toggle the panel without local storage.
    }
  };

  const toggleDesktopPanel = () => {
    restorePanelToggleFocus.current = true;
    updatePanelPreference(!desktopPanelCollapsed);
  };
  const [mobileWorkspaceSwitcherOpen, setMobileWorkspaceSwitcherOpen] = useState(false);
  const [desktopWorkspaceSwitcherOpen, setDesktopWorkspaceSwitcherOpen] = useState(false);
  const mobileWorkspaceTrigger = useRef<HTMLButtonElement>(null);
  const mobileNavTrigger = useRef<HTMLButtonElement>(null);
  const desktopWorkspaceTrigger = useRef<HTMLButtonElement>(null);
  const workspaceDialogSource = useRef<"mobile" | "desktop" | null>(null);
  useEffect(() => {
    if (!mobileNavOpen) setMobileWorkspaceSwitcherOpen(false);
  }, [mobileNavOpen]);
  const [workloadDemoOpen, setWorkloadDemoOpen] = useState(false);
  const [roleGuideOpen, setRoleGuideOpen] = useState(false);
  const accountMenuTrigger = useRef<HTMLButtonElement>(null);
  const accountDialogRequested = useRef<"guide" | "scale" | null>(null);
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

  const sections = getWorkspaceSections(userRole, backendMode === "local", location.pathname === "/settings");
  const activeSection = getActiveWorkspaceSection(sections, location.pathname);
  const isChatArea = activeSection.id === "chat";
  const sectionIcons = { home: House, organize: CalendarDays, time: Timer, finance: Wallet, chat: MessageSquare, settings: Settings };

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

  const workspaceSwitcherLabel = `Switch workspace: ${activeWorkspace?.name || "FlowSync"}`;
  const renderWorkspaceIdentity = (desktop: boolean) => <>
    {activeWorkspace?.logoUrl && (
      <img src={activeWorkspace.logoUrl} alt="" className="size-6 shrink-0 rounded-md bg-white object-cover" />
    )}
    <span className="min-w-0 flex-1 text-left">
      <span className="block truncate text-sm font-semibold">{activeWorkspace?.name || "FlowSync"}</span>
      <span className={desktop && !isPreviewingRole ? "sr-only" : "block truncate text-xs text-muted-foreground"}>{isPagesDemo ? `Sample role: ${userRole}` : userRole}</span>
    </span>
    <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
  </>;
  const renderWorkspaceOption = (ws: (typeof workspaces)[number]) => <>
    <span aria-hidden className="mr-2 grid size-6 shrink-0 place-items-center rounded bg-primary/10 text-xs text-primary">
      {ws.logoUrl ? <img src={ws.logoUrl} alt="" className="size-6 rounded object-cover" /> : ws.initials}
    </span>
    <span className="min-w-0 flex-1 truncate">{ws.name}</span>
    {activeWorkspace?.id === ws.id && <Check aria-hidden className="ml-2 size-4 shrink-0 text-primary" />}
  </>;
  const addWorkspaceLabel = <><Plus aria-hidden className="mr-2 size-4" /> Add workspace</>;
  const renderWorkspaceSwitcher = (desktop: boolean) => {
    const open = desktop ? desktopWorkspaceSwitcherOpen : mobileWorkspaceSwitcherOpen;
    const setOpen = desktop ? setDesktopWorkspaceSwitcherOpen : setMobileWorkspaceSwitcherOpen;
    const trigger = desktop ? desktopWorkspaceTrigger : mobileWorkspaceTrigger;
    const optionId = desktop ? "desktop-workspace-options" : "mobile-workspace-options";
    const compact = desktop && (desktopPanelCollapsed || isChatArea);
    return (
      <div className={`relative z-50 shrink-0 border-b border-border bg-card ${desktop ? "workspace-shell-toolbar" : ""}`}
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
        <div className={`workspace-shell-switcher-row ${desktop ? "" : "workspace-shell-switcher-mobile"}`}>
          <Button ref={trigger} type="button" variant="ghost" aria-label={workspaceSwitcherLabel}
            aria-expanded={open} aria-controls={optionId}
            title={compact ? workspaceSwitcherLabel : undefined}
            className={`h-[30px] min-w-0 max-w-[15rem] gap-2 rounded-lg bg-secondary text-secondary-foreground workspace-shell-switcher-button ${compact ? "w-full justify-center px-1" : "justify-start px-2"}`}
            onClick={() => setOpen(!open)}>
            {compact ? (
              <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded text-xs font-semibold">
                {activeWorkspace?.logoUrl ? <img alt="" src={activeWorkspace.logoUrl} className="size-6 rounded object-cover" /> : activeWorkspace?.initials?.slice(0, 2) || "FS"}
              </span>
            ) : renderWorkspaceIdentity(desktop)}
          </Button>
        </div>
        <div id={optionId} hidden={!open} className={`fs-motion-reveal ${desktop ? "absolute left-1 top-full z-[60] w-56 max-w-[calc(100vw-1rem)] pt-1" : ""}`}>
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

  const renderRailShortcut = ({ id, title, href }: (typeof sections)[number], desktop: boolean) => {
    const Icon = sectionIcons[id];
    const link = (
      <Link key={id} to={href} aria-label={title}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          if (!desktop && id === "chat") {
            setMobileWorkspaceSwitcherOpen(false);
            setMobileNavOpen(false);
          }
          if (desktop && (id === "finance" || id === "settings") && desktopPanelCollapsed) {
            updatePanelPreference(false);
          }
        }}
        aria-current={id === activeSection.id ? "location" : undefined}
        className="workspace-shell-shortcut">
        <span className="workspace-shell-icon"><Icon aria-hidden /></span>
        <span className="workspace-shell-shortcut-label" aria-hidden="true">{title}</span>
      </Link>
    );
    if (!desktop) return link;
    return (
      <Tooltip key={id} delayDuration={200} disableHoverableContent>
        <TooltipTrigger asChild>{link}</TooltipTrigger>
        <TooltipPortal>
          <TooltipContent side="right" align="center" sideOffset={12}
            className="z-[65] border-neutral-700 bg-neutral-900 px-2.5 py-1 text-xs text-white">
            {title}
          </TooltipContent>
        </TooltipPortal>
      </Tooltip>
    );
  };

  const renderPanelToggle = (expanded: boolean) => {
    const label = expanded ? "Collapse workspace menu" : "Expand workspace menu";
    const Icon = expanded ? PanelLeftClose : PanelLeftOpen;
    return (
      <Button type="button" size="icon" variant="ghost"
        ref={expanded ? panelCollapseButton : panelExpandButton}
        aria-label={label} title={label} aria-expanded={expanded} aria-controls="desktop-workspace-panel"
        className={`workspace-panel-toggle h-8 w-8 shrink-0 rounded-lg ${expanded ? "workspace-panel-toggle-inline" : "workspace-panel-toggle-rail"}`}
        onClick={toggleDesktopPanel}>
        <Icon aria-hidden className="size-4" />
      </Button>
    );
  };

  const renderSectionRail = (desktop: boolean) => {
    const settings = sections.find(({ id }) => id === "settings");
    return (
      <nav id={desktop ? "desktop-section-shortcuts" : undefined} aria-label="Workspace areas" className="workspace-shell-rail">
        <div className="workspace-shell-rail-brand" aria-hidden="true"><FlowSyncMark className="size-7" /></div>
        <div className="workspace-shell-rail-main">
          {sections.filter(({ id }) => id !== "settings").map((section) => renderRailShortcut(section, desktop))}
        </div>
        {desktop && desktopPanelCollapsed && !isChatArea && renderPanelToggle(false)}
        {settings && renderRailShortcut(settings, desktop)}
      </nav>
    );
  };

  const renderCreateMenu = () => userRole !== "Client" && (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" aria-label="Create in workspace"
          className="workspace-shell-create h-8 shrink-0 gap-0.5 rounded-lg px-2 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0">
          <Plus aria-hidden className="size-4" /><ChevronDown aria-hidden className="size-3 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => {
          setMobileNavOpen(false);
          navigate("/tasks?new=1");
        }}><ListTodo className="mr-2 size-4" />New task</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const renderNavigationRow = (item: (typeof activeSection.items)[number]) => {
    const [path, search] = item.href.split("?");
    const params = new URLSearchParams(location.search);
    const queryMatches = search
      ? [...new URLSearchParams(search)].every(([key, value]) => params.get(key) === value)
      : !(path === "/tasks" && params.get("scope") === "mine")
        && !(path === "/settings" && params.has("tab") && params.get("tab") !== "general");
    const exactPath = location.pathname === path;
    const isActive = queryMatches && (exactPath || item.activeOn?.some(route => location.pathname === route || location.pathname.startsWith(route + "/")) || (path === "/projects" && location.pathname.startsWith("/projects/")));
    return (
      <Link key={item.href} to={item.href} aria-current={isActive ? (exactPath ? "page" : "location") : undefined}
        onClick={() => {
          setMobileNavOpen(false);
          if (path === "/projects") setSelectedProjectId(null);
        }}
        className="workspace-shell-row">
        <item.icon aria-hidden className="size-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate">{item.title}</span>
        {path === "/reminders" && remindersCount > 0 && (
          <Badge variant="secondary" className="workspace-shell-badge min-w-5 px-1.5 py-0 text-xs">{remindersCount}</Badge>
        )}
      </Link>
    );
  };

  const renderNavigationSidebar = (desktop = false) => {
    const assistant = activeSection.items.find((item) => item.href === "/ai");
    return (
      <div id={desktop ? "desktop-workspace-panel" : undefined} className="workspace-shell-panel">
        <div className="workspace-shell-panel-heading">
          <h2 className="min-w-0 truncate text-lg font-semibold tracking-tight">{activeSection.title}</h2>
          {activeSection.id !== "finance" && renderCreateMenu()}
        </div>
        <nav aria-label="Workspace pages" className="flex min-h-0 flex-1 flex-col">
          <ScrollArea className="min-h-0 flex-1">
            <div className="workspace-shell-panel-rows">
              {activeSection.items.filter((item) => item !== assistant).map(renderNavigationRow)}
            </div>
          </ScrollArea>
          {desktop && (
            <div className="workspace-shell-panel-controls">
              {renderPanelToggle(true)}
            </div>
          )}
          {assistant && (
            <div className="workspace-shell-panel-bottom shrink-0 border-t">
              {renderNavigationRow(assistant)}
            </div>
          )}
        </nav>
      </div>
    );
  };

  if (isLoadingWorkspaces) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="text-center space-y-4">
          <FlowSyncMark className="mx-auto size-8" />
          <p role="status" className="text-muted-foreground">Loading workspaces…</p>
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
    <div className="workspace-shell-root flex h-dvh w-full overflow-hidden bg-background">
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
          <Button ref={mobileNavTrigger} variant="ghost" size="icon" aria-label="Open workspace navigation" className="workspace-mobile-trigger absolute z-50 lg:hidden">
            <Menu className="h-5 w-5" />
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="workspace-shell-mobile flex w-[min(320px,100vw)] flex-col gap-0 p-0" onEscapeKeyDown={(event) => {
          if (!mobileWorkspaceSwitcherOpen) return;
          event.preventDefault();
          setMobileWorkspaceSwitcherOpen(false);
          mobileWorkspaceTrigger.current?.focus();
        }}>
          <SheetTitle className="sr-only">Workspace navigation</SheetTitle>
          <SheetDescription className="sr-only">Switch workspaces or open a workspace page.</SheetDescription>
          {renderWorkspaceSwitcher(false)}
          <div className="workspace-shell-body">
            {renderSectionRail(false)}
            {renderNavigationSidebar()}
          </div>
        </SheetContent>
      </Sheet>

      {/* Desktop Sidebar */}
      <div
        id="desktop-workspace-sidebar"
        className="workspace-shell-desktop hidden h-full shrink-0 flex-col lg:flex"
        data-layout={(activeWorkspace.appearance?.sidebarLayout || "default").toLowerCase()}
        data-panel-collapsed={desktopPanelCollapsed || isChatArea ? "true" : undefined}
      >
        {renderWorkspaceSwitcher(true)}
        <div className="workspace-shell-body">
          {renderSectionRail(true)}
          {!isChatArea && renderNavigationSidebar(true)}
        </div>
      </div>

      {renderWorkspaceCreateDialog()}

      {/* Main Content */}
      <main data-density={activeWorkspace.appearance?.density ?? "Default"} className="workspace-main-pane min-w-0 flex-1 flex flex-col overflow-hidden relative bg-background">
        <header className="header-container workspace-content-toolbar z-40 grid h-16 shrink-0 grid-cols-[minmax(2.5rem,1fr)_auto] items-center gap-1 border-b border-border bg-card shadow-sm md:grid-cols-[minmax(0,1fr)_min(26rem,max(2.75rem,calc(100%_-_26rem)))_minmax(max-content,1fr)]">
          <div className="min-w-0 justify-self-center md:col-start-2 md:row-start-1 md:w-full">
            <WorkspaceQuickFind />
          </div>
          <div className="flex items-center justify-end gap-0.5 justify-self-end sm:gap-2 md:col-start-3 md:row-start-1 lg:gap-0.5 xl:gap-2">
          <GlobalReminders />
          <GlobalAIAssistant />
          
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={themeAction}
            title={themeAction}
            onClick={() => chooseTheme(nextTheme)}
            className="text-muted-foreground hover:text-primary hover:bg-accent/10"
          >
            {nextTheme === "light" ? <Sun aria-hidden="true" className="w-5 h-5" /> : <Moon aria-hidden="true" className="w-5 h-5" />}
          </Button>

          <Popover open={notificationMenuOpen} onOpenChange={setNotificationMenuOpen}>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Notifications" className="relative hover:text-primary hover:bg-accent/10">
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
                  <Badge variant="secondary" className="bg-primary/10 text-primary">{notifications.length === 30 ? "30+" : notifications.length} New</Badge>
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
                      <div className={`mt-0.5 text-primary`}>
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
                <Button variant="ghost" className="w-full text-sm text-primary" onClick={() => { setNotificationMenuOpen(false); navigate("/notifications"); }}>
                  View All Notifications
                </Button>
              </div>
            </PopoverContent>
          </Popover>
          
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <button ref={accountMenuTrigger} type="button" aria-label="Account menu" className="relative ml-1 shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <Avatar className="h-8 w-8 border border-primary/20">
                  <AvatarImage src={userProfile?.avatarUrl || undefined} alt="" />
                  <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">
                    {userProfile?.name?.substring(0, 2).toUpperCase() || "ME"}
                  </AvatarFallback>
                </Avatar>
                <span className={`absolute bottom-0 right-0 w-2.5 h-2.5 border-2 border-background rounded-full ${SHIFT_STATUSES.find(s => s.label === shiftStatus)?.dotClass || "bg-green-500"}`}></span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64" onCloseAutoFocus={(event) => {
              const tool = accountDialogRequested.current;
              accountDialogRequested.current = null;
              if (!tool) return;
              event.preventDefault();
              if (tool === "guide") setRoleGuideOpen(true);
              else setWorkloadDemoOpen(true);
            }}>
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
              <DropdownMenuItem onSelect={() => {
                accountDialogRequested.current = "guide";
              }}>
                <CircleHelp aria-hidden className="mr-2 size-4" /> Workspace guide
              </DropdownMenuItem>
              {isPagesDemo && backendMode === "local" && (
                <DropdownMenuItem onSelect={() => {
                  accountDialogRequested.current = "scale";
                }}>
                  <Database aria-hidden className="mr-2 size-4" /> Scale demo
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
        {isPagesDemo && <p className="workspace-demo-notice shrink-0 border-b border-border bg-muted py-2 text-xs text-muted-foreground">Demo workspace. Changes are saved only in this browser. Use sample data only.</p>}
        <div id="workspace-main-content" ref={mainContentRef} tabIndex={-1} className="workspace-main-scroll min-h-0 flex-1 overflow-y-auto focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
          <Suspense fallback={<p className="py-4 text-sm text-muted-foreground" role="status">Loading workspace page…</p>}>
            <RouteBoundary><Outlet /></RouteBoundary>
          </Suspense>
        </div>
      </main>
      <RoleGuideDialog
        role={userRole}
        open={roleGuideOpen}
        onOpenChange={setRoleGuideOpen}
        returnFocus={() => accountMenuTrigger.current?.focus()}
        onStopPreview={isPreviewingRole ? clearRolePreview : undefined}
        onPreviewRole={isPagesDemo && backendMode === "local" ? (nextRole) => {
          setUserRole(nextRole);
          if (window.matchMedia("(max-width: 1023px)").matches) setRoleGuideOpen(false);
        } : undefined}
      />
      {workloadDemoOpen && (
        <Suspense fallback={null}>
          <WorkloadDemoDialog open onOpenChange={setWorkloadDemoOpen} returnFocus={() => accountMenuTrigger.current?.focus()} />
        </Suspense>
      )}
    </div>
  );
}

