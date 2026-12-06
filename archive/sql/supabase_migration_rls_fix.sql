-- Fix projects insert policy
DROP POLICY IF EXISTS "Workspace members can insert projects" ON public.projects;
CREATE POLICY "Workspace members can insert projects" ON public.projects FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = projects.workspace_id AND user_id = auth.uid())
);

-- Fix tasks insert policy
DROP POLICY IF EXISTS "Workspace members can insert tasks" ON public.tasks;
CREATE POLICY "Workspace members can insert tasks" ON public.tasks FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = tasks.workspace_id AND user_id = auth.uid())
);

-- Fix workspace_settings insert policy
DROP POLICY IF EXISTS "Workspace members can insert settings" ON public.workspace_settings;
CREATE POLICY "Workspace members can insert settings" ON public.workspace_settings FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = workspace_settings.workspace_id AND user_id = auth.uid())
);

-- Fix channels insert policy
DROP POLICY IF EXISTS "Workspace members can insert channels" ON public.channels;
CREATE POLICY "Workspace members can insert channels" ON public.channels FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = channels.workspace_id AND user_id = auth.uid())
);

-- Fix folders insert, update, delete policy
DROP POLICY IF EXISTS "Workspace members can insert folders" ON public.folders;
CREATE POLICY "Workspace members can insert folders" ON public.folders FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = folders.workspace_id AND user_id = auth.uid())
);

DROP POLICY IF EXISTS "Workspace members can update folders" ON public.folders;
CREATE POLICY "Workspace members can update folders" ON public.folders FOR UPDATE USING (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = folders.workspace_id AND user_id = auth.uid())
);

DROP POLICY IF EXISTS "Workspace members can delete folders" ON public.folders;
CREATE POLICY "Workspace members can delete folders" ON public.folders FOR DELETE USING (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = folders.workspace_id AND user_id = auth.uid())
);

-- Fix files insert, update, delete policy
DROP POLICY IF EXISTS "Workspace members can insert files" ON public.files;
CREATE POLICY "Workspace members can insert files" ON public.files FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = files.workspace_id AND user_id = auth.uid())
);

DROP POLICY IF EXISTS "Workspace members can update files" ON public.files;
CREATE POLICY "Workspace members can update files" ON public.files FOR UPDATE USING (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = files.workspace_id AND user_id = auth.uid())
);

DROP POLICY IF EXISTS "Workspace members can delete files" ON public.files;
CREATE POLICY "Workspace members can delete files" ON public.files FOR DELETE USING (
  EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = files.workspace_id AND user_id = auth.uid())
);
