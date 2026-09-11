-- ============================================================
-- TASKS RLS FIX — Run this in Supabase SQL Editor
-- Project: rfprkxtkvlvxxybqibui
-- ⚠️  For a full fix covering ALL tables, run fix_all_rls.sql instead.
-- ============================================================

-- Drop ALL existing task policies
DROP POLICY IF EXISTS "tasks_select_policy" ON public.tasks;
DROP POLICY IF EXISTS "tasks_insert_policy" ON public.tasks;
DROP POLICY IF EXISTS "tasks_update_policy" ON public.tasks;
DROP POLICY IF EXISTS "tasks_delete_policy" ON public.tasks;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.tasks;
DROP POLICY IF EXISTS "Enable insert for authenticated users only" ON public.tasks;
DROP POLICY IF EXISTS "Enable update for users based on email" ON public.tasks;
DROP POLICY IF EXISTS "Enable delete for users based on email" ON public.tasks;
DROP POLICY IF EXISTS "tasks_workspace_select" ON public.tasks;
DROP POLICY IF EXISTS "tasks_workspace_insert" ON public.tasks;
DROP POLICY IF EXISTS "tasks_workspace_update" ON public.tasks;
DROP POLICY IF EXISTS "tasks_workspace_delete" ON public.tasks;

-- Make sure RLS is enabled
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

-- Simple policies: allow any authenticated user
-- Workspace isolation is enforced at the application layer via project_id → workspace_id
CREATE POLICY "tasks_select_policy" ON public.tasks
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "tasks_insert_policy" ON public.tasks
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "tasks_update_policy" ON public.tasks
  FOR UPDATE USING (auth.uid() IS NOT NULL);

CREATE POLICY "tasks_delete_policy" ON public.tasks
  FOR DELETE USING (auth.uid() IS NOT NULL);

-- Fix projects table too
DROP POLICY IF EXISTS "projects_select_policy" ON public.projects;
DROP POLICY IF EXISTS "projects_insert_policy" ON public.projects;
DROP POLICY IF EXISTS "projects_update_policy" ON public.projects;
DROP POLICY IF EXISTS "projects_delete_policy" ON public.projects;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.projects;
DROP POLICY IF EXISTS "Enable insert for authenticated users only" ON public.projects;

ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;

CREATE POLICY "projects_select_policy" ON public.projects
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "projects_insert_policy" ON public.projects
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "projects_update_policy" ON public.projects
  FOR UPDATE USING (auth.uid() IS NOT NULL);

CREATE POLICY "projects_delete_policy" ON public.projects
  FOR DELETE USING (auth.uid() IS NOT NULL);

-- Fix channels table too
DO $$
BEGIN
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

  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'subtasks') THEN
    ALTER TABLE public.subtasks ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "subtasks_policy" ON public.subtasks;
    CREATE POLICY "subtasks_policy" ON public.subtasks USING (auth.uid() IS NOT NULL);
  END IF;

  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'task_comments') THEN
    ALTER TABLE public.task_comments ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "task_comments_policy" ON public.task_comments;
    CREATE POLICY "task_comments_policy" ON public.task_comments USING (auth.uid() IS NOT NULL);
  END IF;

  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'folders') THEN
    ALTER TABLE public.folders ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "folders_policy" ON public.folders;
    CREATE POLICY "folders_policy" ON public.folders USING (auth.uid() IS NOT NULL);
  END IF;

  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'files') THEN
    ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "files_policy" ON public.files;
    CREATE POLICY "files_policy" ON public.files USING (auth.uid() IS NOT NULL);
  END IF;
END $$;

-- Verify tasks policies
SELECT schemaname, tablename, policyname, cmd
FROM pg_policies
WHERE tablename IN ('tasks', 'projects', 'channels', 'messages');
