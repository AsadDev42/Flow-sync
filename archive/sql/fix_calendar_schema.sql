-- Migration for Calendar Events and Participants

ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS channel_id UUID REFERENCES public.channels(id) ON DELETE CASCADE;
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'Scheduled';
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS timezone TEXT DEFAULT 'UTC';
ALTER TABLE public.calendar_events ADD COLUMN IF NOT EXISTS organizer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.calendar_event_participants (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  event_id UUID REFERENCES public.calendar_events(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT DEFAULT 'Pending',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(event_id, user_id)
);

ALTER TABLE public.calendar_event_participants ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "calendar_event_participants_select" ON public.calendar_event_participants;
DROP POLICY IF EXISTS "calendar_event_participants_insert" ON public.calendar_event_participants;
DROP POLICY IF EXISTS "calendar_event_participants_update" ON public.calendar_event_participants;
DROP POLICY IF EXISTS "calendar_event_participants_delete" ON public.calendar_event_participants;

CREATE POLICY "calendar_event_participants_select" ON public.calendar_event_participants FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM public.calendar_events e
    JOIN public.workspaces w ON w.id = e.workspace_id
    JOIN public.organization_members om ON om.organization_id = w.organization_id
    WHERE e.id = calendar_event_participants.event_id AND om.profile_id = auth.uid()
  )
);

CREATE POLICY "calendar_event_participants_insert" ON public.calendar_event_participants FOR INSERT WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.calendar_events e
    JOIN public.workspaces w ON w.id = e.workspace_id
    JOIN public.organization_members om ON om.organization_id = w.organization_id
    WHERE e.id = calendar_event_participants.event_id AND om.profile_id = auth.uid()
  )
);

CREATE POLICY "calendar_event_participants_update" ON public.calendar_event_participants FOR UPDATE USING (
  user_id = auth.uid() OR 
  EXISTS (
    SELECT 1 FROM public.calendar_events e
    WHERE e.id = calendar_event_participants.event_id AND (e.created_by = auth.uid() OR e.organizer_id = auth.uid())
  )
);

CREATE POLICY "calendar_event_participants_delete" ON public.calendar_event_participants FOR DELETE USING (
  user_id = auth.uid() OR 
  EXISTS (
    SELECT 1 FROM public.calendar_events e
    WHERE e.id = calendar_event_participants.event_id AND (e.created_by = auth.uid() OR e.organizer_id = auth.uid())
  )
);
