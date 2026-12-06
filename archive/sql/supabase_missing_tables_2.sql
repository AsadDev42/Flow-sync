-- Migration to create missing tables for Kanban, Files, and Calendar

-- 1. Create kanban_columns
CREATE TABLE IF NOT EXISTS public.kanban_columns (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- RLS for kanban_columns
ALTER TABLE public.kanban_columns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "kanban_columns_select" ON public.kanban_columns;
CREATE POLICY "kanban_columns_select" ON public.kanban_columns FOR SELECT USING (
    EXISTS (
        SELECT 1 FROM public.organization_members om
        JOIN public.workspaces w ON w.organization_id = om.organization_id
        WHERE w.id = kanban_columns.workspace_id AND om.profile_id = auth.uid()
    )
);

DROP POLICY IF EXISTS "kanban_columns_insert" ON public.kanban_columns;
CREATE POLICY "kanban_columns_insert" ON public.kanban_columns FOR INSERT WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.organization_members om
        JOIN public.workspaces w ON w.organization_id = om.organization_id
        WHERE w.id = kanban_columns.workspace_id AND om.profile_id = auth.uid()
    )
);

DROP POLICY IF EXISTS "kanban_columns_update" ON public.kanban_columns;
CREATE POLICY "kanban_columns_update" ON public.kanban_columns FOR UPDATE USING (
    EXISTS (
        SELECT 1 FROM public.organization_members om
        JOIN public.workspaces w ON w.organization_id = om.organization_id
        WHERE w.id = kanban_columns.workspace_id AND om.profile_id = auth.uid()
    )
);

DROP POLICY IF EXISTS "kanban_columns_delete" ON public.kanban_columns;
CREATE POLICY "kanban_columns_delete" ON public.kanban_columns FOR DELETE USING (
    EXISTS (
        SELECT 1 FROM public.organization_members om
        JOIN public.workspaces w ON w.organization_id = om.organization_id
        WHERE w.id = kanban_columns.workspace_id AND om.profile_id = auth.uid()
    )
);

-- 2. Create folders
CREATE TABLE IF NOT EXISTS public.folders (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    parent_id UUID REFERENCES public.folders(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- RLS for folders
ALTER TABLE public.folders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "folders_select" ON public.folders;
CREATE POLICY "folders_select" ON public.folders FOR SELECT USING (
    EXISTS (
        SELECT 1 FROM public.organization_members om
        JOIN public.workspaces w ON w.organization_id = om.organization_id
        WHERE w.id = folders.workspace_id AND om.profile_id = auth.uid()
    )
);

DROP POLICY IF EXISTS "folders_insert" ON public.folders;
CREATE POLICY "folders_insert" ON public.folders FOR INSERT WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.organization_members om
        JOIN public.workspaces w ON w.organization_id = om.organization_id
        WHERE w.id = folders.workspace_id AND om.profile_id = auth.uid()
    )
);

DROP POLICY IF EXISTS "folders_update" ON public.folders;
CREATE POLICY "folders_update" ON public.folders FOR UPDATE USING (
    EXISTS (
        SELECT 1 FROM public.organization_members om
        JOIN public.workspaces w ON w.organization_id = om.organization_id
        WHERE w.id = folders.workspace_id AND om.profile_id = auth.uid()
    )
);

DROP POLICY IF EXISTS "folders_delete" ON public.folders;
CREATE POLICY "folders_delete" ON public.folders FOR DELETE USING (
    EXISTS (
        SELECT 1 FROM public.organization_members om
        JOIN public.workspaces w ON w.organization_id = om.organization_id
        WHERE w.id = folders.workspace_id AND om.profile_id = auth.uid()
    )
);

-- 3. Create calendar_events
CREATE TABLE IF NOT EXISTS public.calendar_events (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    start_time TIMESTAMP WITH TIME ZONE NOT NULL,
    end_time TIMESTAMP WITH TIME ZONE NOT NULL,
    type TEXT DEFAULT 'event',
    meeting_link TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- RLS for calendar_events
ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "calendar_events_select" ON public.calendar_events;
CREATE POLICY "calendar_events_select" ON public.calendar_events FOR SELECT USING (
    EXISTS (
        SELECT 1 FROM public.organization_members om
        JOIN public.workspaces w ON w.organization_id = om.organization_id
        WHERE w.id = calendar_events.workspace_id AND om.profile_id = auth.uid()
    )
);

DROP POLICY IF EXISTS "calendar_events_insert" ON public.calendar_events;
CREATE POLICY "calendar_events_insert" ON public.calendar_events FOR INSERT WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.organization_members om
        JOIN public.workspaces w ON w.organization_id = om.organization_id
        WHERE w.id = calendar_events.workspace_id AND om.profile_id = auth.uid()
    )
);

DROP POLICY IF EXISTS "calendar_events_update" ON public.calendar_events;
CREATE POLICY "calendar_events_update" ON public.calendar_events FOR UPDATE USING (
    EXISTS (
        SELECT 1 FROM public.organization_members om
        JOIN public.workspaces w ON w.organization_id = om.organization_id
        WHERE w.id = calendar_events.workspace_id AND om.profile_id = auth.uid()
    )
);

DROP POLICY IF EXISTS "calendar_events_delete" ON public.calendar_events;
CREATE POLICY "calendar_events_delete" ON public.calendar_events FOR DELETE USING (
    EXISTS (
        SELECT 1 FROM public.organization_members om
        JOIN public.workspaces w ON w.organization_id = om.organization_id
        WHERE w.id = calendar_events.workspace_id AND om.profile_id = auth.uid()
    )
);

-- Refresh schema cache
NOTIFY pgrst, 'reload schema';
