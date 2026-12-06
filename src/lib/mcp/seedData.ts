/**
 * Pure seed snapshot for Flow-sync (no browser globals required).
 * Used by the Node MCP store on cold start and kept compatible with localData.ts.
 */
export function buildInitialFlowsyncTables(): Record<string, Record<string, any>[]> {
  const now = Date.now();
  const isoOffset = (ms: number) => new Date(now + ms).toISOString();

  const defaultWorkspace = {
    id: "ws_flowsync_main",
    name: "FlowSync Workspace",
    initials: "FS",
    color: "bg-blue-600 text-white",
    brandColor: "#2563eb",
    accentColor: "#3b82f6",
    appearance: {
      themeMode: "dark",
      font: "Inter",
      density: "Comfortable",
      sidebarLayout: "Standard",
    },
  };

  const teamMembers = [
    {
      id: "usr_asad_01",
      name: "Asad Farooq",
      email: "pixel2tech42@gmail.com",
      role: "Super Admin",
      avatarUrl: "https://api.dicebear.com/7.x/avataaars/svg?seed=Asad",
      status: "Online",
    },
    {
      id: "usr_sarah_02",
      name: "Sarah Khan",
      email: "sarah@flowsync.dev",
      role: "Admin",
      avatarUrl: "https://api.dicebear.com/7.x/avataaars/svg?seed=Sarah",
      status: "Online",
    },
    {
      id: "usr_ali_03",
      name: "Ali Raza",
      email: "ali@flowsync.dev",
      role: "Manager",
      avatarUrl: "https://api.dicebear.com/7.x/avataaars/svg?seed=Ali",
      status: "In Meeting",
    },
    {
      id: "usr_zain_04",
      name: "Zain Ahmed",
      email: "zain@flowsync.dev",
      role: "Team Lead",
      avatarUrl: "https://api.dicebear.com/7.x/avataaars/svg?seed=Zain",
      status: "Working",
    },
  ];

  const projects = [
    {
      id: "proj_01",
      workspace_id: "ws_flowsync_main",
      name: "FlowSync Web Platform",
      description: "Enterprise workflow management and collaboration suite with Kanban, Calendar, and Chat.",
      status: "Active",
      progress: 85,
      owner_id: "usr_asad_01",
      created_at: isoOffset(-1000 * 60 * 60 * 24 * 7),
      due_date: isoOffset(1000 * 60 * 60 * 24 * 14),
    },
    {
      id: "proj_02",
      workspace_id: "ws_flowsync_main",
      name: "Mobile App Architecture",
      description: "React Native & Flutter client apps for real-time notifications, messages, and approvals.",
      status: "Active",
      progress: 50,
      owner_id: "usr_sarah_02",
      created_at: isoOffset(-1000 * 60 * 60 * 24 * 12),
      due_date: isoOffset(1000 * 60 * 60 * 24 * 21),
    },
    {
      id: "proj_03",
      workspace_id: "ws_flowsync_main",
      name: "AI Automation & Copilot",
      description: "Meeting transcription, auto-tagging, intelligent reminders, and predictive analytics.",
      status: "Active",
      progress: 65,
      owner_id: "usr_ali_03",
      created_at: isoOffset(-1000 * 60 * 60 * 24 * 5),
      due_date: isoOffset(1000 * 60 * 60 * 24 * 10),
    },
    {
      id: "proj_04",
      workspace_id: "ws_flowsync_main",
      name: "Infrastructure Hardening",
      description: "Database indexing, multi-region CDN, automated backup routines, and latency tuning.",
      status: "Planning",
      progress: 20,
      owner_id: "usr_zain_04",
      created_at: isoOffset(-1000 * 60 * 60 * 24 * 2),
      due_date: isoOffset(1000 * 60 * 60 * 24 * 30),
    },
  ];

  const tasks = [
    {
      id: "task_01",
      project_id: "proj_01",
      workspace_id: "ws_flowsync_main",
      title: "Finalize Kanban board interactive drag and drop",
      description: "Enable drag sorting across To Do, In Progress, In Review, and Done columns.",
      status: "In Progress",
      column: "In Progress",
      priority: "High",
      assignee_id: "usr_asad_01",
      position: 0,
      created_at: isoOffset(-1000 * 60 * 60 * 48),
    },
    {
      id: "task_02",
      project_id: "proj_01",
      workspace_id: "ws_flowsync_main",
      title: "Universal theme engine with CSS tokens",
      description: "Ensure dark mode, high contrast, and dynamic primary brand colors apply system-wide.",
      status: "Done",
      column: "Done",
      priority: "Medium",
      assignee_id: "usr_asad_01",
      position: 1,
      created_at: isoOffset(-1000 * 60 * 60 * 72),
    },
    {
      id: "task_03",
      project_id: "proj_02",
      workspace_id: "ws_flowsync_main",
      title: "Setup push notification listeners",
      description: "Listen to message and reminder events and trigger desktop/mobile notifications.",
      status: "To Do",
      column: "To Do",
      priority: "Urgent",
      assignee_id: "usr_zain_04",
      position: 2,
      created_at: isoOffset(-1000 * 60 * 60 * 24),
    },
    {
      id: "task_04",
      project_id: "proj_03",
      workspace_id: "ws_flowsync_main",
      title: "AI Smart Assistant prompt templates",
      description: "Create pre-built prompts for daily standup recap, code review summaries, and action items.",
      status: "In Review",
      column: "In Review",
      priority: "High",
      assignee_id: "usr_ali_03",
      position: 3,
      created_at: isoOffset(-1000 * 60 * 60 * 12),
    },
    {
      id: "task_05",
      project_id: "proj_01",
      workspace_id: "ws_flowsync_main",
      title: "Calendar timeline and meeting scheduling",
      description: "Support multi-participant meeting invites with automatic reminder triggers.",
      status: "To Do",
      column: "To Do",
      priority: "Medium",
      assignee_id: "usr_sarah_02",
      position: 4,
      created_at: isoOffset(-1000 * 60 * 60 * 8),
    },
  ];

  const channels = [
    {
      id: "chan_01",
      workspace_id: "ws_flowsync_main",
      name: "general",
      description: "Company announcements, milestones, and open chatter",
      is_direct: false,
      created_at: isoOffset(-1000 * 60 * 60 * 24 * 30),
    },
    {
      id: "chan_02",
      workspace_id: "ws_flowsync_main",
      name: "development",
      description: "Frontend, backend, CI/CD, and technical discussions",
      is_direct: false,
      created_at: isoOffset(-1000 * 60 * 60 * 24 * 25),
    },
    {
      id: "chan_03",
      workspace_id: "ws_flowsync_main",
      name: "product-design",
      description: "UI/UX mockups, animations, and design feedback",
      is_direct: false,
      created_at: isoOffset(-1000 * 60 * 60 * 24 * 20),
    },
  ];

  const messages = [
    {
      id: "msg_01",
      channel_id: "chan_01",
      workspace_id: "ws_flowsync_main",
      user_id: "usr_asad_01",
      content: "Welcome everyone to FlowSync! The new platform dashboard is officially live.",
      created_at: isoOffset(-1000 * 60 * 60 * 4),
    },
    {
      id: "msg_02",
      channel_id: "chan_01",
      workspace_id: "ws_flowsync_main",
      user_id: "usr_sarah_02",
      content: "The interface is super fast and clean. Love the responsive layout!",
      created_at: isoOffset(-1000 * 60 * 60 * 3),
    },
    {
      id: "msg_03",
      channel_id: "chan_02",
      workspace_id: "ws_flowsync_main",
      user_id: "usr_zain_04",
      content: "GitHub Actions build & deploy workflows are running smoothly in under 20s.",
      created_at: isoOffset(-1000 * 60 * 60 * 2),
    },
    {
      id: "msg_04",
      channel_id: "chan_01",
      workspace_id: "ws_flowsync_main",
      user_id: "usr_ali_03",
      content: "AI Assistant model integration is ready for testing in the sidebar.",
      created_at: isoOffset(-1000 * 60 * 30),
    },
  ];

  const calendarEvents = [
    {
      id: "cal_01",
      workspace_id: "ws_flowsync_main",
      title: "Daily Team Standup",
      description: "Quick 15-minute sync on today blockers and sprint deliverables.",
      start_time: isoOffset(1000 * 60 * 60 * 2),
      end_time: isoOffset(1000 * 60 * 60 * 2.5),
      status: "Upcoming",
      location: "Main Video Conference Room",
      organizer_id: "usr_asad_01",
    },
    {
      id: "cal_02",
      workspace_id: "ws_flowsync_main",
      title: "Product Design & UX Review",
      description: "Review updated Figma specs for dashboard widgets and mobile views.",
      start_time: isoOffset(1000 * 60 * 60 * 26),
      end_time: isoOffset(1000 * 60 * 60 * 27),
      status: "Upcoming",
      location: "Virtual Huddle",
      organizer_id: "usr_sarah_02",
    },
  ];

  const reminders = [
    {
      id: "rem_01",
      workspace_id: "ws_flowsync_main",
      user_id: "usr_asad_01",
      title: "Review Q3 Milestone Sprint Deliverables",
      due_date: isoOffset(1000 * 60 * 60 * 24),
      status: "Upcoming",
      priority: "High",
    },
    {
      id: "rem_02",
      workspace_id: "ws_flowsync_main",
      user_id: "usr_asad_01",
      title: "Check team weekly hours tracking reports",
      due_date: isoOffset(1000 * 60 * 60 * 48),
      status: "Upcoming",
      priority: "Medium",
    },
  ];

  const files = [
    {
      id: "file_01",
      workspace_id: "ws_flowsync_main",
      name: "FlowSync_Roadmap_2026.pdf",
      file_url: null,
      storage_path: null,
      size_bytes: 2450000,
      file_type: "pdf",
      folder_id: null,
      uploaded_by: "usr_asad_01",
      created_at: isoOffset(-1000 * 60 * 60 * 72),
    },
    {
      id: "file_02",
      workspace_id: "ws_flowsync_main",
      name: "Platform_Architecture_Diagram.png",
      file_url: null,
      storage_path: null,
      size_bytes: 1120000,
      file_type: "png",
      folder_id: null,
      uploaded_by: "usr_asad_01",
      created_at: isoOffset(-1000 * 60 * 60 * 48),
    },
  ];

  const emptyTables = [
    "organizations",
    "organization_members",
    "project_members",
    "kanban_columns",
    "subtasks",
    "task_comments",
    "task_attachments",
    "channel_members",
    "message_reactions",
    "calendar_event_participants",
    "reminder_schedules",
    "screen_recordings",
    "sop_documents",
    "integrations",
    "workspace_invites",
    "notifications",
    "ai_conversations",
    "ai_messages",
    "time_entries",
    "leave_types",
    "leave_balances",
    "clients",
    "leave_requests",
    "pay_profiles",
    "salary_components",
    "payroll_runs",
    "payroll_items",
    "payslips",
    "advances",
  ];

  const tables: Record<string, Record<string, any>[]> = {};
  for (const t of emptyTables) tables[t] = [];

  tables.workspaces = [defaultWorkspace];
  tables.workspace_settings = [
    { workspace_id: defaultWorkspace.id, settings: defaultWorkspace.appearance },
  ];
  tables.profiles = teamMembers;
  tables.workspace_members = teamMembers.map((m) => ({
    id: `wm_${m.id}`,
    workspace_id: defaultWorkspace.id,
    user_id: m.id,
    role: m.role,
    status: m.status,
    profiles: m,
  }));
  tables.projects = projects;
  tables.tasks = tasks;
  tables.channels = channels;
  tables.messages = messages;
  tables.calendar_events = calendarEvents;
  tables.reminders = reminders;
  tables.files = files;
  tables.folders = [];
  tables.activity_logs = [
    {
      id: "act_1",
      workspace_id: defaultWorkspace.id,
      action: "Deployed FlowSync v2 to Production",
      user_id: "usr_asad_01",
      created_at: isoOffset(-1000 * 60 * 30),
    },
    {
      id: "act_2",
      workspace_id: defaultWorkspace.id,
      action: 'Updated task "Interactive Kanban drag & drop"',
      user_id: "usr_asad_01",
      created_at: isoOffset(-1000 * 60 * 60 * 2),
    },
  ];

  return tables;
}
