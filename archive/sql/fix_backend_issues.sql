-- Comprehensive Backend Fix for Storage, RLS, and Missing Tables

-- 1. FIX STORAGE BUCKETS
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) 
VALUES ('files', 'files', true, 52428800, '{"image/*","video/*","application/pdf","text/*","application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document"}') 
ON CONFLICT (id) DO UPDATE SET public = true;

-- Ensure storage policies are correct
DROP POLICY IF EXISTS "Public Access" ON storage.objects;
CREATE POLICY "Public Access" ON storage.objects FOR SELECT USING (bucket_id = 'files');

DROP POLICY IF EXISTS "Auth Insert" ON storage.objects;
CREATE POLICY "Auth Insert" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'files' AND auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Auth Update" ON storage.objects;
CREATE POLICY "Auth Update" ON storage.objects FOR UPDATE USING (bucket_id = 'files' AND auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Auth Delete" ON storage.objects;
CREATE POLICY "Auth Delete" ON storage.objects FOR DELETE USING (bucket_id = 'files' AND auth.role() = 'authenticated');

-- 2. FIX WORKSPACE SETTINGS RLS (Needs WITH CHECK for UPSERT)
ALTER TABLE public.workspace_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "workspace_settings_policy" ON public.workspace_settings;
DROP POLICY IF EXISTS "workspace_settings_all" ON public.workspace_settings;
CREATE POLICY "workspace_settings_all" ON public.workspace_settings FOR ALL 
USING (
  EXISTS (
    SELECT 1 FROM public.organization_members om 
    JOIN public.workspaces w ON w.organization_id = om.organization_id 
    WHERE w.id = workspace_settings.workspace_id AND om.profile_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.organization_members om 
    JOIN public.workspaces w ON w.organization_id = om.organization_id 
    WHERE w.id = workspace_settings.workspace_id AND om.profile_id = auth.uid()
  )
);

-- 3. FIX FILES & FOLDERS RLS
ALTER TABLE public.folders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "folders_select" ON public.folders;
DROP POLICY IF EXISTS "folders_insert" ON public.folders;
DROP POLICY IF EXISTS "folders_update" ON public.folders;
DROP POLICY IF EXISTS "folders_delete" ON public.folders;
DROP POLICY IF EXISTS "folders_all" ON public.folders;
CREATE POLICY "folders_all" ON public.folders FOR ALL 
USING (
  EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = folders.workspace_id AND om.profile_id = auth.uid())
)
WITH CHECK (
  EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = folders.workspace_id AND om.profile_id = auth.uid())
);

ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "files_select" ON public.files;
DROP POLICY IF EXISTS "files_insert" ON public.files;
DROP POLICY IF EXISTS "files_update" ON public.files;
DROP POLICY IF EXISTS "files_delete" ON public.files;
DROP POLICY IF EXISTS "files_all" ON public.files;
CREATE POLICY "files_all" ON public.files FOR ALL 
USING (
  EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = files.workspace_id AND om.profile_id = auth.uid())
)
WITH CHECK (
  EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = files.workspace_id AND om.profile_id = auth.uid())
);

-- 4. FIX CALENDAR EVENTS RLS
ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "calendar_events_select" ON public.calendar_events;
DROP POLICY IF EXISTS "calendar_events_insert" ON public.calendar_events;
DROP POLICY IF EXISTS "calendar_events_update" ON public.calendar_events;
DROP POLICY IF EXISTS "calendar_events_delete" ON public.calendar_events;
DROP POLICY IF EXISTS "calendar_events_all" ON public.calendar_events;
CREATE POLICY "calendar_events_all" ON public.calendar_events FOR ALL 
USING (
  EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = calendar_events.workspace_id AND om.profile_id = auth.uid())
)
WITH CHECK (
  EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = calendar_events.workspace_id AND om.profile_id = auth.uid())
);

-- 5. WORKSPACE INVITES (Ensure it exists and has proper RLS)
CREATE TABLE IF NOT EXISTS public.workspace_invites (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'Member',
  status TEXT NOT NULL DEFAULT 'Pending',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(workspace_id, email)
);
ALTER TABLE public.workspace_invites ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "workspace_invites_policy" ON public.workspace_invites;
DROP POLICY IF EXISTS "workspace_invites_all" ON public.workspace_invites;
CREATE POLICY "workspace_invites_all" ON public.workspace_invites FOR ALL 
USING (
  EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = workspace_invites.workspace_id AND om.profile_id = auth.uid())
)
WITH CHECK (
  EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = workspace_invites.workspace_id AND om.profile_id = auth.uid())
);

SELECT 'Backend fixes applied successfully!' as status;
