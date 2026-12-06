-- ============================================================
-- ONEHIVE — RLS FIX & WORKSPACE MEMBER REPAIR
-- Run this in Supabase SQL Editor if you encounter RLS errors
-- ============================================================

-- 1. Add unique constraint on integrations if missing
ALTER TABLE public.integrations
  DROP CONSTRAINT IF EXISTS integrations_workspace_id_provider_key;
ALTER TABLE public.integrations
  ADD CONSTRAINT integrations_workspace_id_provider_key UNIQUE (workspace_id, provider);

-- 2. Ensure workspace_members has a unique constraint
ALTER TABLE public.workspace_members
  DROP CONSTRAINT IF EXISTS workspace_members_workspace_id_user_id_key;
ALTER TABLE public.workspace_members
  ADD CONSTRAINT workspace_members_workspace_id_user_id_key UNIQUE (workspace_id, user_id);

-- 3. Backfill workspace_members for any workspaces missing member records
-- (For workspaces created before workspace_members table existed)
INSERT INTO public.workspace_members (workspace_id, user_id, role, status)
SELECT
  w.id AS workspace_id,
  om.profile_id AS user_id,
  om.role,
  'Active'
FROM public.workspaces w
JOIN public.organization_members om ON om.organization_id = w.organization_id
WHERE NOT EXISTS (
  SELECT 1 FROM public.workspace_members wm
  WHERE wm.workspace_id = w.id AND wm.user_id = om.profile_id
)
ON CONFLICT (workspace_id, user_id) DO NOTHING;

-- 4. Drop and recreate the helper functions to use workspace_members
CREATE OR REPLACE FUNCTION public.is_workspace_member(ws_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = ws_id AND user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_org_member(org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.organization_members
    WHERE organization_id = org_id AND profile_id = auth.uid()
  );
$$;

-- 5. Re-create policies that may have failed previously
-- Projects
DROP POLICY IF EXISTS "projects_insert" ON public.projects;
CREATE POLICY "projects_insert" ON public.projects FOR INSERT WITH CHECK (
  public.is_workspace_member(workspace_id) OR
  EXISTS (
    SELECT 1 FROM public.workspaces w
    JOIN public.organization_members om ON om.organization_id = w.organization_id
    WHERE w.id = workspace_id AND om.profile_id = auth.uid()
  )
);

-- Tasks
DROP POLICY IF EXISTS "tasks_insert" ON public.tasks;
CREATE POLICY "tasks_insert" ON public.tasks FOR INSERT WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.projects p
    WHERE p.id = project_id AND (
      public.is_workspace_member(p.workspace_id) OR
      EXISTS (
        SELECT 1 FROM public.workspaces w
        JOIN public.organization_members om ON om.organization_id = w.organization_id
        WHERE w.id = p.workspace_id AND om.profile_id = auth.uid()
      )
    )
  )
);

-- Folders
DROP POLICY IF EXISTS "folders_insert" ON public.folders;
CREATE POLICY "folders_insert" ON public.folders FOR INSERT WITH CHECK (
  public.is_workspace_member(workspace_id) OR
  EXISTS (
    SELECT 1 FROM public.workspaces w
    JOIN public.organization_members om ON om.organization_id = w.organization_id
    WHERE w.id = workspace_id AND om.profile_id = auth.uid()
  )
);

-- Files
DROP POLICY IF EXISTS "files_insert" ON public.files;
CREATE POLICY "files_insert" ON public.files FOR INSERT WITH CHECK (
  public.is_workspace_member(workspace_id) OR
  EXISTS (
    SELECT 1 FROM public.workspaces w
    JOIN public.organization_members om ON om.organization_id = w.organization_id
    WHERE w.id = workspace_id AND om.profile_id = auth.uid()
  )
);

-- Calendar Events
DROP POLICY IF EXISTS "calendar_insert" ON public.calendar_events;
CREATE POLICY "calendar_insert" ON public.calendar_events FOR INSERT WITH CHECK (
  public.is_workspace_member(workspace_id) OR
  EXISTS (
    SELECT 1 FROM public.workspaces w
    JOIN public.organization_members om ON om.organization_id = w.organization_id
    WHERE w.id = workspace_id AND om.profile_id = auth.uid()
  )
);

-- Channels
DROP POLICY IF EXISTS "channels_insert" ON public.channels;
CREATE POLICY "channels_insert" ON public.channels FOR INSERT WITH CHECK (
  public.is_workspace_member(workspace_id) OR
  EXISTS (
    SELECT 1 FROM public.workspaces w
    JOIN public.organization_members om ON om.organization_id = w.organization_id
    WHERE w.id = workspace_id AND om.profile_id = auth.uid()
  )
);

-- Screen Recordings
DROP POLICY IF EXISTS "recordings_insert" ON public.screen_recordings;
CREATE POLICY "recordings_insert" ON public.screen_recordings FOR INSERT WITH CHECK (
  public.is_workspace_member(workspace_id) OR
  EXISTS (
    SELECT 1 FROM public.workspaces w
    JOIN public.organization_members om ON om.organization_id = w.organization_id
    WHERE w.id = workspace_id AND om.profile_id = auth.uid()
  )
);

-- SOP Documents
DROP POLICY IF EXISTS "sops_insert" ON public.sop_documents;
CREATE POLICY "sops_insert" ON public.sop_documents FOR INSERT WITH CHECK (
  public.is_workspace_member(workspace_id) OR
  EXISTS (
    SELECT 1 FROM public.workspaces w
    JOIN public.organization_members om ON om.organization_id = w.organization_id
    WHERE w.id = workspace_id AND om.profile_id = auth.uid()
  )
);

-- Workspace Settings
DROP POLICY IF EXISTS "ws_settings_insert" ON public.workspace_settings;
CREATE POLICY "ws_settings_insert" ON public.workspace_settings FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

SELECT 'RLS fix complete. All policies updated.' AS status;
