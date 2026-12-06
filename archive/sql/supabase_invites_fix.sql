-- OneHive Migration — Workspace Invites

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

CREATE POLICY "workspace_invites_policy" ON public.workspace_invites FOR ALL USING (
  EXISTS (
    SELECT 1 FROM public.organization_members om 
    JOIN public.workspaces w ON w.organization_id = om.organization_id 
    WHERE w.id = workspace_invites.workspace_id AND om.profile_id = auth.uid()
  )
);
