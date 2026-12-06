-- ============================================================
-- OneHive Production Final Migration
-- Run this ONCE in Supabase SQL Editor to complete setup
-- Safe to re-run (uses IF NOT EXISTS / DO $$ blocks)
-- ============================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================
-- PROFILES (auto-created on signup via trigger)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  email TEXT,
  name TEXT,
  full_name TEXT,
  avatar_url TEXT,
  job_title TEXT,
  bio TEXT,
  phone TEXT,
  status TEXT DEFAULT 'Active',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "profiles_select" ON public.profiles;
DROP POLICY IF EXISTS "profiles_insert" ON public.profiles;
DROP POLICY IF EXISTS "profiles_update" ON public.profiles;
CREATE POLICY "profiles_select" ON public.profiles FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "profiles_insert" ON public.profiles FOR INSERT WITH CHECK (id = auth.uid());
CREATE POLICY "profiles_update" ON public.profiles FOR UPDATE USING (id = auth.uid());

-- Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, name, full_name, avatar_url)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', SPLIT_PART(NEW.email, '@', 1)),
    NEW.raw_user_meta_data->>'full_name',
    NEW.raw_user_meta_data->>'avatar_url'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================
-- ORGANIZATIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.organizations (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT,
  logo_url TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "orgs_select" ON public.organizations;
DROP POLICY IF EXISTS "orgs_insert" ON public.organizations;
DROP POLICY IF EXISTS "orgs_update" ON public.organizations;
CREATE POLICY "orgs_select" ON public.organizations FOR SELECT USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members WHERE organization_id = organizations.id AND profile_id = auth.uid()
  )
);
CREATE POLICY "orgs_insert" ON public.organizations FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "orgs_update" ON public.organizations FOR UPDATE USING (
  EXISTS (SELECT 1 FROM public.organization_members WHERE organization_id = organizations.id AND profile_id = auth.uid() AND role IN ('Owner','Admin'))
);

-- ============================================================
-- ORGANIZATION MEMBERS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.organization_members (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE NOT NULL,
  profile_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  role TEXT DEFAULT 'Member',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(organization_id, profile_id)
);
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "org_members_select" ON public.organization_members;
DROP POLICY IF EXISTS "org_members_insert" ON public.organization_members;
DROP POLICY IF EXISTS "org_members_delete" ON public.organization_members;
CREATE POLICY "org_members_select" ON public.organization_members FOR SELECT USING (
  auth.uid() IS NOT NULL AND (
    profile_id = auth.uid() OR
    EXISTS (SELECT 1 FROM public.organization_members om2 WHERE om2.organization_id = organization_members.organization_id AND om2.profile_id = auth.uid())
  )
);
CREATE POLICY "org_members_insert" ON public.organization_members FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "org_members_update" ON public.organization_members FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "org_members_delete" ON public.organization_members FOR DELETE USING (
  profile_id = auth.uid() OR
  EXISTS (SELECT 1 FROM public.organization_members om2 WHERE om2.organization_id = organization_members.organization_id AND om2.profile_id = auth.uid() AND om2.role IN ('Owner','Admin'))
);

-- ============================================================
-- WORKSPACES
-- ============================================================
CREATE TABLE IF NOT EXISTS public.workspaces (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  icon TEXT,
  color TEXT DEFAULT 'bg-blue-500',
  is_private BOOLEAN DEFAULT false,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "workspaces_select" ON public.workspaces;
DROP POLICY IF EXISTS "workspaces_insert" ON public.workspaces;
DROP POLICY IF EXISTS "workspaces_update" ON public.workspaces;
DROP POLICY IF EXISTS "workspaces_delete" ON public.workspaces;
CREATE POLICY "workspaces_select" ON public.workspaces FOR SELECT USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om WHERE om.organization_id = workspaces.organization_id AND om.profile_id = auth.uid()
  )
);
CREATE POLICY "workspaces_insert" ON public.workspaces FOR INSERT WITH CHECK (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om WHERE om.organization_id = workspaces.organization_id AND om.profile_id = auth.uid()
  )
);
CREATE POLICY "workspaces_update" ON public.workspaces FOR UPDATE USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om WHERE om.organization_id = workspaces.organization_id AND om.profile_id = auth.uid() AND om.role IN ('Owner','Admin')
  )
);
CREATE POLICY "workspaces_delete" ON public.workspaces FOR DELETE USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om WHERE om.organization_id = workspaces.organization_id AND om.profile_id = auth.uid() AND om.role = 'Owner'
  )
);

-- ============================================================
-- WORKSPACE MEMBERS (optional convenience table)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.workspace_members (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  role TEXT DEFAULT 'Member',
  department TEXT,
  status TEXT DEFAULT 'Active',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(workspace_id, user_id)
);
ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "workspace_members_policy" ON public.workspace_members;
CREATE POLICY "workspace_members_policy" ON public.workspace_members FOR ALL USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = workspace_members.workspace_id AND om.profile_id = auth.uid()
  )
);

-- ============================================================
-- WORKSPACE SETTINGS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.workspace_settings (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE UNIQUE NOT NULL,
  settings JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.workspace_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "workspace_settings_policy" ON public.workspace_settings;
CREATE POLICY "workspace_settings_policy" ON public.workspace_settings FOR ALL USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = workspace_settings.workspace_id AND om.profile_id = auth.uid()
  )
);

-- ============================================================
-- WORKSPACE INVITES
-- ============================================================
CREATE TABLE IF NOT EXISTS public.workspace_invites (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  email TEXT NOT NULL,
  name TEXT,
  role TEXT DEFAULT 'Member',
  department TEXT,
  status TEXT DEFAULT 'Pending',
  invited_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  expires_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '7 days')
);
ALTER TABLE public.workspace_invites ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "workspace_invites_policy" ON public.workspace_invites;
CREATE POLICY "workspace_invites_policy" ON public.workspace_invites FOR ALL USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = workspace_invites.workspace_id AND om.profile_id = auth.uid()
  )
);

-- ============================================================
-- PROJECTS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.projects (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  status TEXT DEFAULT 'Planning',
  priority TEXT DEFAULT 'Medium',
  progress INTEGER DEFAULT 0,
  start_date DATE,
  due_date DATE,
  color TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL NOT NULL,
  owner_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_archived BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "projects_select_policy" ON public.projects;
DROP POLICY IF EXISTS "projects_insert_policy" ON public.projects;
DROP POLICY IF EXISTS "projects_update_policy" ON public.projects;
DROP POLICY IF EXISTS "projects_delete_policy" ON public.projects;
CREATE POLICY "projects_select_policy" ON public.projects FOR SELECT USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = projects.workspace_id AND om.profile_id = auth.uid()
  )
);
CREATE POLICY "projects_insert_policy" ON public.projects FOR INSERT WITH CHECK (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = projects.workspace_id AND om.profile_id = auth.uid()
  )
);
CREATE POLICY "projects_update_policy" ON public.projects FOR UPDATE USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = projects.workspace_id AND om.profile_id = auth.uid()
  )
);
CREATE POLICY "projects_delete_policy" ON public.projects FOR DELETE USING (
  auth.uid() IS NOT NULL AND (
    created_by = auth.uid() OR
    EXISTS (
      SELECT 1 FROM public.organization_members om
      JOIN public.workspaces w ON w.organization_id = om.organization_id
      WHERE w.id = projects.workspace_id AND om.profile_id = auth.uid() AND om.role IN ('Owner','Admin')
    )
  )
);

-- Project members
CREATE TABLE IF NOT EXISTS public.project_members (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  role TEXT DEFAULT 'Member',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(project_id, user_id)
);
ALTER TABLE public.project_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "project_members_policy" ON public.project_members;
CREATE POLICY "project_members_policy" ON public.project_members FOR ALL USING (auth.uid() IS NOT NULL);

-- ============================================================
-- TASKS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.tasks (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT DEFAULT 'To Do',
  priority TEXT DEFAULT 'Medium',
  assignee_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  due_date DATE,
  start_date DATE,
  estimated_hours NUMERIC,
  position INTEGER DEFAULT 0,
  is_archived BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tasks_select" ON public.tasks;
DROP POLICY IF EXISTS "tasks_insert" ON public.tasks;
DROP POLICY IF EXISTS "tasks_update" ON public.tasks;
DROP POLICY IF EXISTS "tasks_delete" ON public.tasks;
CREATE POLICY "tasks_select" ON public.tasks FOR SELECT USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.projects p
    JOIN public.organization_members om ON om.organization_id = (SELECT organization_id FROM public.workspaces WHERE id = p.workspace_id)
    WHERE p.id = tasks.project_id AND om.profile_id = auth.uid()
  )
);
CREATE POLICY "tasks_insert" ON public.tasks FOR INSERT WITH CHECK (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.projects p
    JOIN public.organization_members om ON om.organization_id = (SELECT organization_id FROM public.workspaces WHERE id = p.workspace_id)
    WHERE p.id = tasks.project_id AND om.profile_id = auth.uid()
  )
);
CREATE POLICY "tasks_update" ON public.tasks FOR UPDATE USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.projects p
    JOIN public.organization_members om ON om.organization_id = (SELECT organization_id FROM public.workspaces WHERE id = p.workspace_id)
    WHERE p.id = tasks.project_id AND om.profile_id = auth.uid()
  )
);
CREATE POLICY "tasks_delete" ON public.tasks FOR DELETE USING (
  auth.uid() IS NOT NULL AND (
    created_by = auth.uid() OR assignee_id = auth.uid() OR
    EXISTS (
      SELECT 1 FROM public.projects p
      JOIN public.organization_members om ON om.organization_id = (SELECT organization_id FROM public.workspaces WHERE id = p.workspace_id)
      WHERE p.id = tasks.project_id AND om.profile_id = auth.uid() AND om.role IN ('Owner','Admin','Manager')
    )
  )
);

-- Subtasks
CREATE TABLE IF NOT EXISTS public.subtasks (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  task_id UUID REFERENCES public.tasks(id) ON DELETE CASCADE NOT NULL,
  title TEXT NOT NULL,
  is_completed BOOLEAN DEFAULT false,
  position INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.subtasks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "subtasks_policy" ON public.subtasks;
CREATE POLICY "subtasks_policy" ON public.subtasks FOR ALL USING (auth.uid() IS NOT NULL);

-- Task comments
CREATE TABLE IF NOT EXISTS public.task_comments (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  task_id UUID REFERENCES public.tasks(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.task_comments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "task_comments_policy" ON public.task_comments;
CREATE POLICY "task_comments_policy" ON public.task_comments FOR ALL USING (auth.uid() IS NOT NULL);

-- ============================================================
-- KANBAN COLUMNS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.kanban_columns (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL,
  position INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.kanban_columns ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "kanban_columns_policy" ON public.kanban_columns;
CREATE POLICY "kanban_columns_policy" ON public.kanban_columns FOR ALL USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = kanban_columns.workspace_id AND om.profile_id = auth.uid()
  )
);

-- ============================================================
-- CHANNELS & MESSAGES
-- ============================================================
CREATE TABLE IF NOT EXISTS public.channels (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  is_private BOOLEAN DEFAULT false,
  is_direct BOOLEAN DEFAULT false,
  is_archived BOOLEAN DEFAULT false,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.channels ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "channels_select_policy" ON public.channels;
DROP POLICY IF EXISTS "channels_insert_policy" ON public.channels;
DROP POLICY IF EXISTS "channels_update_policy" ON public.channels;
DROP POLICY IF EXISTS "channels_delete_policy" ON public.channels;
CREATE POLICY "channels_select_policy" ON public.channels FOR SELECT USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = channels.workspace_id AND om.profile_id = auth.uid()
  )
);
CREATE POLICY "channels_insert_policy" ON public.channels FOR INSERT WITH CHECK (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = channels.workspace_id AND om.profile_id = auth.uid()
  )
);
CREATE POLICY "channels_update_policy" ON public.channels FOR UPDATE USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = channels.workspace_id AND om.profile_id = auth.uid()
  )
);
CREATE POLICY "channels_delete_policy" ON public.channels FOR DELETE USING (
  auth.uid() IS NOT NULL AND (
    created_by = auth.uid() OR
    EXISTS (
      SELECT 1 FROM public.organization_members om
      JOIN public.workspaces w ON w.organization_id = om.organization_id
      WHERE w.id = channels.workspace_id AND om.profile_id = auth.uid() AND om.role IN ('Owner','Admin')
    )
  )
);

CREATE TABLE IF NOT EXISTS public.channel_members (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  channel_id UUID REFERENCES public.channels(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(channel_id, user_id)
);
ALTER TABLE public.channel_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "channel_members_policy" ON public.channel_members;
CREATE POLICY "channel_members_policy" ON public.channel_members FOR ALL USING (
  auth.uid() IS NOT NULL AND (
    user_id = auth.uid() OR
    EXISTS (SELECT 1 FROM public.channels c JOIN public.organization_members om ON om.organization_id = (SELECT organization_id FROM public.workspaces WHERE id = c.workspace_id) WHERE c.id = channel_members.channel_id AND om.profile_id = auth.uid())
  )
);

CREATE TABLE IF NOT EXISTS public.messages (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  channel_id UUID REFERENCES public.channels(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  content TEXT,
  file_url TEXT,
  file_name TEXT,
  message_type TEXT DEFAULT 'text',
  parent_id UUID REFERENCES public.messages(id) ON DELETE SET NULL,
  is_pinned BOOLEAN DEFAULT false,
  is_edited BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "messages_select_policy" ON public.messages;
DROP POLICY IF EXISTS "messages_insert_policy" ON public.messages;
DROP POLICY IF EXISTS "messages_update_policy" ON public.messages;
DROP POLICY IF EXISTS "messages_delete_policy" ON public.messages;
CREATE POLICY "messages_select_policy" ON public.messages FOR SELECT USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.channels c
    JOIN public.organization_members om ON om.organization_id = (SELECT organization_id FROM public.workspaces WHERE id = c.workspace_id)
    WHERE c.id = messages.channel_id AND om.profile_id = auth.uid()
  )
);
CREATE POLICY "messages_insert_policy" ON public.messages FOR INSERT WITH CHECK (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.channels c
    JOIN public.organization_members om ON om.organization_id = (SELECT organization_id FROM public.workspaces WHERE id = c.workspace_id)
    WHERE c.id = messages.channel_id AND om.profile_id = auth.uid()
  )
);
CREATE POLICY "messages_update_policy" ON public.messages FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY "messages_delete_policy" ON public.messages FOR DELETE USING (
  user_id = auth.uid() OR
  EXISTS (
    SELECT 1 FROM public.channels c
    JOIN public.organization_members om ON om.organization_id = (SELECT organization_id FROM public.workspaces WHERE id = c.workspace_id)
    WHERE c.id = messages.channel_id AND om.profile_id = auth.uid() AND om.role IN ('Owner','Admin')
  )
);

CREATE TABLE IF NOT EXISTS public.message_reactions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  message_id UUID REFERENCES public.messages(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  emoji TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(message_id, user_id, emoji)
);
ALTER TABLE public.message_reactions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "message_reactions_policy" ON public.message_reactions;
CREATE POLICY "message_reactions_policy" ON public.message_reactions FOR ALL USING (auth.uid() IS NOT NULL);

-- ============================================================
-- FILES & FOLDERS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.folders (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL,
  parent_id UUID REFERENCES public.folders(id) ON DELETE CASCADE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.folders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "folders_policy" ON public.folders;
CREATE POLICY "folders_policy" ON public.folders FOR ALL USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = folders.workspace_id AND om.profile_id = auth.uid()
  )
);

CREATE TABLE IF NOT EXISTS public.files (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  folder_id UUID REFERENCES public.folders(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  file_url TEXT NOT NULL,
  file_type TEXT,
  size_bytes BIGINT DEFAULT 0,
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "files_policy" ON public.files;
CREATE POLICY "files_policy" ON public.files FOR ALL USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = files.workspace_id AND om.profile_id = auth.uid()
  )
);

-- ============================================================
-- CALENDAR EVENTS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.calendar_events (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  type TEXT DEFAULT 'Event',
  status TEXT DEFAULT 'Upcoming',
  meeting_link TEXT,
  timezone TEXT DEFAULT 'UTC',
  project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
  channel_id UUID REFERENCES public.channels(id) ON DELETE SET NULL,
  organizer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "calendar_events_policy" ON public.calendar_events;
CREATE POLICY "calendar_events_policy" ON public.calendar_events FOR ALL USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = calendar_events.workspace_id AND om.profile_id = auth.uid()
  )
);

CREATE TABLE IF NOT EXISTS public.calendar_event_participants (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  event_id UUID REFERENCES public.calendar_events(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  status TEXT DEFAULT 'Pending',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(event_id, user_id)
);
ALTER TABLE public.calendar_event_participants ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "cal_event_participants_policy" ON public.calendar_event_participants;
CREATE POLICY "cal_event_participants_policy" ON public.calendar_event_participants FOR ALL USING (auth.uid() IS NOT NULL);

-- ============================================================
-- NOTIFICATIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  title TEXT NOT NULL,
  content TEXT,
  type TEXT DEFAULT 'info',
  is_read BOOLEAN DEFAULT false,
  link TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "notifications_policy" ON public.notifications;
CREATE POLICY "notifications_policy" ON public.notifications FOR ALL USING (user_id = auth.uid());

-- ============================================================
-- ACTIVITY LOGS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id UUID,
  target_name TEXT,
  user_name TEXT,
  details JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "activity_logs_policy" ON public.activity_logs;
CREATE POLICY "activity_logs_policy" ON public.activity_logs FOR ALL USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = activity_logs.workspace_id AND om.profile_id = auth.uid()
  )
);

-- ============================================================
-- AI CONVERSATIONS & MESSAGES
-- ============================================================
CREATE TABLE IF NOT EXISTS public.ai_conversations (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  title TEXT DEFAULT 'New Chat',
  is_pinned BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.ai_conversations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "ai_conversations_policy" ON public.ai_conversations;
CREATE POLICY "ai_conversations_policy" ON public.ai_conversations FOR ALL USING (user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.ai_messages (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  conversation_id UUID REFERENCES public.ai_conversations(id) ON DELETE CASCADE NOT NULL,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.ai_messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "ai_messages_policy" ON public.ai_messages;
CREATE POLICY "ai_messages_policy" ON public.ai_messages FOR ALL USING (
  EXISTS (SELECT 1 FROM public.ai_conversations ac WHERE ac.id = ai_messages.conversation_id AND ac.user_id = auth.uid())
);

-- ============================================================
-- SCREEN RECORDINGS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.screen_recordings (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL,
  file_url TEXT NOT NULL,
  duration_seconds INTEGER DEFAULT 0,
  size_bytes BIGINT DEFAULT 0,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.screen_recordings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "screen_recordings_policy" ON public.screen_recordings;
CREATE POLICY "screen_recordings_policy" ON public.screen_recordings FOR ALL USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = screen_recordings.workspace_id AND om.profile_id = auth.uid()
  )
);

-- ============================================================
-- SOP DOCUMENTS
-- ============================================================
CREATE TABLE IF NOT EXISTS public.sop_documents (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  title TEXT NOT NULL,
  content TEXT,
  category TEXT DEFAULT 'General',
  status TEXT DEFAULT 'Draft',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.sop_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "sop_documents_policy" ON public.sop_documents;
CREATE POLICY "sop_documents_policy" ON public.sop_documents FOR ALL USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = sop_documents.workspace_id AND om.profile_id = auth.uid()
  )
);

-- ============================================================
-- TIME ENTRIES
-- ============================================================
CREATE TABLE IF NOT EXISTS public.time_entries (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
  task_id UUID REFERENCES public.tasks(id) ON DELETE SET NULL,
  description TEXT,
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ,
  duration_seconds INTEGER DEFAULT 0,
  is_running BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.time_entries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "time_entries_policy" ON public.time_entries;
CREATE POLICY "time_entries_policy" ON public.time_entries FOR ALL USING (
  user_id = auth.uid() OR EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = time_entries.workspace_id AND om.profile_id = auth.uid() AND om.role IN ('Owner','Admin','Manager')
  )
);

-- ============================================================
-- STORAGE BUCKETS (created via API - run separately if needed)
-- ============================================================
-- INSERT INTO storage.buckets (id, name, public) VALUES ('files', 'files', true) ON CONFLICT DO NOTHING;
-- INSERT INTO storage.buckets (id, name, public) VALUES ('avatars', 'avatars', true) ON CONFLICT DO NOTHING;

-- Storage RLS
DO $$
BEGIN
  -- files bucket policies
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'files_bucket_select' AND tablename = 'objects') THEN
    CREATE POLICY "files_bucket_select" ON storage.objects FOR SELECT USING (bucket_id IN ('files', 'avatars') AND auth.uid() IS NOT NULL);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'files_bucket_insert' AND tablename = 'objects') THEN
    CREATE POLICY "files_bucket_insert" ON storage.objects FOR INSERT WITH CHECK (bucket_id IN ('files', 'avatars') AND auth.uid() IS NOT NULL);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'files_bucket_update' AND tablename = 'objects') THEN
    CREATE POLICY "files_bucket_update" ON storage.objects FOR UPDATE USING (bucket_id IN ('files', 'avatars') AND auth.uid() IS NOT NULL);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'files_bucket_delete' AND tablename = 'objects') THEN
    CREATE POLICY "files_bucket_delete" ON storage.objects FOR DELETE USING (bucket_id IN ('files', 'avatars') AND auth.uid() IS NOT NULL);
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL; -- Ignore if storage schema not available
END $$;

-- ============================================================
-- INDEXES for performance
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_organization_members_profile_id ON public.organization_members(profile_id);
CREATE INDEX IF NOT EXISTS idx_organization_members_org_id ON public.organization_members(organization_id);
CREATE INDEX IF NOT EXISTS idx_workspaces_org_id ON public.workspaces(organization_id);
CREATE INDEX IF NOT EXISTS idx_projects_workspace_id ON public.projects(workspace_id);
CREATE INDEX IF NOT EXISTS idx_tasks_project_id ON public.tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_tasks_assignee_id ON public.tasks(assignee_id);
CREATE INDEX IF NOT EXISTS idx_channels_workspace_id ON public.channels(workspace_id);
CREATE INDEX IF NOT EXISTS idx_messages_channel_id ON public.messages(channel_id);
CREATE INDEX IF NOT EXISTS idx_messages_created_at ON public.messages(created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_workspace_id ON public.notifications(workspace_id);
CREATE INDEX IF NOT EXISTS idx_files_workspace_id ON public.files(workspace_id);
CREATE INDEX IF NOT EXISTS idx_calendar_events_workspace_id ON public.calendar_events(workspace_id);
CREATE INDEX IF NOT EXISTS idx_activity_logs_workspace_id ON public.activity_logs(workspace_id);
CREATE INDEX IF NOT EXISTS idx_ai_conversations_user_id ON public.ai_conversations(user_id);
CREATE INDEX IF NOT EXISTS idx_ai_messages_conversation_id ON public.ai_messages(conversation_id);

-- ============================================================
-- updated_at triggers
-- ============================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['profiles','organizations','workspaces','workspace_settings','projects','tasks','task_comments','channels','messages','folders','files','calendar_events','ai_conversations','ai_messages','sop_documents']
  LOOP
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = t AND column_name = 'updated_at' AND table_schema = 'public') THEN
      EXECUTE format('DROP TRIGGER IF EXISTS set_updated_at_%s ON public.%I', t, t);
      EXECUTE format('CREATE TRIGGER set_updated_at_%s BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()', t, t);
    END IF;
  END LOOP;
END $$;

SELECT 'OneHive Production Migration Complete!' as status,
       (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE') as total_tables;
