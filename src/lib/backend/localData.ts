/**
 * Local demo data layer — seed data + browser-local persistence.
 *
 * This module used to be `src/lib/mockBackend.ts`. It now lives behind the
 * backend interface (src/lib/backend) as the LOCAL FALLBACK data source:
 * it is used only while no Firebase project is configured, it is clearly
 * flagged in the console, and it must never be mistaken for the real
 * Google Cloud backend. Demo identity (DEMO_USER) also lives here because
 * the user has explicitly kept the demo user for this phase; real Firebase
 * Auth replaces it in a later phase.
 */
// Local Mock Backend for FlowSync / OneHive
// Provides complete offline data persistence and backend functionality via localStorage

export const DEMO_USER = {
  id: 'usr_asad_01',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'pixel2tech42@gmail.com',
  phone: '+92 300 1234567',
  confirmed_at: '2026-01-01T00:00:00Z',
  app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: { full_name: 'Asad Farooq', name: 'Asad Farooq' },
  identities: [],
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z'
};

export const DEMO_SESSION = {
  access_token: 'demo_token_flowsync_2026',
  token_type: 'bearer',
  expires_in: 86400 * 365,
  expires_at: Math.floor(Date.now() / 1000) + 86400 * 365,
  refresh_token: 'demo_refresh_flowsync_2026',
  user: DEMO_USER
};

export const DEFAULT_USER_PROFILE = {
  id: 'usr_asad_01',
  name: 'Asad Farooq',
  email: 'pixel2tech42@gmail.com',
  phone: '+92 300 1234567',
  jobTitle: 'Founder & CEO',
  bio: 'Product owner and full-stack developer leading FlowSync.',
  avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
  notifications: {
    email: true, push: true, inApp: true, tasks: true,
    projects: true, meetings: true, messages: true, mentions: true,
    fileActivity: true, workspaceUpdates: true
  }
};

export const DEFAULT_WORKSPACE = {
  id: 'ws_flowsync_main',
  name: 'FlowSync Workspace',
  initials: 'FS',
  color: 'bg-blue-600 text-white',
  brandColor: '#2563eb',
  accentColor: '#3b82f6',
  appearance: {
    themeMode: 'dark' as 'light' | 'dark' | 'system',
    font: 'Inter',
    density: 'Comfortable',
    sidebarLayout: 'Standard',
  }
};

export const DEFAULT_TEAM_MEMBERS = [
  {
    id: 'usr_asad_01',
    name: 'Asad Farooq',
    email: 'pixel2tech42@gmail.com',
    role: 'Super Admin',
    avatarUrl: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Asad',
    status: 'Online'
  },
  {
    id: 'usr_sarah_02',
    name: 'Sarah Khan',
    email: 'sarah@flowsync.dev',
    role: 'Admin',
    avatarUrl: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Sarah',
    status: 'Online'
  },
  {
    id: 'usr_ali_03',
    name: 'Ali Raza',
    email: 'ali@flowsync.dev',
    role: 'Manager',
    avatarUrl: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Ali',
    status: 'In Meeting'
  },
  {
    id: 'usr_zain_04',
    name: 'Zain Ahmed',
    email: 'zain@flowsync.dev',
    role: 'Team Lead',
    avatarUrl: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Zain',
    status: 'Working'
  }
];

const INITIAL_PROJECTS = [
  {
    id: 'proj_01',
    workspace_id: 'ws_flowsync_main',
    name: 'FlowSync Web Platform',
    description: 'Enterprise workflow management and collaboration suite with Kanban, Calendar, and Chat.',
    status: 'Active',
    progress: 85,
    owner_id: 'usr_asad_01',
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 7).toISOString(),
    due_date: new Date(Date.now() + 1000 * 60 * 60 * 24 * 14).toISOString()
  },
  {
    id: 'proj_02',
    workspace_id: 'ws_flowsync_main',
    name: 'Mobile App Architecture',
    description: 'React Native & Flutter client apps for real-time notifications, messages, and approvals.',
    status: 'Active',
    progress: 50,
    owner_id: 'usr_sarah_02',
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 12).toISOString(),
    due_date: new Date(Date.now() + 1000 * 60 * 60 * 24 * 21).toISOString()
  },
  {
    id: 'proj_03',
    workspace_id: 'ws_flowsync_main',
    name: 'AI Automation & Copilot',
    description: 'Meeting transcription, auto-tagging, intelligent reminders, and predictive analytics.',
    status: 'Active',
    progress: 65,
    owner_id: 'usr_ali_03',
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 5).toISOString(),
    due_date: new Date(Date.now() + 1000 * 60 * 60 * 24 * 10).toISOString()
  },
  {
    id: 'proj_04',
    workspace_id: 'ws_flowsync_main',
    name: 'Infrastructure Hardening',
    description: 'Database indexing, multi-region CDN, automated backup routines, and latency tuning.',
    status: 'Planning',
    progress: 20,
    owner_id: 'usr_zain_04',
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 2).toISOString(),
    due_date: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30).toISOString()
  }
];

const INITIAL_TASKS = [
  {
    id: 'task_01',
    project_id: 'proj_01',
    title: 'Finalize Kanban board interactive drag and drop',
    description: 'Enable drag sorting across To Do, In Progress, In Review, and Done columns.',
    status: 'In Progress',
    column: 'In Progress',
    priority: 'High',
    assignee_id: 'usr_asad_01',
    position: 0,
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 48).toISOString()
  },
  {
    id: 'task_02',
    project_id: 'proj_01',
    title: 'Universal theme engine with CSS tokens',
    description: 'Ensure dark mode, high contrast, and dynamic primary brand colors apply system-wide.',
    status: 'Done',
    column: 'Done',
    priority: 'Medium',
    assignee_id: 'usr_asad_01',
    position: 1,
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 72).toISOString()
  },
  {
    id: 'task_03',
    project_id: 'proj_02',
    title: 'Setup push notification listeners',
    description: 'Listen to message and reminder events and trigger desktop/mobile notifications.',
    status: 'To Do',
    column: 'To Do',
    priority: 'Urgent',
    assignee_id: 'usr_zain_04',
    position: 2,
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString()
  },
  {
    id: 'task_04',
    project_id: 'proj_03',
    title: 'AI Smart Assistant prompt templates',
    description: 'Create pre-built prompts for daily standup recap, code review summaries, and action items.',
    status: 'In Review',
    column: 'In Review',
    priority: 'High',
    assignee_id: 'usr_ali_03',
    position: 3,
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 12).toISOString()
  },
  {
    id: 'task_05',
    project_id: 'proj_01',
    title: 'Calendar timeline and meeting scheduling',
    description: 'Support multi-participant meeting invites with automatic reminder triggers.',
    status: 'To Do',
    column: 'To Do',
    priority: 'Medium',
    assignee_id: 'usr_sarah_02',
    position: 4,
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 8).toISOString()
  }
];

const INITIAL_CHANNELS = [
  {
    id: 'chan_01',
    workspace_id: 'ws_flowsync_main',
    name: 'general',
    description: 'Company announcements, milestones, and open chatter',
    is_direct: false,
    is_private: false,
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 30).toISOString()
  },
  {
    id: 'chan_02',
    workspace_id: 'ws_flowsync_main',
    name: 'development',
    description: 'Frontend, backend, CI/CD, and technical discussions',
    is_direct: false,
    is_private: false,
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 25).toISOString()
  },
  {
    id: 'chan_03',
    workspace_id: 'ws_flowsync_main',
    name: 'product-design',
    description: 'UI/UX mockups, animations, and design feedback',
    is_direct: false,
    is_private: false,
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 20).toISOString()
  }
];

const INITIAL_MESSAGES = [
  {
    id: 'msg_01',
    channel_id: 'chan_01',
    workspace_id: 'ws_flowsync_main',
    user_id: 'usr_asad_01',
    content: 'Welcome everyone to FlowSync! The new platform dashboard is officially live.',
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 4).toISOString()
  },
  {
    id: 'msg_02',
    channel_id: 'chan_01',
    workspace_id: 'ws_flowsync_main',
    user_id: 'usr_sarah_02',
    content: 'The interface is super fast and clean. Love the responsive layout!',
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 3).toISOString()
  },
  {
    id: 'msg_03',
    channel_id: 'chan_02',
    workspace_id: 'ws_flowsync_main',
    user_id: 'usr_zain_04',
    content: 'GitHub Actions build & deploy workflows are running smoothly in under 20s.',
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString()
  },
  {
    id: 'msg_04',
    channel_id: 'chan_01',
    workspace_id: 'ws_flowsync_main',
    user_id: 'usr_ali_03',
    content: 'AI Assistant model integration is ready for testing in the sidebar.',
    created_at: new Date(Date.now() - 1000 * 60 * 30).toISOString()
  }
];

const INITIAL_CALENDAR = [
  {
    id: 'cal_01',
    workspace_id: 'ws_flowsync_main',
    title: 'Daily Team Standup',
    description: 'Quick 15-minute sync on today blockers and sprint deliverables.',
    start_time: new Date(Date.now() + 1000 * 60 * 60 * 2).toISOString(),
    end_time: new Date(Date.now() + 1000 * 60 * 60 * 2.5).toISOString(),
    status: 'Upcoming',
    location: 'Main Video Conference Room',
    organizer_id: 'usr_asad_01'
  },
  {
    id: 'cal_02',
    workspace_id: 'ws_flowsync_main',
    title: 'Product Design & UX Review',
    description: 'Review updated Figma specs for dashboard widgets and mobile views.',
    start_time: new Date(Date.now() + 1000 * 60 * 60 * 26).toISOString(),
    end_time: new Date(Date.now() + 1000 * 60 * 60 * 27).toISOString(),
    status: 'Upcoming',
    location: 'Virtual Huddle',
    organizer_id: 'usr_sarah_02'
  }
];

const INITIAL_REMINDERS = [
  {
    id: 'rem_01',
    workspace_id: 'ws_flowsync_main',
    user_id: 'usr_asad_01',
    title: 'Review Q3 Milestone Sprint Deliverables',
    due_date: new Date(Date.now() + 1000 * 60 * 60 * 24).toISOString(),
    status: 'Upcoming',
    priority: 'High'
  },
  {
    id: 'rem_02',
    workspace_id: 'ws_flowsync_main',
    user_id: 'usr_asad_01',
    title: 'Check team weekly hours tracking reports',
    due_date: new Date(Date.now() + 1000 * 60 * 60 * 48).toISOString(),
    status: 'Upcoming',
    priority: 'Medium'
  }
];

const INITIAL_FILES = [
  {
    id: 'file_01',
    workspace_id: 'ws_flowsync_main',
    name: 'FlowSync_Roadmap_2026.pdf',
    file_url: null,
    storage_path: null,
    size_bytes: 2450000,
    file_type: 'pdf',
    folder_id: null,
    uploaded_by: 'usr_asad_01',
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 72).toISOString()
  },
  {
    id: 'file_02',
    workspace_id: 'ws_flowsync_main',
    name: 'Platform_Architecture_Diagram.png',
    file_url: null,
    storage_path: null,
    size_bytes: 1120000,
    file_type: 'png',
    folder_id: null,
    uploaded_by: 'usr_asad_01',
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 48).toISOString()
  }
];

function getStored<T>(key: string, initial: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) {
      localStorage.setItem(key, JSON.stringify(initial));
      return initial;
    }
    return JSON.parse(raw);
  } catch {
    return initial;
  }
}

function setStored<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn(`Failed saving ${key} to localStorage:`, err);
  }
}

export const localStore = {
  getProjects(workspaceId?: string) {
    const list = getStored('flowsync_mock_projects', INITIAL_PROJECTS);
    return workspaceId ? list.filter(p => !p.workspace_id || p.workspace_id === workspaceId) : list;
  },
  saveProjects(projects: any[]) {
    setStored('flowsync_mock_projects', projects);
  },
  addProject(project: any) {
    const projects = this.getProjects();
    const newProj = {
      id: `proj_${Date.now()}`,
      created_at: new Date().toISOString(),
      progress: 0,
      status: 'Active',
      ...project
    };
    this.saveProjects([newProj, ...projects]);
    return newProj;
  },
  updateProject(id: string, updates: any) {
    const projects = this.getProjects();
    const idx = projects.findIndex(p => p.id === id);
    if (idx !== -1) {
      projects[idx] = { ...projects[idx], ...updates };
      this.saveProjects(projects);
      return projects[idx];
    }
    return null;
  },
  deleteProject(id: string) {
    const projects = this.getProjects().filter(p => p.id !== id);
    this.saveProjects(projects);
  },

  getTasks(projectId?: string) {
    const list = getStored('flowsync_mock_tasks', INITIAL_TASKS);
    return projectId ? list.filter(t => !t.project_id || t.project_id === projectId) : list;
  },
  saveTasks(tasks: any[]) {
    setStored('flowsync_mock_tasks', tasks);
  },
  addTask(task: any) {
    const tasks = this.getTasks();
    const newTask = {
      id: `task_${Date.now()}`,
      created_at: new Date().toISOString(),
      status: 'To Do',
      column: 'To Do',
      priority: 'Medium',
      ...task
    };
    this.saveTasks([newTask, ...tasks]);
    return newTask;
  },
  updateTask(id: string, updates: any) {
    const tasks = this.getTasks();
    const idx = tasks.findIndex(t => t.id === id);
    if (idx !== -1) {
      tasks[idx] = { ...tasks[idx], ...updates };
      this.saveTasks(tasks);
      return tasks[idx];
    }
    return null;
  },
  deleteTask(id: string) {
    const tasks = this.getTasks().filter(t => t.id !== id);
    this.saveTasks(tasks);
  },

  getChannels(workspaceId?: string) {
    const list = getStored('flowsync_mock_channels', INITIAL_CHANNELS);
    return workspaceId ? list.filter(c => !c.workspace_id || c.workspace_id === workspaceId) : list;
  },
  addChannel(channel: any) {
    const channels = this.getChannels();
    const newChan = {
      id: `chan_${Date.now()}`,
      created_at: new Date().toISOString(),
      is_direct: false,
      ...channel
    };
    setStored('flowsync_mock_channels', [...channels, newChan]);
    return newChan;
  },

  getMessages(channelId?: string) {
    const list = getStored('flowsync_mock_messages', INITIAL_MESSAGES);
    const withProfiles = list.map(m => {
      const author = DEFAULT_TEAM_MEMBERS.find(tm => tm.id === m.user_id) || DEFAULT_TEAM_MEMBERS[0];
      return {
        ...m,
        profiles: {
          name: author.name,
          avatar_url: author.avatarUrl
        }
      };
    });
    return channelId ? withProfiles.filter(m => m.channel_id === channelId) : withProfiles;
  },
  addMessage(msg: any) {
    const rawList = getStored('flowsync_mock_messages', INITIAL_MESSAGES);
    const author = DEFAULT_TEAM_MEMBERS.find(tm => tm.id === msg.user_id) || DEFAULT_TEAM_MEMBERS[0];
    const newMsg = {
      id: `msg_${Date.now()}`,
      created_at: new Date().toISOString(),
      user_id: author.id,
      ...msg,
      profiles: {
        name: author.name,
        avatar_url: author.avatarUrl
      }
    };
    setStored('flowsync_mock_messages', [...rawList, newMsg]);
    return newMsg;
  },

  getCalendar(workspaceId?: string) {
    const list = getStored('flowsync_mock_calendar', INITIAL_CALENDAR);
    return workspaceId ? list.filter(c => !c.workspace_id || c.workspace_id === workspaceId) : list;
  },
  addCalendarEvent(event: any) {
    const list = this.getCalendar();
    const newEvent = {
      id: `cal_${Date.now()}`,
      created_at: new Date().toISOString(),
      status: 'Upcoming',
      ...event
    };
    setStored('flowsync_mock_calendar', [...list, newEvent]);
    return newEvent;
  },
  updateCalendarEvent(id: string, updates: any) {
    const list = this.getCalendar();
    const idx = list.findIndex(c => c.id === id);
    if (idx !== -1) {
      list[idx] = { ...list[idx], ...updates };
      setStored('flowsync_mock_calendar', list);
      return list[idx];
    }
    return null;
  },
  deleteCalendarEvent(id: string) {
    const list = this.getCalendar().filter(c => c.id !== id);
    setStored('flowsync_mock_calendar', list);
  },

  getReminders(workspaceId?: string) {
    const list = getStored('flowsync_mock_reminders', INITIAL_REMINDERS);
    return workspaceId ? list.filter(r => !r.workspace_id || r.workspace_id === workspaceId) : list;
  },
  addReminder(reminder: any) {
    const list = this.getReminders();
    const newRem = {
      id: `rem_${Date.now()}`,
      created_at: new Date().toISOString(),
      status: 'Upcoming',
      ...reminder
    };
    setStored('flowsync_mock_reminders', [...list, newRem]);
    return newRem;
  },

  getFiles(workspaceId?: string) {
    const list = getStored('flowsync_mock_files', INITIAL_FILES);
    return workspaceId ? list.filter(f => !f.workspace_id || f.workspace_id === workspaceId) : list;
  },
  addFile(file: any) {
    const list = this.getFiles();
    const newFile = {
      id: `file_${Date.now()}`,
      created_at: new Date().toISOString(),
      ...file
    };
    setStored('flowsync_mock_files', [...list, newFile]);
    return newFile;
  }
};
