-- Migration for advanced messaging features
ALTER TABLE public.channels ADD COLUMN IF NOT EXISTS is_direct BOOLEAN DEFAULT false;
-- Removed last_read_at

-- Message reads table for exact read receipts (optional, but good for "delivered/read" status)
CREATE TABLE IF NOT EXISTS public.message_reads (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  message_id UUID REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  read_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(message_id, user_id)
);

ALTER TABLE public.message_reads ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "message_reads_select" ON public.message_reads;
DROP POLICY IF EXISTS "message_reads_insert" ON public.message_reads;

CREATE POLICY "message_reads_select" ON public.message_reads FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM public.messages m 
    JOIN public.channels c ON c.id = m.channel_id
    JOIN public.organization_members om ON om.organization_id = (SELECT organization_id FROM public.workspaces WHERE id = c.workspace_id)
    WHERE m.id = message_reads.message_id AND om.profile_id = auth.uid()
  )
);

CREATE POLICY "message_reads_insert" ON public.message_reads FOR INSERT WITH CHECK (
  user_id = auth.uid()
);

-- Ensure message_reactions is correct
CREATE TABLE IF NOT EXISTS public.message_reactions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  message_id UUID REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(message_id, user_id, emoji)
);
ALTER TABLE public.message_reactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "message_reactions_select" ON public.message_reactions;
DROP POLICY IF EXISTS "message_reactions_insert" ON public.message_reactions;
DROP POLICY IF EXISTS "message_reactions_delete" ON public.message_reactions;

CREATE POLICY "message_reactions_select" ON public.message_reactions FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM public.messages m 
    JOIN public.channels c ON c.id = m.channel_id
    JOIN public.organization_members om ON om.organization_id = (SELECT organization_id FROM public.workspaces WHERE id = c.workspace_id)
    WHERE m.id = message_reactions.message_id AND om.profile_id = auth.uid()
  )
);

CREATE POLICY "message_reactions_insert" ON public.message_reactions FOR INSERT WITH CHECK (
  user_id = auth.uid()
);

CREATE POLICY "message_reactions_delete" ON public.message_reactions FOR DELETE USING (
  user_id = auth.uid()
);

-- Update RLS for channels to allow direct message creation
-- Users can create a channel if they are in the workspace
DROP POLICY IF EXISTS "channels_insert_policy" ON public.channels;
CREATE POLICY "channels_insert_policy" ON public.channels FOR INSERT WITH CHECK (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.organization_members om
    JOIN public.workspaces w ON w.organization_id = om.organization_id
    WHERE w.id = channels.workspace_id AND om.profile_id = auth.uid()
  )
);

-- Update RLS for channel_members
DROP POLICY IF EXISTS "channel_members_policy" ON public.channel_members;
CREATE POLICY "channel_members_policy" ON public.channel_members FOR ALL USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.channels c
    JOIN public.workspaces w ON w.id = c.workspace_id
    JOIN public.organization_members om ON om.organization_id = w.organization_id
    WHERE c.id = channel_members.channel_id AND om.profile_id = auth.uid()
  )
);
