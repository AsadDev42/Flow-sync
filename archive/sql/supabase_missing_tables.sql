-- Migration: Create missing tables that may not exist in the live database
-- Run this in your Supabase SQL Editor to fix "table not found" errors

-- Enable UUID extension (safe to run again)
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Channels
CREATE TABLE IF NOT EXISTS public.channels (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  is_private BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Channel Members
CREATE TABLE IF NOT EXISTS public.channel_members (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  channel_id UUID REFERENCES public.channels(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(channel_id, user_id)
);

-- Messages
CREATE TABLE IF NOT EXISTS public.messages (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  channel_id UUID REFERENCES public.channels(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  content TEXT,
  file_url TEXT,
  file_name TEXT,
  message_type TEXT DEFAULT 'text',
  parent_id UUID REFERENCES public.messages(id) ON DELETE CASCADE,
  is_pinned BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Message Reactions
CREATE TABLE IF NOT EXISTS public.message_reactions (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  message_id UUID REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(message_id, user_id, emoji)
);

-- Message Bookmarks
CREATE TABLE IF NOT EXISTS public.message_bookmarks (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  message_id UUID REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(message_id, user_id)
);

-- Folders
CREATE TABLE IF NOT EXISTS public.folders (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES public.folders(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Files
CREATE TABLE IF NOT EXISTS public.files (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  folder_id UUID REFERENCES public.folders(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  file_url TEXT NOT NULL,
  size_bytes BIGINT,
  file_type TEXT,
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT,
  type TEXT,
  is_read BOOLEAN DEFAULT false,
  link TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Calendar Events
CREATE TABLE IF NOT EXISTS public.calendar_events (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  start_time TIMESTAMP WITH TIME ZONE NOT NULL,
  end_time TIMESTAMP WITH TIME ZONE NOT NULL,
  event_type TEXT DEFAULT 'Meeting',
  meeting_link TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Kanban Columns
CREATE TABLE IF NOT EXISTS public.kanban_columns (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  position INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Subtasks
CREATE TABLE IF NOT EXISTS public.subtasks (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  task_id UUID REFERENCES public.tasks(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  completed BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Task Comments
CREATE TABLE IF NOT EXISTS public.task_comments (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  task_id UUID REFERENCES public.tasks(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Task Attachments
CREATE TABLE IF NOT EXISTS public.task_attachments (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  task_id UUID REFERENCES public.tasks(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  file_url TEXT NOT NULL,
  file_name TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Workspace Settings
CREATE TABLE IF NOT EXISTS public.workspace_settings (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE UNIQUE,
  settings JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Appearance Settings
CREATE TABLE IF NOT EXISTS public.appearance_settings (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  settings JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(workspace_id, user_id)
);

-- SOP Documents
CREATE TABLE IF NOT EXISTS public.sop_documents (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT,
  category TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Integrations
CREATE TABLE IF NOT EXISTS public.integrations (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  access_token TEXT,
  refresh_token TEXT,
  settings JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(workspace_id, provider)
);

-- Screen Recordings
CREATE TABLE IF NOT EXISTS public.screen_recordings (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  file_url TEXT NOT NULL,
  duration_seconds INTEGER,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- AI Conversations
CREATE TABLE IF NOT EXISTS public.ai_conversations (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- AI Messages
CREATE TABLE IF NOT EXISTS public.ai_messages (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  conversation_id UUID REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Security Logs
CREATE TABLE IF NOT EXISTS public.security_logs (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  ip_address TEXT,
  device_info TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Login History
CREATE TABLE IF NOT EXISTS public.login_history (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  ip_address TEXT,
  device_info TEXT,
  browser TEXT,
  login_time TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Time Entries
CREATE TABLE IF NOT EXISTS public.time_entries (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  task_id UUID REFERENCES public.tasks(id) ON DELETE CASCADE,
  start_time TIMESTAMP WITH TIME ZONE NOT NULL,
  end_time TIMESTAMP WITH TIME ZONE,
  duration_seconds INTEGER,
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Activity Logs
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  details JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Project Members
CREATE TABLE IF NOT EXISTS public.project_members (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(project_id, user_id)
);

-- Workspace Invites
CREATE TABLE IF NOT EXISTS public.workspace_invites (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'Member',
  status TEXT NOT NULL DEFAULT 'Pending',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(workspace_id, email)
);

-- Roles
CREATE TABLE IF NOT EXISTS public.roles (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  permissions JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Enable RLS on all new tables
ALTER TABLE public.channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channel_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kanban_columns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subtasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appearance_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sop_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.screen_recordings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.time_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;

-- RLS Policies for Channels
DROP POLICY IF EXISTS "Workspace members can view channels" ON public.channels;
DROP POLICY IF EXISTS "Workspace members can insert channels" ON public.channels;
DROP POLICY IF EXISTS "Workspace members can delete channels" ON public.channels;

CREATE POLICY "Workspace members can view channels" ON public.channels FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = channels.workspace_id AND user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = channels.workspace_id AND om.user_id = auth.uid())
);
CREATE POLICY "Workspace members can insert channels" ON public.channels FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = channels.workspace_id AND user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = channels.workspace_id AND om.user_id = auth.uid())
);
CREATE POLICY "Workspace members can delete channels" ON public.channels FOR DELETE USING (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = channels.workspace_id AND user_id = auth.uid())
);

-- RLS Policies for Messages
DROP POLICY IF EXISTS "Channel members can view messages" ON public.messages;
DROP POLICY IF EXISTS "Channel members can insert messages" ON public.messages;
DROP POLICY IF EXISTS "Users can delete own messages" ON public.messages;

CREATE POLICY "Channel members can view messages" ON public.messages FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM public.channels c
    JOIN public.workspace_members wm ON wm.workspace_id = c.workspace_id
    WHERE c.id = messages.channel_id AND wm.user_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1 FROM public.channels c
    JOIN public.workspaces w ON w.id = c.workspace_id
    JOIN public.organization_members om ON om.organization_id = w.organization_id
    WHERE c.id = messages.channel_id AND om.user_id = auth.uid()
  )
);
CREATE POLICY "Channel members can insert messages" ON public.messages FOR INSERT WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.channels c
    JOIN public.workspace_members wm ON wm.workspace_id = c.workspace_id
    WHERE c.id = messages.channel_id AND wm.user_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1 FROM public.channels c
    JOIN public.workspaces w ON w.id = c.workspace_id
    JOIN public.organization_members om ON om.organization_id = w.organization_id
    WHERE c.id = messages.channel_id AND om.user_id = auth.uid()
  )
);
CREATE POLICY "Users can delete own messages" ON public.messages FOR DELETE USING (user_id = auth.uid());
CREATE POLICY "Users can update own messages" ON public.messages FOR UPDATE USING (user_id = auth.uid());

-- RLS Policies for Folders
DROP POLICY IF EXISTS "Workspace members can manage folders" ON public.folders;
CREATE POLICY "Workspace members can manage folders" ON public.folders FOR ALL USING (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = folders.workspace_id AND user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = folders.workspace_id AND om.user_id = auth.uid())
);

-- RLS Policies for Files
DROP POLICY IF EXISTS "Workspace members can manage files" ON public.files;
CREATE POLICY "Workspace members can manage files" ON public.files FOR ALL USING (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = files.workspace_id AND user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = files.workspace_id AND om.user_id = auth.uid())
);

-- RLS Policies for Notifications
DROP POLICY IF EXISTS "Users can view own notifications" ON public.notifications;
DROP POLICY IF EXISTS "System can insert notifications" ON public.notifications;
CREATE POLICY "Users can view own notifications" ON public.notifications FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "System can insert notifications" ON public.notifications FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Users can update own notifications" ON public.notifications FOR UPDATE USING (user_id = auth.uid());

-- RLS Policies for Calendar Events
DROP POLICY IF EXISTS "Workspace members can manage calendar events" ON public.calendar_events;
CREATE POLICY "Workspace members can manage calendar events" ON public.calendar_events FOR ALL USING (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = calendar_events.workspace_id AND user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = calendar_events.workspace_id AND om.user_id = auth.uid())
);

-- RLS Policies for Kanban Columns
DROP POLICY IF EXISTS "Workspace members can manage kanban columns" ON public.kanban_columns;
CREATE POLICY "Workspace members can manage kanban columns" ON public.kanban_columns FOR ALL USING (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = kanban_columns.workspace_id AND user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = kanban_columns.workspace_id AND om.user_id = auth.uid())
);

-- RLS Policies for Subtasks
DROP POLICY IF EXISTS "Workspace members can manage subtasks" ON public.subtasks;
CREATE POLICY "Workspace members can manage subtasks" ON public.subtasks FOR ALL USING (
  EXISTS (
    SELECT 1 FROM public.tasks t
    JOIN public.workspace_members wm ON wm.workspace_id = t.workspace_id
    WHERE t.id = subtasks.task_id AND wm.user_id = auth.uid()
  )
);

-- RLS Policies for Task Comments
DROP POLICY IF EXISTS "Workspace members can manage task comments" ON public.task_comments;
CREATE POLICY "Workspace members can manage task comments" ON public.task_comments FOR ALL USING (
  EXISTS (
    SELECT 1 FROM public.tasks t
    JOIN public.workspace_members wm ON wm.workspace_id = t.workspace_id
    WHERE t.id = task_comments.task_id AND wm.user_id = auth.uid()
  )
);

-- RLS Policies for Task Attachments
DROP POLICY IF EXISTS "Workspace members can manage task attachments" ON public.task_attachments;
CREATE POLICY "Workspace members can manage task attachments" ON public.task_attachments FOR ALL USING (
  EXISTS (
    SELECT 1 FROM public.tasks t
    JOIN public.workspace_members wm ON wm.workspace_id = t.workspace_id
    WHERE t.id = task_attachments.task_id AND wm.user_id = auth.uid()
  )
);

-- RLS Policies for Workspace Settings
DROP POLICY IF EXISTS "Workspace members can manage workspace settings" ON public.workspace_settings;
CREATE POLICY "Workspace members can manage workspace settings" ON public.workspace_settings FOR ALL USING (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = workspace_settings.workspace_id AND user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = workspace_settings.workspace_id AND om.user_id = auth.uid())
);

-- RLS Policies for Appearance Settings
DROP POLICY IF EXISTS "Users can manage own appearance settings" ON public.appearance_settings;
CREATE POLICY "Users can manage own appearance settings" ON public.appearance_settings FOR ALL USING (user_id = auth.uid());

-- RLS Policies for SOP Documents
DROP POLICY IF EXISTS "Workspace members can view sop documents" ON public.sop_documents;
DROP POLICY IF EXISTS "Workspace admins can manage sop documents" ON public.sop_documents;
CREATE POLICY "Workspace members can view sop documents" ON public.sop_documents FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = sop_documents.workspace_id AND user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = sop_documents.workspace_id AND om.user_id = auth.uid())
);
CREATE POLICY "Workspace admins can manage sop documents" ON public.sop_documents FOR ALL USING (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = sop_documents.workspace_id AND user_id = auth.uid() AND role IN ('Admin', 'Owner', 'Super Admin'))
  OR created_by = auth.uid()
);

-- RLS Policies for Integrations
DROP POLICY IF EXISTS "Workspace members can manage integrations" ON public.integrations;
CREATE POLICY "Workspace members can manage integrations" ON public.integrations FOR ALL USING (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = integrations.workspace_id AND user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = integrations.workspace_id AND om.user_id = auth.uid())
);

-- RLS Policies for Screen Recordings
DROP POLICY IF EXISTS "Workspace members can manage screen recordings" ON public.screen_recordings;
CREATE POLICY "Workspace members can manage screen recordings" ON public.screen_recordings FOR ALL USING (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = screen_recordings.workspace_id AND user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = screen_recordings.workspace_id AND om.user_id = auth.uid())
);

-- RLS Policies for AI Conversations
DROP POLICY IF EXISTS "Users can manage own ai conversations" ON public.ai_conversations;
CREATE POLICY "Users can manage own ai conversations" ON public.ai_conversations FOR ALL USING (user_id = auth.uid());

-- RLS Policies for AI Messages
DROP POLICY IF EXISTS "Users can manage own ai messages" ON public.ai_messages;
CREATE POLICY "Users can manage own ai messages" ON public.ai_messages FOR ALL USING (
  EXISTS (SELECT 1 FROM public.ai_conversations WHERE id = ai_messages.conversation_id AND user_id = auth.uid())
);

-- RLS Policies for Project Members
DROP POLICY IF EXISTS "Workspace members can view project members" ON public.project_members;
DROP POLICY IF EXISTS "Workspace members can manage project members" ON public.project_members;
CREATE POLICY "Workspace members can view project members" ON public.project_members FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM public.projects p
    JOIN public.workspace_members wm ON wm.workspace_id = p.workspace_id
    WHERE p.id = project_members.project_id AND wm.user_id = auth.uid()
  )
);
CREATE POLICY "Workspace members can manage project members" ON public.project_members FOR ALL USING (
  EXISTS (
    SELECT 1 FROM public.projects p
    JOIN public.workspace_members wm ON wm.workspace_id = p.workspace_id
    WHERE p.id = project_members.project_id AND wm.user_id = auth.uid()
  )
);

-- RLS Policies for Channel Members
DROP POLICY IF EXISTS "Workspace members can manage channel members" ON public.channel_members;
CREATE POLICY "Workspace members can manage channel members" ON public.channel_members FOR ALL USING (
  user_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.channels c
    JOIN public.workspace_members wm ON wm.workspace_id = c.workspace_id
    WHERE c.id = channel_members.channel_id AND wm.user_id = auth.uid()
  )
);

-- RLS Policies for Message Reactions
DROP POLICY IF EXISTS "Channel members can manage message reactions" ON public.message_reactions;
CREATE POLICY "Channel members can manage message reactions" ON public.message_reactions FOR ALL USING (
  user_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.messages m
    JOIN public.channels c ON c.id = m.channel_id
    JOIN public.workspace_members wm ON wm.workspace_id = c.workspace_id
    WHERE m.id = message_reactions.message_id AND wm.user_id = auth.uid()
  )
);

-- RLS for Security Logs
DROP POLICY IF EXISTS "Users can view own security logs" ON public.security_logs;
CREATE POLICY "Users can view own security logs" ON public.security_logs FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "System can insert security logs" ON public.security_logs FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- RLS for Login History
DROP POLICY IF EXISTS "Users can view own login history" ON public.login_history;
CREATE POLICY "Users can view own login history" ON public.login_history FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "System can insert login history" ON public.login_history FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- RLS for Time Entries
DROP POLICY IF EXISTS "Workspace members can manage time entries" ON public.time_entries;
CREATE POLICY "Workspace members can manage time entries" ON public.time_entries FOR ALL USING (
  user_id = auth.uid()
  OR EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = time_entries.workspace_id AND user_id = auth.uid() AND role IN ('Admin', 'Owner', 'Super Admin'))
);

-- RLS for Activity Logs
DROP POLICY IF EXISTS "Workspace members can view activity logs" ON public.activity_logs;
CREATE POLICY "Workspace members can view activity logs" ON public.activity_logs FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = activity_logs.workspace_id AND user_id = auth.uid())
);
CREATE POLICY "System can insert activity logs" ON public.activity_logs FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- RLS for Workspace Invites
DROP POLICY IF EXISTS "Workspace admins can manage invites" ON public.workspace_invites;
CREATE POLICY "Workspace admins can manage invites" ON public.workspace_invites FOR ALL USING (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = workspace_invites.workspace_id AND user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = workspace_invites.workspace_id AND om.user_id = auth.uid())
);

-- RLS for Roles
DROP POLICY IF EXISTS "Workspace members can view roles" ON public.roles;
DROP POLICY IF EXISTS "Workspace admins can manage roles" ON public.roles;
CREATE POLICY "Workspace members can view roles" ON public.roles FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = roles.workspace_id AND user_id = auth.uid())
);
CREATE POLICY "Workspace admins can manage roles" ON public.roles FOR ALL USING (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = roles.workspace_id AND user_id = auth.uid() AND role IN ('Admin', 'Owner', 'Super Admin'))
);
