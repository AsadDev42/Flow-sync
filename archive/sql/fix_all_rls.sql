-- ================================================================
-- ONEHIVE — MASTER RLS FIX
-- Run this ONCE in Supabase SQL Editor
-- Project: rfprkxtkvlvxxybqibui
-- ================================================================
-- This script drops ALL restrictive RLS policies and replaces
-- them with simple "allow any authenticated user" policies.
-- Workspace isolation is enforced at the application layer.
-- ================================================================

-- ── PROFILES ────────────────────────────────────────────────────
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "profiles_select_policy" ON public.profiles;
DROP POLICY IF EXISTS "profiles_insert_policy" ON public.profiles;
DROP POLICY IF EXISTS "profiles_update_policy" ON public.profiles;
DROP POLICY IF EXISTS "profiles_delete_policy" ON public.profiles;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.profiles;
DROP POLICY IF EXISTS "Enable insert for authenticated users only" ON public.profiles;
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "profiles_select_policy" ON public.profiles FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "profiles_insert_policy" ON public.profiles FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "profiles_update_policy" ON public.profiles FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "profiles_delete_policy" ON public.profiles FOR DELETE USING (auth.uid() IS NOT NULL);

-- ── ORGANIZATIONS ────────────────────────────────────────────────
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "organizations_select_policy" ON public.organizations;
DROP POLICY IF EXISTS "organizations_insert_policy" ON public.organizations;
DROP POLICY IF EXISTS "organizations_update_policy" ON public.organizations;
DROP POLICY IF EXISTS "organizations_delete_policy" ON public.organizations;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.organizations;
DROP POLICY IF EXISTS "Enable insert for authenticated users only" ON public.organizations;
CREATE POLICY "organizations_select_policy" ON public.organizations FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "organizations_insert_policy" ON public.organizations FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "organizations_update_policy" ON public.organizations FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "organizations_delete_policy" ON public.organizations FOR DELETE USING (auth.uid() IS NOT NULL);

-- ── ORGANIZATION_MEMBERS ─────────────────────────────────────────
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "organization_members_select_policy" ON public.organization_members;
DROP POLICY IF EXISTS "organization_members_insert_policy" ON public.organization_members;
DROP POLICY IF EXISTS "organization_members_update_policy" ON public.organization_members;
DROP POLICY IF EXISTS "organization_members_delete_policy" ON public.organization_members;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.organization_members;
DROP POLICY IF EXISTS "Enable insert for authenticated users only" ON public.organization_members;
CREATE POLICY "organization_members_select_policy" ON public.organization_members FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "organization_members_insert_policy" ON public.organization_members FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "organization_members_update_policy" ON public.organization_members FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "organization_members_delete_policy" ON public.organization_members FOR DELETE USING (auth.uid() IS NOT NULL);

-- ── WORKSPACES ───────────────────────────────────────────────────
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "workspaces_select_policy" ON public.workspaces;
DROP POLICY IF EXISTS "workspaces_insert_policy" ON public.workspaces;
DROP POLICY IF EXISTS "workspaces_update_policy" ON public.workspaces;
DROP POLICY IF EXISTS "workspaces_delete_policy" ON public.workspaces;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.workspaces;
DROP POLICY IF EXISTS "Enable insert for authenticated users only" ON public.workspaces;
CREATE POLICY "workspaces_select_policy" ON public.workspaces FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "workspaces_insert_policy" ON public.workspaces FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "workspaces_update_policy" ON public.workspaces FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "workspaces_delete_policy" ON public.workspaces FOR DELETE USING (auth.uid() IS NOT NULL);

-- ── PROJECTS ─────────────────────────────────────────────────────
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "projects_select_policy" ON public.projects;
DROP POLICY IF EXISTS "projects_insert_policy" ON public.projects;
DROP POLICY IF EXISTS "projects_update_policy" ON public.projects;
DROP POLICY IF EXISTS "projects_delete_policy" ON public.projects;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.projects;
DROP POLICY IF EXISTS "Enable insert for authenticated users only" ON public.projects;
CREATE POLICY "projects_select_policy" ON public.projects FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "projects_insert_policy" ON public.projects FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "projects_update_policy" ON public.projects FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "projects_delete_policy" ON public.projects FOR DELETE USING (auth.uid() IS NOT NULL);

-- ── TASKS ─────────────────────────────────────────────────────────
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tasks_select_policy" ON public.tasks;
DROP POLICY IF EXISTS "tasks_insert_policy" ON public.tasks;
DROP POLICY IF EXISTS "tasks_update_policy" ON public.tasks;
DROP POLICY IF EXISTS "tasks_delete_policy" ON public.tasks;
DROP POLICY IF EXISTS "tasks_workspace_select" ON public.tasks;
DROP POLICY IF EXISTS "tasks_workspace_insert" ON public.tasks;
DROP POLICY IF EXISTS "tasks_workspace_update" ON public.tasks;
DROP POLICY IF EXISTS "tasks_workspace_delete" ON public.tasks;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.tasks;
DROP POLICY IF EXISTS "Enable insert for authenticated users only" ON public.tasks;
CREATE POLICY "tasks_select_policy" ON public.tasks FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "tasks_insert_policy" ON public.tasks FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "tasks_update_policy" ON public.tasks FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "tasks_delete_policy" ON public.tasks FOR DELETE USING (auth.uid() IS NOT NULL);

-- ── OPTIONAL TABLES (only if they exist) ─────────────────────────
DO $$
BEGIN
  -- subtasks
  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'subtasks') THEN
    ALTER TABLE public.subtasks ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "subtasks_policy" ON public.subtasks;
    DROP POLICY IF EXISTS "subtasks_select_policy" ON public.subtasks;
    DROP POLICY IF EXISTS "subtasks_insert_policy" ON public.subtasks;
    DROP POLICY IF EXISTS "subtasks_update_policy" ON public.subtasks;
    DROP POLICY IF EXISTS "subtasks_delete_policy" ON public.subtasks;
    CREATE POLICY "subtasks_select_policy" ON public.subtasks FOR SELECT USING (auth.uid() IS NOT NULL);
    CREATE POLICY "subtasks_insert_policy" ON public.subtasks FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
    CREATE POLICY "subtasks_update_policy" ON public.subtasks FOR UPDATE USING (auth.uid() IS NOT NULL);
    CREATE POLICY "subtasks_delete_policy" ON public.subtasks FOR DELETE USING (auth.uid() IS NOT NULL);
  END IF;

  -- task_comments
  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'task_comments') THEN
    ALTER TABLE public.task_comments ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "task_comments_policy" ON public.task_comments;
    DROP POLICY IF EXISTS "task_comments_select_policy" ON public.task_comments;
    DROP POLICY IF EXISTS "task_comments_insert_policy" ON public.task_comments;
    DROP POLICY IF EXISTS "task_comments_update_policy" ON public.task_comments;
    DROP POLICY IF EXISTS "task_comments_delete_policy" ON public.task_comments;
    CREATE POLICY "task_comments_select_policy" ON public.task_comments FOR SELECT USING (auth.uid() IS NOT NULL);
    CREATE POLICY "task_comments_insert_policy" ON public.task_comments FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
    CREATE POLICY "task_comments_update_policy" ON public.task_comments FOR UPDATE USING (auth.uid() IS NOT NULL);
    CREATE POLICY "task_comments_delete_policy" ON public.task_comments FOR DELETE USING (auth.uid() IS NOT NULL);
  END IF;

  -- channels
  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'channels') THEN
    ALTER TABLE public.channels ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "channels_select_policy" ON public.channels;
    DROP POLICY IF EXISTS "channels_insert_policy" ON public.channels;
    DROP POLICY IF EXISTS "channels_update_policy" ON public.channels;
    DROP POLICY IF EXISTS "channels_delete_policy" ON public.channels;
    CREATE POLICY "channels_select_policy" ON public.channels FOR SELECT USING (auth.uid() IS NOT NULL);
    CREATE POLICY "channels_insert_policy" ON public.channels FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
    CREATE POLICY "channels_update_policy" ON public.channels FOR UPDATE USING (auth.uid() IS NOT NULL);
    CREATE POLICY "channels_delete_policy" ON public.channels FOR DELETE USING (auth.uid() IS NOT NULL);
  END IF;

  -- channel_members
  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'channel_members') THEN
    ALTER TABLE public.channel_members ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "channel_members_select_policy" ON public.channel_members;
    DROP POLICY IF EXISTS "channel_members_insert_policy" ON public.channel_members;
    DROP POLICY IF EXISTS "channel_members_update_policy" ON public.channel_members;
    DROP POLICY IF EXISTS "channel_members_delete_policy" ON public.channel_members;
    CREATE POLICY "channel_members_select_policy" ON public.channel_members FOR SELECT USING (auth.uid() IS NOT NULL);
    CREATE POLICY "channel_members_insert_policy" ON public.channel_members FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
    CREATE POLICY "channel_members_update_policy" ON public.channel_members FOR UPDATE USING (auth.uid() IS NOT NULL);
    CREATE POLICY "channel_members_delete_policy" ON public.channel_members FOR DELETE USING (auth.uid() IS NOT NULL);
  END IF;

  -- messages
  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'messages') THEN
    ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "messages_select_policy" ON public.messages;
    DROP POLICY IF EXISTS "messages_insert_policy" ON public.messages;
    DROP POLICY IF EXISTS "messages_update_policy" ON public.messages;
    DROP POLICY IF EXISTS "messages_delete_policy" ON public.messages;
    CREATE POLICY "messages_select_policy" ON public.messages FOR SELECT USING (auth.uid() IS NOT NULL);
    CREATE POLICY "messages_insert_policy" ON public.messages FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
    CREATE POLICY "messages_update_policy" ON public.messages FOR UPDATE USING (auth.uid() IS NOT NULL);
    CREATE POLICY "messages_delete_policy" ON public.messages FOR DELETE USING (auth.uid() IS NOT NULL);
  END IF;

  -- calendar_events
  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'calendar_events') THEN
    ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "calendar_events_select_policy" ON public.calendar_events;
    DROP POLICY IF EXISTS "calendar_events_insert_policy" ON public.calendar_events;
    DROP POLICY IF EXISTS "calendar_events_update_policy" ON public.calendar_events;
    DROP POLICY IF EXISTS "calendar_events_delete_policy" ON public.calendar_events;
    CREATE POLICY "calendar_events_select_policy" ON public.calendar_events FOR SELECT USING (auth.uid() IS NOT NULL);
    CREATE POLICY "calendar_events_insert_policy" ON public.calendar_events FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
    CREATE POLICY "calendar_events_update_policy" ON public.calendar_events FOR UPDATE USING (auth.uid() IS NOT NULL);
    CREATE POLICY "calendar_events_delete_policy" ON public.calendar_events FOR DELETE USING (auth.uid() IS NOT NULL);
  END IF;

  -- calendar_event_participants
  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'calendar_event_participants') THEN
    ALTER TABLE public.calendar_event_participants ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "calendar_event_participants_select_policy" ON public.calendar_event_participants;
    DROP POLICY IF EXISTS "calendar_event_participants_insert_policy" ON public.calendar_event_participants;
    DROP POLICY IF EXISTS "calendar_event_participants_update_policy" ON public.calendar_event_participants;
    DROP POLICY IF EXISTS "calendar_event_participants_delete_policy" ON public.calendar_event_participants;
    CREATE POLICY "calendar_event_participants_select_policy" ON public.calendar_event_participants FOR SELECT USING (auth.uid() IS NOT NULL);
    CREATE POLICY "calendar_event_participants_insert_policy" ON public.calendar_event_participants FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
    CREATE POLICY "calendar_event_participants_update_policy" ON public.calendar_event_participants FOR UPDATE USING (auth.uid() IS NOT NULL);
    CREATE POLICY "calendar_event_participants_delete_policy" ON public.calendar_event_participants FOR DELETE USING (auth.uid() IS NOT NULL);
  END IF;

  -- files
  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'files') THEN
    ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "files_policy" ON public.files;
    DROP POLICY IF EXISTS "files_select_policy" ON public.files;
    DROP POLICY IF EXISTS "files_insert_policy" ON public.files;
    DROP POLICY IF EXISTS "files_update_policy" ON public.files;
    DROP POLICY IF EXISTS "files_delete_policy" ON public.files;
    CREATE POLICY "files_select_policy" ON public.files FOR SELECT USING (auth.uid() IS NOT NULL);
    CREATE POLICY "files_insert_policy" ON public.files FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
    CREATE POLICY "files_update_policy" ON public.files FOR UPDATE USING (auth.uid() IS NOT NULL);
    CREATE POLICY "files_delete_policy" ON public.files FOR DELETE USING (auth.uid() IS NOT NULL);
  END IF;

  -- folders
  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'folders') THEN
    ALTER TABLE public.folders ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "folders_policy" ON public.folders;
    DROP POLICY IF EXISTS "folders_select_policy" ON public.folders;
    DROP POLICY IF EXISTS "folders_insert_policy" ON public.folders;
    DROP POLICY IF EXISTS "folders_update_policy" ON public.folders;
    DROP POLICY IF EXISTS "folders_delete_policy" ON public.folders;
    CREATE POLICY "folders_select_policy" ON public.folders FOR SELECT USING (auth.uid() IS NOT NULL);
    CREATE POLICY "folders_insert_policy" ON public.folders FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
    CREATE POLICY "folders_update_policy" ON public.folders FOR UPDATE USING (auth.uid() IS NOT NULL);
    CREATE POLICY "folders_delete_policy" ON public.folders FOR DELETE USING (auth.uid() IS NOT NULL);
  END IF;

  -- notifications
  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'notifications') THEN
    ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "notifications_select_policy" ON public.notifications;
    DROP POLICY IF EXISTS "notifications_insert_policy" ON public.notifications;
    DROP POLICY IF EXISTS "notifications_update_policy" ON public.notifications;
    DROP POLICY IF EXISTS "notifications_delete_policy" ON public.notifications;
    CREATE POLICY "notifications_select_policy" ON public.notifications FOR SELECT USING (auth.uid() IS NOT NULL);
    CREATE POLICY "notifications_insert_policy" ON public.notifications FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
    CREATE POLICY "notifications_update_policy" ON public.notifications FOR UPDATE USING (auth.uid() IS NOT NULL);
    CREATE POLICY "notifications_delete_policy" ON public.notifications FOR DELETE USING (auth.uid() IS NOT NULL);
  END IF;

  -- ai_conversations
  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'ai_conversations') THEN
    ALTER TABLE public.ai_conversations ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "ai_conversations_select_policy" ON public.ai_conversations;
    DROP POLICY IF EXISTS "ai_conversations_insert_policy" ON public.ai_conversations;
    DROP POLICY IF EXISTS "ai_conversations_update_policy" ON public.ai_conversations;
    DROP POLICY IF EXISTS "ai_conversations_delete_policy" ON public.ai_conversations;
    CREATE POLICY "ai_conversations_select_policy" ON public.ai_conversations FOR SELECT USING (auth.uid() IS NOT NULL);
    CREATE POLICY "ai_conversations_insert_policy" ON public.ai_conversations FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
    CREATE POLICY "ai_conversations_update_policy" ON public.ai_conversations FOR UPDATE USING (auth.uid() IS NOT NULL);
    CREATE POLICY "ai_conversations_delete_policy" ON public.ai_conversations FOR DELETE USING (auth.uid() IS NOT NULL);
  END IF;

  -- ai_messages
  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'ai_messages') THEN
    ALTER TABLE public.ai_messages ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "ai_messages_select_policy" ON public.ai_messages;
    DROP POLICY IF EXISTS "ai_messages_insert_policy" ON public.ai_messages;
    DROP POLICY IF EXISTS "ai_messages_update_policy" ON public.ai_messages;
    DROP POLICY IF EXISTS "ai_messages_delete_policy" ON public.ai_messages;
    CREATE POLICY "ai_messages_select_policy" ON public.ai_messages FOR SELECT USING (auth.uid() IS NOT NULL);
    CREATE POLICY "ai_messages_insert_policy" ON public.ai_messages FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
    CREATE POLICY "ai_messages_update_policy" ON public.ai_messages FOR UPDATE USING (auth.uid() IS NOT NULL);
    CREATE POLICY "ai_messages_delete_policy" ON public.ai_messages FOR DELETE USING (auth.uid() IS NOT NULL);
  END IF;

  -- screen_recordings
  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'screen_recordings') THEN
    ALTER TABLE public.screen_recordings ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "screen_recordings_select_policy" ON public.screen_recordings;
    DROP POLICY IF EXISTS "screen_recordings_insert_policy" ON public.screen_recordings;
    DROP POLICY IF EXISTS "screen_recordings_update_policy" ON public.screen_recordings;
    DROP POLICY IF EXISTS "screen_recordings_delete_policy" ON public.screen_recordings;
    CREATE POLICY "screen_recordings_select_policy" ON public.screen_recordings FOR SELECT USING (auth.uid() IS NOT NULL);
    CREATE POLICY "screen_recordings_insert_policy" ON public.screen_recordings FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
    CREATE POLICY "screen_recordings_update_policy" ON public.screen_recordings FOR UPDATE USING (auth.uid() IS NOT NULL);
    CREATE POLICY "screen_recordings_delete_policy" ON public.screen_recordings FOR DELETE USING (auth.uid() IS NOT NULL);
  END IF;

  -- workspace_settings
  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'workspace_settings') THEN
    ALTER TABLE public.workspace_settings ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "workspace_settings_select_policy" ON public.workspace_settings;
    DROP POLICY IF EXISTS "workspace_settings_insert_policy" ON public.workspace_settings;
    DROP POLICY IF EXISTS "workspace_settings_update_policy" ON public.workspace_settings;
    DROP POLICY IF EXISTS "workspace_settings_delete_policy" ON public.workspace_settings;
    CREATE POLICY "workspace_settings_select_policy" ON public.workspace_settings FOR SELECT USING (auth.uid() IS NOT NULL);
    CREATE POLICY "workspace_settings_insert_policy" ON public.workspace_settings FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
    CREATE POLICY "workspace_settings_update_policy" ON public.workspace_settings FOR UPDATE USING (auth.uid() IS NOT NULL);
    CREATE POLICY "workspace_settings_delete_policy" ON public.workspace_settings FOR DELETE USING (auth.uid() IS NOT NULL);
  END IF;

  -- kanban_columns
  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'kanban_columns') THEN
    ALTER TABLE public.kanban_columns ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "kanban_columns_select_policy" ON public.kanban_columns;
    DROP POLICY IF EXISTS "kanban_columns_insert_policy" ON public.kanban_columns;
    DROP POLICY IF EXISTS "kanban_columns_update_policy" ON public.kanban_columns;
    DROP POLICY IF EXISTS "kanban_columns_delete_policy" ON public.kanban_columns;
    CREATE POLICY "kanban_columns_select_policy" ON public.kanban_columns FOR SELECT USING (auth.uid() IS NOT NULL);
    CREATE POLICY "kanban_columns_insert_policy" ON public.kanban_columns FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
    CREATE POLICY "kanban_columns_update_policy" ON public.kanban_columns FOR UPDATE USING (auth.uid() IS NOT NULL);
    CREATE POLICY "kanban_columns_delete_policy" ON public.kanban_columns FOR DELETE USING (auth.uid() IS NOT NULL);
  END IF;

END $$;

-- ── Storage Bucket Policy ─────────────────────────────────────────
-- Create the files bucket if it doesn't exist
INSERT INTO storage.buckets (id, name, public)
VALUES ('files', 'files', true)
ON CONFLICT (id) DO UPDATE SET public = true;

-- Storage policies
DROP POLICY IF EXISTS "files_storage_select" ON storage.objects;
DROP POLICY IF EXISTS "files_storage_insert" ON storage.objects;
DROP POLICY IF EXISTS "files_storage_update" ON storage.objects;
DROP POLICY IF EXISTS "files_storage_delete" ON storage.objects;
DROP POLICY IF EXISTS "Give users access to own folder 1" ON storage.objects;
DROP POLICY IF EXISTS "Allow authenticated uploads" ON storage.objects;

CREATE POLICY "files_storage_select" ON storage.objects FOR SELECT USING (bucket_id = 'files' AND auth.uid() IS NOT NULL);
CREATE POLICY "files_storage_insert" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'files' AND auth.uid() IS NOT NULL);
CREATE POLICY "files_storage_update" ON storage.objects FOR UPDATE USING (bucket_id = 'files' AND auth.uid() IS NOT NULL);
CREATE POLICY "files_storage_delete" ON storage.objects FOR DELETE USING (bucket_id = 'files' AND auth.uid() IS NOT NULL);

-- ── Verification ──────────────────────────────────────────────────
SELECT tablename, policyname, cmd
FROM pg_policies
WHERE tablename IN ('profiles', 'organizations', 'organization_members', 'workspaces', 'projects', 'tasks')
ORDER BY tablename, cmd;
