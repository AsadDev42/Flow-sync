-- ============================================================
-- OneHive Full Migration — Run this in Supabase SQL Editor
-- This is safe to re-run (uses IF NOT EXISTS and IF EXISTS)
-- ============================================================

-- 1. Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 2. CHANNELS TABLE
CREATE TABLE IF NOT EXISTS public.channels (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  is_private BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.channels ENABLE ROW LEVEL SECURITY;

-- Drop old policies if they exist
DROP POLICY IF EXISTS "channels_select_policy" ON public.channels;
DROP POLICY IF EXISTS "channels_insert_policy" ON public.channels;
DROP POLICY IF EXISTS "channels_update_policy" ON public.channels;
DROP POLICY IF EXISTS "channels_delete_policy" ON public.channels;
DROP POLICY IF EXISTS "Workspace members can view channels" ON public.channels;
DROP POLICY IF EXISTS "Workspace members can insert channels" ON public.channels;
DROP POLICY IF EXISTS "Workspace members can delete channels" ON public.channels;
DROP POLICY IF EXISTS "Workspace members can update channels" ON public.channels;

-- Simple policies: any authenticated user who belongs to the organization owning the workspace
CREATE POLICY "channels_select_policy" ON public.channels
  FOR SELECT USING (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.organization_members om
      JOIN public.workspaces w ON w.organization_id = om.organization_id
      WHERE w.id = channels.workspace_id
        AND om.user_id = auth.uid()
    )
  );

CREATE POLICY "channels_insert_policy" ON public.channels
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.organization_members om
      JOIN public.workspaces w ON w.organization_id = om.organization_id
      WHERE w.id = channels.workspace_id
        AND om.user_id = auth.uid()
    )
  );

CREATE POLICY "channels_update_policy" ON public.channels
  FOR UPDATE USING (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.organization_members om
      JOIN public.workspaces w ON w.organization_id = om.organization_id
      WHERE w.id = channels.workspace_id
        AND om.user_id = auth.uid()
    )
  );

CREATE POLICY "channels_delete_policy" ON public.channels
  FOR DELETE USING (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.organization_members om
      JOIN public.workspaces w ON w.organization_id = om.organization_id
      WHERE w.id = channels.workspace_id
        AND om.user_id = auth.uid()
    )
  );

-- 3. MESSAGES TABLE
CREATE TABLE IF NOT EXISTS public.messages (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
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

ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "messages_select_policy" ON public.messages;
DROP POLICY IF EXISTS "messages_insert_policy" ON public.messages;
DROP POLICY IF EXISTS "messages_update_policy" ON public.messages;
DROP POLICY IF EXISTS "messages_delete_policy" ON public.messages;
DROP POLICY IF EXISTS "Channel members can view messages" ON public.messages;
DROP POLICY IF EXISTS "Channel members can insert messages" ON public.messages;
DROP POLICY IF EXISTS "Users can delete own messages" ON public.messages;
DROP POLICY IF EXISTS "Users can update own messages" ON public.messages;

CREATE POLICY "messages_select_policy" ON public.messages
  FOR SELECT USING (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.channels c
      JOIN public.workspaces w ON w.id = c.workspace_id
      JOIN public.organization_members om ON om.organization_id = w.organization_id
      WHERE c.id = messages.channel_id AND om.user_id = auth.uid()
    )
  );

CREATE POLICY "messages_insert_policy" ON public.messages
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.channels c
      JOIN public.workspaces w ON w.id = c.workspace_id
      JOIN public.organization_members om ON om.organization_id = w.organization_id
      WHERE c.id = messages.channel_id AND om.user_id = auth.uid()
    )
  );

CREATE POLICY "messages_update_policy" ON public.messages
  FOR UPDATE USING (user_id = auth.uid());

CREATE POLICY "messages_delete_policy" ON public.messages
  FOR DELETE USING (user_id = auth.uid());

-- 4. CHANNEL_MEMBERS TABLE
CREATE TABLE IF NOT EXISTS public.channel_members (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  channel_id UUID REFERENCES public.channels(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(channel_id, user_id)
);

ALTER TABLE public.channel_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "channel_members_policy" ON public.channel_members;

CREATE POLICY "channel_members_policy" ON public.channel_members
  FOR ALL USING (user_id = auth.uid());

-- 5. FIX PROJECTS RLS (use organization_members, not workspace_members)
DROP POLICY IF EXISTS "Workspace members can insert projects" ON public.projects;
DROP POLICY IF EXISTS "Workspace members can view projects" ON public.projects;
DROP POLICY IF EXISTS "Workspace members can update projects" ON public.projects;
DROP POLICY IF EXISTS "Workspace members can delete projects" ON public.projects;
DROP POLICY IF EXISTS "projects_select_policy" ON public.projects;
DROP POLICY IF EXISTS "projects_insert_policy" ON public.projects;
DROP POLICY IF EXISTS "projects_update_policy" ON public.projects;
DROP POLICY IF EXISTS "projects_delete_policy" ON public.projects;

ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;

CREATE POLICY "projects_select_policy" ON public.projects
  FOR SELECT USING (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.organization_members om
      JOIN public.workspaces w ON w.organization_id = om.organization_id
      WHERE w.id = projects.workspace_id AND om.user_id = auth.uid()
    )
  );

CREATE POLICY "projects_insert_policy" ON public.projects
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.organization_members om
      JOIN public.workspaces w ON w.organization_id = om.organization_id
      WHERE w.id = projects.workspace_id AND om.user_id = auth.uid()
    )
  );

CREATE POLICY "projects_update_policy" ON public.projects
  FOR UPDATE USING (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.organization_members om
      JOIN public.workspaces w ON w.organization_id = om.organization_id
      WHERE w.id = projects.workspace_id AND om.user_id = auth.uid()
    )
  );

CREATE POLICY "projects_delete_policy" ON public.projects
  FOR DELETE USING (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.organization_members om
      JOIN public.workspaces w ON w.organization_id = om.organization_id
      WHERE w.id = projects.workspace_id AND om.user_id = auth.uid()
    )
  );

-- 6. FIX TASKS RLS
DROP POLICY IF EXISTS "tasks_select_policy" ON public.tasks;
DROP POLICY IF EXISTS "tasks_insert_policy" ON public.tasks;
DROP POLICY IF EXISTS "tasks_update_policy" ON public.tasks;
DROP POLICY IF EXISTS "tasks_delete_policy" ON public.tasks;
DROP POLICY IF EXISTS "Workspace members can view tasks" ON public.tasks;
DROP POLICY IF EXISTS "Workspace members can insert tasks" ON public.tasks;
DROP POLICY IF EXISTS "Workspace members can update tasks" ON public.tasks;
DROP POLICY IF EXISTS "Workspace members can delete tasks" ON public.tasks;

ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "tasks_select_policy" ON public.tasks
  FOR SELECT USING (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.projects p
      JOIN public.organization_members om ON EXISTS (
        SELECT 1 FROM public.workspaces w
        WHERE w.id = p.workspace_id AND w.organization_id = om.organization_id
      )
      WHERE p.id = tasks.project_id AND om.user_id = auth.uid()
    )
  );

CREATE POLICY "tasks_insert_policy" ON public.tasks
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.projects p
      JOIN public.organization_members om ON EXISTS (
        SELECT 1 FROM public.workspaces w
        WHERE w.id = p.workspace_id AND w.organization_id = om.organization_id
      )
      WHERE p.id = tasks.project_id AND om.user_id = auth.uid()
    )
  );

CREATE POLICY "tasks_update_policy" ON public.tasks
  FOR UPDATE USING (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.projects p
      JOIN public.organization_members om ON EXISTS (
        SELECT 1 FROM public.workspaces w
        WHERE w.id = p.workspace_id AND w.organization_id = om.organization_id
      )
      WHERE p.id = tasks.project_id AND om.user_id = auth.uid()
    )
  );

CREATE POLICY "tasks_delete_policy" ON public.tasks
  FOR DELETE USING (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.projects p
      JOIN public.organization_members om ON EXISTS (
        SELECT 1 FROM public.workspaces w
        WHERE w.id = p.workspace_id AND w.organization_id = om.organization_id
      )
      WHERE p.id = tasks.project_id AND om.user_id = auth.uid()
    )
  );

-- 7. WORKSPACE_SETTINGS TABLE
CREATE TABLE IF NOT EXISTS public.workspace_settings (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE UNIQUE,
  settings JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.workspace_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "workspace_settings_policy" ON public.workspace_settings;

CREATE POLICY "workspace_settings_policy" ON public.workspace_settings
  FOR ALL USING (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.organization_members om
      JOIN public.workspaces w ON w.organization_id = om.organization_id
      WHERE w.id = workspace_settings.workspace_id AND om.user_id = auth.uid()
    )
  );

-- 8. NOTIFICATIONS TABLE
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT,
  type TEXT DEFAULT 'info',
  is_read BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notifications_policy" ON public.notifications;

CREATE POLICY "notifications_policy" ON public.notifications
  FOR ALL USING (user_id = auth.uid());

-- 9. FOLDERS TABLE
CREATE TABLE IF NOT EXISTS public.folders (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES public.folders(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.folders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "folders_policy" ON public.folders;

CREATE POLICY "folders_policy" ON public.folders
  FOR ALL USING (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.organization_members om
      JOIN public.workspaces w ON w.organization_id = om.organization_id
      WHERE w.id = folders.workspace_id AND om.user_id = auth.uid()
    )
  );

-- 10. FILES TABLE
CREATE TABLE IF NOT EXISTS public.files (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  folder_id UUID REFERENCES public.folders(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  file_url TEXT NOT NULL,
  file_type TEXT,
  file_size BIGINT,
  uploaded_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "files_policy" ON public.files;

CREATE POLICY "files_policy" ON public.files
  FOR ALL USING (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.organization_members om
      JOIN public.workspaces w ON w.organization_id = om.organization_id
      WHERE w.id = files.workspace_id AND om.user_id = auth.uid()
    )
  );

-- Done! All tables and policies created successfully.
SELECT 'Migration complete!' as status;
