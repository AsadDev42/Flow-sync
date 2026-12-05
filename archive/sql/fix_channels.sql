-- MISSING TABLES FIX
-- Run this in your Supabase SQL Editor to create missing tables for Channels.

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS public.channels (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  is_private BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.channels ENABLE ROW LEVEL SECURITY;

CREATE POLICY "channels_select_policy" ON public.channels FOR SELECT USING (
  auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = channels.workspace_id AND user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = channels.workspace_id AND om.user_id = auth.uid())
  )
);
CREATE POLICY "channels_insert_policy" ON public.channels FOR INSERT WITH CHECK (
  auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = channels.workspace_id AND user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = channels.workspace_id AND om.user_id = auth.uid())
  )
);
CREATE POLICY "channels_update_policy" ON public.channels FOR UPDATE USING (
  auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = channels.workspace_id AND user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = channels.workspace_id AND om.user_id = auth.uid())
  )
);
CREATE POLICY "channels_delete_policy" ON public.channels FOR DELETE USING (
  auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = channels.workspace_id AND user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = channels.workspace_id AND om.user_id = auth.uid())
  )
);

CREATE TABLE IF NOT EXISTS public.messages (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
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

CREATE POLICY "messages_select_policy" ON public.messages FOR SELECT USING (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.channels c WHERE c.id = messages.channel_id AND (
      EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = c.workspace_id AND user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = c.workspace_id AND om.user_id = auth.uid())
    )
  )
);
CREATE POLICY "messages_insert_policy" ON public.messages FOR INSERT WITH CHECK (
  auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.channels c WHERE c.id = messages.channel_id AND (
      EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = c.workspace_id AND user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.organization_members om JOIN public.workspaces w ON w.organization_id = om.organization_id WHERE w.id = c.workspace_id AND om.user_id = auth.uid())
    )
  )
);
CREATE POLICY "messages_update_policy" ON public.messages FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY "messages_delete_policy" ON public.messages FOR DELETE USING (user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.channel_members (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  channel_id UUID REFERENCES public.channels(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(channel_id, user_id)
);
ALTER TABLE public.channel_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY "channel_members_policy" ON public.channel_members FOR ALL USING (user_id = auth.uid());
