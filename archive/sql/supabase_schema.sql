-- ============================================================
-- ONEHIVE — COMPLETE PRODUCTION SAAS SCHEMA v3
-- Run this entire file in Supabase SQL Editor
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- ============================================================
-- DROP EXISTING OBJECTS (safe dependency order)
-- ============================================================
DROP TABLE IF EXISTS public.login_history CASCADE;
DROP TABLE IF EXISTS public.security_logs CASCADE;
DROP TABLE IF EXISTS public.ai_messages CASCADE;
DROP TABLE IF EXISTS public.ai_conversations CASCADE;
DROP TABLE IF EXISTS public.screen_recordings CASCADE;
DROP TABLE IF EXISTS public.sop_documents CASCADE;
DROP TABLE IF EXISTS public.integrations CASCADE;
DROP TABLE IF EXISTS public.time_entries CASCADE;
DROP TABLE IF EXISTS public.activity_logs CASCADE;
DROP TABLE IF EXISTS public.notifications CASCADE;
DROP TABLE IF EXISTS public.calendar_event_participants CASCADE;
DROP TABLE IF EXISTS public.calendar_events CASCADE;
DROP TABLE IF EXISTS public.message_reactions CASCADE;
DROP TABLE IF EXISTS public.messages CASCADE;
DROP TABLE IF EXISTS public.channel_members CASCADE;
DROP TABLE IF EXISTS public.channels CASCADE;
DROP TABLE IF EXISTS public.task_attachments CASCADE;
DROP TABLE IF EXISTS public.task_comments CASCADE;
DROP TABLE IF EXISTS public.subtasks CASCADE;
DROP TABLE IF EXISTS public.tasks CASCADE;
DROP TABLE IF EXISTS public.project_members CASCADE;
DROP TABLE IF EXISTS public.projects CASCADE;
DROP TABLE IF EXISTS public.files CASCADE;
DROP TABLE IF EXISTS public.folders CASCADE;
DROP TABLE IF EXISTS public.workspace_invites CASCADE;
DROP TABLE IF EXISTS public.workspace_members CASCADE;
DROP TABLE IF EXISTS public.workspace_settings CASCADE;
DROP TABLE IF EXISTS public.workspaces CASCADE;
DROP TABLE IF EXISTS public.organization_members CASCADE;
DROP TABLE IF EXISTS public.organizations CASCADE;
DROP TABLE IF EXISTS public.profiles CASCADE;

DROP FUNCTION IF EXISTS public.handle_new_user() CASCADE;
DROP FUNCTION IF EXISTS public.handle_workspace_created() CASCADE;

-- ============================================================
-- CORE TABLES
-- ============================================================

-- 1. Profiles
CREATE TABLE public.profiles (
  id           UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  name         TEXT,
  email        TEXT UNIQUE,
  phone        TEXT,
  job_title    TEXT,
  bio          TEXT,
  avatar_url   TEXT,
  status       TEXT DEFAULT 'Active',
  created_at   TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at   TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 2. Organizations
CREATE TABLE public.organizations (
  id         UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  name       TEXT NOT NULL,
  slug       TEXT,
  logo_url   TEXT,
  industry   TEXT,
  size       TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 3. Organization Members
CREATE TABLE public.organization_members (
  id              UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE NOT NULL,
  profile_id      UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  role            TEXT NOT NULL DEFAULT 'Member',
  created_at      TIMESTAMPTZ DEFAULT now() NOT NULL,
  UNIQUE(organization_id, profile_id)
);

-- 4. Workspaces
CREATE TABLE public.workspaces (
  id              UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE NOT NULL,
  name            TEXT NOT NULL,
  description     TEXT,
  icon            TEXT,
  color           TEXT DEFAULT 'bg-blue-500',
  is_private      BOOLEAN DEFAULT false,
  created_by      UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at      TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 5. Workspace Members
CREATE TABLE public.workspace_members (
  id           UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  user_id      UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  role         TEXT NOT NULL DEFAULT 'Member',
  status       TEXT DEFAULT 'Active',
  department   TEXT,
  joined_at    TIMESTAMPTZ DEFAULT now() NOT NULL,
  UNIQUE(workspace_id, user_id)
);

-- 6. Workspace Settings
CREATE TABLE public.workspace_settings (
  id           UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  settings     JSONB DEFAULT '{}'::jsonb NOT NULL,
  created_at   TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at   TIMESTAMPTZ DEFAULT now() NOT NULL,
  UNIQUE(workspace_id)
);

-- 7. Workspace Invites
CREATE TABLE public.workspace_invites (
  id           UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  email        TEXT NOT NULL,
  name         TEXT,
  role         TEXT NOT NULL DEFAULT 'Member',
  department   TEXT,
  status       TEXT NOT NULL DEFAULT 'Pending',
  invited_by   UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ DEFAULT now() NOT NULL,
  expires_at   TIMESTAMPTZ DEFAULT (now() + interval '7 days'),
  UNIQUE(workspace_id, email)
);

-- ============================================================
-- PROJECTS & TASKS
-- ============================================================

-- 8. Projects
CREATE TABLE public.projects (
  id           UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  name         TEXT NOT NULL,
  description  TEXT,
  status       TEXT DEFAULT 'Planning',
  priority     TEXT DEFAULT 'Medium',
  start_date   DATE,
  due_date     DATE,
  is_archived  BOOLEAN DEFAULT false,
  created_by   UUID REFERENCES public.profiles(id) ON DELETE SET NULL NOT NULL,
  created_at   TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at   TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 9. Project Members
CREATE TABLE public.project_members (
  id         UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE NOT NULL,
  user_id    UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  role       TEXT DEFAULT 'Member',
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  UNIQUE(project_id, user_id)
);

-- 10. Tasks
CREATE TABLE public.tasks (
  id              UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  project_id      UUID REFERENCES public.projects(id) ON DELETE CASCADE NOT NULL,
  title           TEXT NOT NULL,
  description     TEXT,
  status          TEXT DEFAULT 'To Do',
  priority        TEXT DEFAULT 'Medium',
  assignee_id     UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by      UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  due_date        DATE,
  start_date      DATE,
  estimated_hours NUMERIC(6,2),
  is_archived     BOOLEAN DEFAULT false,
  position        INTEGER DEFAULT 0,
  created_at      TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at      TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 11. Subtasks
CREATE TABLE public.subtasks (
  id         UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  task_id    UUID REFERENCES public.tasks(id) ON DELETE CASCADE NOT NULL,
  title      TEXT NOT NULL,
  is_done    BOOLEAN DEFAULT false,
  position   INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 12. Task Comments
CREATE TABLE public.task_comments (
  id         UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  task_id    UUID REFERENCES public.tasks(id) ON DELETE CASCADE NOT NULL,
  user_id    UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  content    TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 13. Task Attachments
CREATE TABLE public.task_attachments (
  id         UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  task_id    UUID REFERENCES public.tasks(id) ON DELETE CASCADE NOT NULL,
  user_id    UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  file_url   TEXT NOT NULL,
  file_name  TEXT NOT NULL,
  file_size  BIGINT,
  mime_type  TEXT,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- ============================================================
-- MESSAGING
-- ============================================================

-- 14. Channels
CREATE TABLE public.channels (
  id           UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  name         TEXT NOT NULL,
  description  TEXT,
  is_private   BOOLEAN DEFAULT false,
  is_direct    BOOLEAN DEFAULT false,
  is_archived  BOOLEAN DEFAULT false,
  created_by   UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at   TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 15. Channel Members
CREATE TABLE public.channel_members (
  id           UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  channel_id   UUID REFERENCES public.channels(id) ON DELETE CASCADE NOT NULL,
  user_id      UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  joined_at    TIMESTAMPTZ DEFAULT now() NOT NULL,
  UNIQUE(channel_id, user_id)
);

-- 16. Messages
CREATE TABLE public.messages (
  id           UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  channel_id   UUID REFERENCES public.channels(id) ON DELETE CASCADE NOT NULL,
  user_id      UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  content      TEXT,
  message_type TEXT DEFAULT 'text',
  file_url     TEXT,
  file_name    TEXT,
  file_size    BIGINT,
  mime_type    TEXT,
  parent_id    UUID REFERENCES public.messages(id) ON DELETE SET NULL,
  is_pinned    BOOLEAN DEFAULT false,
  is_edited    BOOLEAN DEFAULT false,
  created_at   TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at   TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 17. Message Reactions
CREATE TABLE public.message_reactions (
  id         UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  message_id UUID REFERENCES public.messages(id) ON DELETE CASCADE NOT NULL,
  user_id    UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  emoji      TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  UNIQUE(message_id, user_id, emoji)
);

-- ============================================================
-- CALENDAR & MEETINGS
-- ============================================================

-- 18. Calendar Events
CREATE TABLE public.calendar_events (
  id           UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  title        TEXT NOT NULL,
  description  TEXT,
  type         TEXT DEFAULT 'Meeting',
  status       TEXT DEFAULT 'Scheduled',
  start_time   TIMESTAMPTZ NOT NULL,
  end_time     TIMESTAMPTZ,
  timezone     TEXT DEFAULT 'UTC',
  location     TEXT,
  meeting_link TEXT,
  is_recurring BOOLEAN DEFAULT false,
  recurrence   JSONB,
  project_id   UUID REFERENCES public.projects(id) ON DELETE SET NULL,
  channel_id   UUID REFERENCES public.channels(id) ON DELETE SET NULL,
  created_by   UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at   TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 19. Calendar Event Participants
CREATE TABLE public.calendar_event_participants (
  id       UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  event_id UUID REFERENCES public.calendar_events(id) ON DELETE CASCADE NOT NULL,
  user_id  UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  status   TEXT DEFAULT 'Pending',
  UNIQUE(event_id, user_id)
);

-- ============================================================
-- FILES
-- ============================================================

-- 20. Folders
CREATE TABLE public.folders (
  id           UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  parent_id    UUID REFERENCES public.folders(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  created_by   UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 21. Files
CREATE TABLE public.files (
  id           UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  folder_id    UUID REFERENCES public.folders(id) ON DELETE SET NULL,
  name         TEXT NOT NULL,
  url          TEXT NOT NULL,
  storage_path TEXT,
  size         BIGINT,
  mime_type    TEXT,
  uploaded_by  UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- ============================================================
-- NOTIFICATIONS & ACTIVITY
-- ============================================================

-- 22. Notifications
CREATE TABLE public.notifications (
  id           UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id      UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  title        TEXT NOT NULL,
  content      TEXT,
  type         TEXT,
  link         TEXT,
  is_read      BOOLEAN DEFAULT false,
  created_at   TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 23. Activity Logs
CREATE TABLE public.activity_logs (
  id           UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id      UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action       TEXT NOT NULL,
  entity_type  TEXT,
  entity_id    UUID,
  details      JSONB DEFAULT '{}'::jsonb,
  created_at   TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- ============================================================
-- AI
-- ============================================================

-- 24. AI Conversations
CREATE TABLE public.ai_conversations (
  id           UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id      UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  title        TEXT DEFAULT 'New Chat',
  model        TEXT,
  is_pinned    BOOLEAN DEFAULT false,
  created_at   TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at   TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 25. AI Messages
CREATE TABLE public.ai_messages (
  id              UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  conversation_id UUID REFERENCES public.ai_conversations(id) ON DELETE CASCADE NOT NULL,
  role            TEXT NOT NULL,
  content         TEXT NOT NULL,
  created_at      TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- ============================================================
-- OTHER MODULES
-- ============================================================

-- 26. Screen Recordings
CREATE TABLE public.screen_recordings (
  id            UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id  UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  user_id       UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  name          TEXT NOT NULL,
  url           TEXT NOT NULL,
  storage_path  TEXT,
  duration      NUMERIC(10,2),
  size          BIGINT,
  thumbnail_url TEXT,
  created_at    TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 27. SOP Documents
CREATE TABLE public.sop_documents (
  id           UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  title        TEXT NOT NULL,
  content      TEXT,
  category     TEXT,
  is_published BOOLEAN DEFAULT false,
  created_by   UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at   TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 28. Time Entries
CREATE TABLE public.time_entries (
  id           UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  user_id      UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  project_id   UUID REFERENCES public.projects(id) ON DELETE SET NULL,
  task_id      UUID REFERENCES public.tasks(id) ON DELETE SET NULL,
  description  TEXT,
  start_time   TIMESTAMPTZ NOT NULL,
  end_time     TIMESTAMPTZ,
  duration     INTEGER,
  is_billable  BOOLEAN DEFAULT false,
  created_at   TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 29. Integrations
CREATE TABLE public.integrations (
  id           UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  name         TEXT NOT NULL,
  provider     TEXT NOT NULL,
  status       TEXT DEFAULT 'inactive',
  config       JSONB DEFAULT '{}'::jsonb,
  last_synced  TIMESTAMPTZ,
  created_by   UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at   TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 30. Security Logs
CREATE TABLE public.security_logs (
  id         UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id    UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  action     TEXT NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  details    JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 31. Login History
CREATE TABLE public.login_history (
  id         UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id    UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  device     TEXT,
  browser    TEXT,
  location   TEXT,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- ============================================================
-- INDEXES
-- ============================================================
CREATE INDEX idx_workspaces_org       ON public.workspaces(organization_id);
CREATE INDEX idx_workspace_members_ws ON public.workspace_members(workspace_id);
CREATE INDEX idx_workspace_members_u  ON public.workspace_members(user_id);
CREATE INDEX idx_projects_ws          ON public.projects(workspace_id);
CREATE INDEX idx_tasks_project        ON public.tasks(project_id);
CREATE INDEX idx_tasks_assignee       ON public.tasks(assignee_id);
CREATE INDEX idx_channels_ws          ON public.channels(workspace_id);
CREATE INDEX idx_messages_channel     ON public.messages(channel_id);
CREATE INDEX idx_messages_user        ON public.messages(user_id);
CREATE INDEX idx_notifications_user   ON public.notifications(user_id);
CREATE INDEX idx_notifications_ws     ON public.notifications(workspace_id);
CREATE INDEX idx_files_ws             ON public.files(workspace_id);
CREATE INDEX idx_folders_ws           ON public.folders(workspace_id);
CREATE INDEX idx_calendar_ws          ON public.calendar_events(workspace_id);
CREATE INDEX idx_ai_conv_user         ON public.ai_conversations(user_id);
CREATE INDEX idx_ai_msg_conv          ON public.ai_messages(conversation_id);
CREATE INDEX idx_activity_entity      ON public.activity_logs(entity_id);
CREATE INDEX idx_org_members_profile  ON public.organization_members(profile_id);

-- Full-text search indexes
CREATE INDEX idx_messages_content_fts ON public.messages USING gin(to_tsvector('english', coalesce(content, '')));
CREATE INDEX idx_tasks_title_fts      ON public.tasks USING gin(to_tsvector('english', coalesce(title, '') || ' ' || coalesce(description, '')));

-- ============================================================
-- TRIGGERS & FUNCTIONS
-- ============================================================

-- Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, email, name)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'name', NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1))
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    name = COALESCE(EXCLUDED.name, public.profiles.name);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Auto-update updated_at
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER set_updated_at_workspaces BEFORE UPDATE ON public.workspaces FOR EACH ROW EXECUTE FUNCTION handle_updated_at();
CREATE TRIGGER set_updated_at_projects BEFORE UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION handle_updated_at();
CREATE TRIGGER set_updated_at_tasks BEFORE UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION handle_updated_at();
CREATE TRIGGER set_updated_at_channels BEFORE UPDATE ON public.channels FOR EACH ROW EXECUTE FUNCTION handle_updated_at();
CREATE TRIGGER set_updated_at_messages BEFORE UPDATE ON public.messages FOR EACH ROW EXECUTE FUNCTION handle_updated_at();
CREATE TRIGGER set_updated_at_ai_conversations BEFORE UPDATE ON public.ai_conversations FOR EACH ROW EXECUTE FUNCTION handle_updated_at();
CREATE TRIGGER set_updated_at_profiles BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION handle_updated_at();

-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subtasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channel_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calendar_event_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.screen_recordings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sop_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.time_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_history ENABLE ROW LEVEL SECURITY;

-- Profiles
CREATE POLICY "Users can view all profiles" ON public.profiles FOR SELECT USING (true);
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE USING (auth.uid() = id);
CREATE POLICY "Users can insert own profile" ON public.profiles FOR INSERT WITH CHECK (auth.uid() = id);

-- Organizations
CREATE POLICY "Org members can view org" ON public.organizations FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.organization_members om WHERE om.organization_id = id AND om.profile_id = auth.uid()));
CREATE POLICY "Authenticated users can create org" ON public.organizations FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Org owners can update org" ON public.organizations FOR UPDATE
  USING (created_by = auth.uid());

-- Organization Members
CREATE POLICY "Org members can view members" ON public.organization_members FOR SELECT
  USING (profile_id = auth.uid() OR EXISTS (SELECT 1 FROM public.organization_members om2 WHERE om2.organization_id = organization_id AND om2.profile_id = auth.uid()));
CREATE POLICY "Authenticated users can insert org members" ON public.organization_members FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Org members can update membership" ON public.organization_members FOR UPDATE USING (profile_id = auth.uid());

-- Workspaces
CREATE POLICY "Workspace members can view workspaces" ON public.workspaces FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = id AND wm.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.organization_members om
               JOIN public.workspaces w2 ON w2.organization_id = om.organization_id
               WHERE w2.id = id AND om.profile_id = auth.uid())
  );
CREATE POLICY "Authenticated users can create workspaces" ON public.workspaces FOR INSERT WITH CHECK (auth.uid() IS NOT NULL AND created_by = auth.uid());
CREATE POLICY "Workspace members can update workspace" ON public.workspaces FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = id AND wm.user_id = auth.uid() AND wm.role IN ('Owner','Admin')));
CREATE POLICY "Workspace owners can delete workspace" ON public.workspaces FOR DELETE
  USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = id AND wm.user_id = auth.uid() AND wm.role = 'Owner'));

-- Workspace Members
CREATE POLICY "Workspace members can view members" ON public.workspace_members FOR SELECT
  USING (user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid()));
CREATE POLICY "Authenticated can insert workspace members" ON public.workspace_members FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Workspace admins can update members" ON public.workspace_members FOR UPDATE
  USING (user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid() AND wm.role IN ('Owner','Admin')));
CREATE POLICY "Workspace admins can delete members" ON public.workspace_members FOR DELETE
  USING (user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid() AND wm.role IN ('Owner','Admin')));

-- Workspace Settings
CREATE POLICY "Workspace members can view settings" ON public.workspace_settings FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid()));
CREATE POLICY "Authenticated can insert workspace settings" ON public.workspace_settings FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Workspace admins can update settings" ON public.workspace_settings FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid() AND wm.role IN ('Owner','Admin'))
    OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid()));

-- Workspace Invites
CREATE POLICY "Workspace members can view invites" ON public.workspace_invites FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid()));
CREATE POLICY "Workspace admins can create invites" ON public.workspace_invites FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid() AND wm.role IN ('Owner','Admin'))
    OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid()));
CREATE POLICY "Workspace admins can update invites" ON public.workspace_invites FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid() AND wm.role IN ('Owner','Admin')));
CREATE POLICY "Workspace admins can delete invites" ON public.workspace_invites FOR DELETE
  USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid() AND wm.role IN ('Owner','Admin')));

-- Projects
CREATE POLICY "Workspace members can view projects" ON public.projects FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid()));
CREATE POLICY "Workspace members can create projects" ON public.projects FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL AND created_by = auth.uid()
    AND (
      EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid())
    )
  );
CREATE POLICY "Project members can update projects" ON public.projects FOR UPDATE
  USING (created_by = auth.uid() OR EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid() AND wm.role IN ('Owner','Admin','Manager')));
CREATE POLICY "Project owners can delete projects" ON public.projects FOR DELETE
  USING (created_by = auth.uid() OR EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid() AND wm.role IN ('Owner','Admin')));

-- Project Members
CREATE POLICY "Workspace members can view project members" ON public.project_members FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.projects p JOIN public.workspace_members wm ON wm.workspace_id = p.workspace_id WHERE p.id = project_id AND wm.user_id = auth.uid()));
CREATE POLICY "Workspace members can manage project members" ON public.project_members FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Workspace members can delete project members" ON public.project_members FOR DELETE USING (auth.uid() IS NOT NULL);

-- Tasks
CREATE POLICY "Workspace members can view tasks" ON public.tasks FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.projects p JOIN public.workspace_members wm ON wm.workspace_id = p.workspace_id WHERE p.id = project_id AND wm.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.projects p JOIN public.organization_members om ON TRUE JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE p.id = project_id AND p.workspace_id = w.id AND om.profile_id = auth.uid()));
CREATE POLICY "Workspace members can create tasks" ON public.tasks FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND (
      EXISTS (SELECT 1 FROM public.projects p JOIN public.workspace_members wm ON wm.workspace_id = p.workspace_id WHERE p.id = project_id AND wm.user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.projects p JOIN public.organization_members om ON TRUE JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE p.id = project_id AND p.workspace_id = w.id AND om.profile_id = auth.uid())
    )
  );
CREATE POLICY "Workspace members can update tasks" ON public.tasks FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.projects p JOIN public.workspace_members wm ON wm.workspace_id = p.workspace_id WHERE p.id = project_id AND wm.user_id = auth.uid())
    OR assignee_id = auth.uid() OR created_by = auth.uid());
CREATE POLICY "Workspace members can delete tasks" ON public.tasks FOR DELETE
  USING (created_by = auth.uid() OR EXISTS (SELECT 1 FROM public.projects p JOIN public.workspace_members wm ON wm.workspace_id = p.workspace_id WHERE p.id = project_id AND wm.user_id = auth.uid() AND wm.role IN ('Owner','Admin','Manager')));

-- Subtasks
CREATE POLICY "Task access controls subtasks" ON public.subtasks FOR ALL
  USING (EXISTS (SELECT 1 FROM public.tasks t JOIN public.projects p ON p.id = t.project_id JOIN public.workspace_members wm ON wm.workspace_id = p.workspace_id WHERE t.id = task_id AND wm.user_id = auth.uid()));

-- Task Comments
CREATE POLICY "Workspace members can view comments" ON public.task_comments FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.tasks t JOIN public.projects p ON p.id = t.project_id JOIN public.workspace_members wm ON wm.workspace_id = p.workspace_id WHERE t.id = task_id AND wm.user_id = auth.uid()));
CREATE POLICY "Workspace members can create comments" ON public.task_comments FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL AND user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.tasks t JOIN public.projects p ON p.id = t.project_id JOIN public.workspace_members wm ON wm.workspace_id = p.workspace_id WHERE t.id = task_id AND wm.user_id = auth.uid()));
CREATE POLICY "Comment owners can delete" ON public.task_comments FOR DELETE USING (user_id = auth.uid());

-- Task Attachments
CREATE POLICY "Workspace members can view attachments" ON public.task_attachments FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.tasks t JOIN public.projects p ON p.id = t.project_id JOIN public.workspace_members wm ON wm.workspace_id = p.workspace_id WHERE t.id = task_id AND wm.user_id = auth.uid()));
CREATE POLICY "Workspace members can add attachments" ON public.task_attachments FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Attachment owners can delete" ON public.task_attachments FOR DELETE USING (user_id = auth.uid());

-- Channels
CREATE POLICY "Workspace members can view channels" ON public.channels FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid()));
CREATE POLICY "Workspace members can create channels" ON public.channels FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid())
  ));
CREATE POLICY "Channel creator can update channel" ON public.channels FOR UPDATE
  USING (created_by = auth.uid() OR EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid() AND wm.role IN ('Owner','Admin')));
CREATE POLICY "Channel creator can delete channel" ON public.channels FOR DELETE
  USING (created_by = auth.uid() OR EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid() AND wm.role IN ('Owner','Admin')));

-- Channel Members
CREATE POLICY "Channel members can view" ON public.channel_members FOR SELECT
  USING (user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.channel_members cm2 WHERE cm2.channel_id = channel_id AND cm2.user_id = auth.uid()));
CREATE POLICY "Authenticated can join channels" ON public.channel_members FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Members can update own membership" ON public.channel_members FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY "Members can leave channels" ON public.channel_members FOR DELETE USING (user_id = auth.uid());

-- Messages
CREATE POLICY "Channel members can view messages" ON public.messages FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.channel_members cm WHERE cm.channel_id = channel_id AND cm.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.channels c JOIN public.workspace_members wm ON wm.workspace_id = c.workspace_id WHERE c.id = channel_id AND wm.user_id = auth.uid()));
CREATE POLICY "Channel members can send messages" ON public.messages FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL AND user_id = auth.uid() AND (
    EXISTS (SELECT 1 FROM public.channel_members cm WHERE cm.channel_id = channel_id AND cm.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.channels c JOIN public.workspace_members wm ON wm.workspace_id = c.workspace_id WHERE c.id = channel_id AND wm.user_id = auth.uid())
  ));
CREATE POLICY "Message owners can update" ON public.messages FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY "Message owners can delete" ON public.messages FOR DELETE USING (user_id = auth.uid());

-- Message Reactions
CREATE POLICY "Channel members can view reactions" ON public.message_reactions FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.messages m JOIN public.channel_members cm ON cm.channel_id = m.channel_id WHERE m.id = message_id AND cm.user_id = auth.uid()));
CREATE POLICY "Channel members can add reactions" ON public.message_reactions FOR INSERT WITH CHECK (auth.uid() IS NOT NULL AND user_id = auth.uid());
CREATE POLICY "Reaction owners can delete" ON public.message_reactions FOR DELETE USING (user_id = auth.uid());

-- Calendar Events
CREATE POLICY "Workspace members can view events" ON public.calendar_events FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid()));
CREATE POLICY "Workspace members can create events" ON public.calendar_events FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL AND (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid())));
CREATE POLICY "Event creators can update" ON public.calendar_events FOR UPDATE USING (created_by = auth.uid());
CREATE POLICY "Event creators can delete" ON public.calendar_events FOR DELETE USING (created_by = auth.uid());

-- Calendar Participants
CREATE POLICY "Workspace members can view participants" ON public.calendar_event_participants FOR SELECT
  USING (user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.calendar_events ce JOIN public.workspace_members wm ON wm.workspace_id = ce.workspace_id WHERE ce.id = event_id AND wm.user_id = auth.uid()));
CREATE POLICY "Workspace members can add participants" ON public.calendar_event_participants FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Participants can update own status" ON public.calendar_event_participants FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY "Workspace members can remove participants" ON public.calendar_event_participants FOR DELETE USING (user_id = auth.uid());

-- Folders
CREATE POLICY "Workspace members can view folders" ON public.folders FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid()));
CREATE POLICY "Workspace members can create folders" ON public.folders FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid())
  ));
CREATE POLICY "Folder creators can update" ON public.folders FOR UPDATE USING (created_by = auth.uid());
CREATE POLICY "Folder creators can delete" ON public.folders FOR DELETE USING (created_by = auth.uid() OR EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid() AND wm.role IN ('Owner','Admin')));

-- Files
CREATE POLICY "Workspace members can view files" ON public.files FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid()));
CREATE POLICY "Workspace members can upload files" ON public.files FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid())
  ));
CREATE POLICY "File owners can update" ON public.files FOR UPDATE USING (uploaded_by = auth.uid());
CREATE POLICY "File owners can delete" ON public.files FOR DELETE USING (uploaded_by = auth.uid() OR EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid() AND wm.role IN ('Owner','Admin')));

-- Notifications
CREATE POLICY "Users can view own notifications" ON public.notifications FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "Authenticated can create notifications" ON public.notifications FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Users can update own notifications" ON public.notifications FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY "Users can delete own notifications" ON public.notifications FOR DELETE USING (user_id = auth.uid());

-- Activity Logs
CREATE POLICY "Workspace members can view activity" ON public.activity_logs FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid()));
CREATE POLICY "Authenticated can log activity" ON public.activity_logs FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- AI Conversations
CREATE POLICY "Users can view own conversations" ON public.ai_conversations FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "Users can create conversations" ON public.ai_conversations FOR INSERT WITH CHECK (auth.uid() IS NOT NULL AND user_id = auth.uid());
CREATE POLICY "Users can update own conversations" ON public.ai_conversations FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY "Users can delete own conversations" ON public.ai_conversations FOR DELETE USING (user_id = auth.uid());

-- AI Messages
CREATE POLICY "Users can view own AI messages" ON public.ai_messages FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.ai_conversations ac WHERE ac.id = conversation_id AND ac.user_id = auth.uid()));
CREATE POLICY "Users can create AI messages" ON public.ai_messages FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.ai_conversations ac WHERE ac.id = conversation_id AND ac.user_id = auth.uid()));

-- Screen Recordings
CREATE POLICY "Workspace members can view recordings" ON public.screen_recordings FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid()));
CREATE POLICY "Workspace members can create recordings" ON public.screen_recordings FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL AND (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid())));
CREATE POLICY "Recording owners can update" ON public.screen_recordings FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY "Recording owners can delete" ON public.screen_recordings FOR DELETE USING (user_id = auth.uid());

-- SOP Documents
CREATE POLICY "Workspace members can view SOPs" ON public.sop_documents FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid()));
CREATE POLICY "Workspace admins can create SOPs" ON public.sop_documents FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL AND (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid())));
CREATE POLICY "SOP creators can update" ON public.sop_documents FOR UPDATE USING (created_by = auth.uid());
CREATE POLICY "SOP creators can delete" ON public.sop_documents FOR DELETE USING (created_by = auth.uid());

-- Time Entries
CREATE POLICY "Workspace members can view time entries" ON public.time_entries FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid()));
CREATE POLICY "Users can create own time entries" ON public.time_entries FOR INSERT WITH CHECK (auth.uid() IS NOT NULL AND user_id = auth.uid());
CREATE POLICY "Users can update own time entries" ON public.time_entries FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY "Users can delete own time entries" ON public.time_entries FOR DELETE USING (user_id = auth.uid());

-- Integrations
CREATE POLICY "Workspace members can view integrations" ON public.integrations FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid()));
CREATE POLICY "Workspace admins can manage integrations" ON public.integrations FOR ALL
  USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = workspace_id AND wm.user_id = auth.uid() AND wm.role IN ('Owner','Admin')));

-- Security & Login
CREATE POLICY "Users can view own security logs" ON public.security_logs FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "Authenticated can create security logs" ON public.security_logs FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Users can view own login history" ON public.login_history FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "Authenticated can create login history" ON public.login_history FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- ============================================================
-- STORAGE BUCKETS (run manually if needed)
-- ============================================================
-- INSERT INTO storage.buckets (id, name, public) VALUES ('files', 'files', true) ON CONFLICT DO NOTHING;
-- INSERT INTO storage.buckets (id, name, public) VALUES ('avatars', 'avatars', true) ON CONFLICT DO NOTHING;
-- INSERT INTO storage.buckets (id, name, public) VALUES ('recordings', 'recordings', false) ON CONFLICT DO NOTHING;

-- Storage policies for 'files' bucket
DO $$
BEGIN
  INSERT INTO storage.buckets (id, name, public, file_size_limit)
  VALUES ('files', 'files', true, 104857600)
  ON CONFLICT (id) DO UPDATE SET public = true;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Bucket creation skipped: %', SQLERRM;
END $$;

-- ============================================================
-- REMINDERS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.reminders (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    category TEXT DEFAULT 'Personal',
    due_date DATE,
    due_time TIME,
    priority TEXT DEFAULT 'Medium',
    color TEXT DEFAULT 'bg-blue-500',
    notes TEXT,
    project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
    task_id UUID REFERENCES public.tasks(id) ON DELETE SET NULL,
    client_id UUID,
    status TEXT DEFAULT 'Upcoming',
    repeat_type TEXT DEFAULT 'None',
    snoozed_until TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.reminder_schedules (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    reminder_id UUID REFERENCES public.reminders(id) ON DELETE CASCADE,
    schedule_type TEXT NOT NULL,
    notify_at TIMESTAMP WITH TIME ZONE,
    is_notified BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminder_schedules ENABLE ROW LEVEL SECURITY;

CREATE POLICY "reminders_select" ON public.reminders FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "reminders_insert" ON public.reminders FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "reminders_update" ON public.reminders FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY "reminders_delete" ON public.reminders FOR DELETE USING (user_id = auth.uid());

CREATE POLICY "reminder_schedules_select" ON public.reminder_schedules FOR SELECT USING (reminder_id IN (SELECT id FROM public.reminders WHERE user_id = auth.uid()));
CREATE POLICY "reminder_schedules_insert" ON public.reminder_schedules FOR INSERT WITH CHECK (reminder_id IN (SELECT id FROM public.reminders WHERE user_id = auth.uid()));
CREATE POLICY "reminder_schedules_update" ON public.reminder_schedules FOR UPDATE USING (reminder_id IN (SELECT id FROM public.reminders WHERE user_id = auth.uid()));
CREATE POLICY "reminder_schedules_delete" ON public.reminder_schedules FOR DELETE USING (reminder_id IN (SELECT id FROM public.reminders WHERE user_id = auth.uid()));

-- ============================================================
-- VERIFICATION QUERY
-- ============================================================
SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name;
