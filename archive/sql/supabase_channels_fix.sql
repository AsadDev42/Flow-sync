-- CHANNELS RLS FIX
-- Run this in your Supabase SQL Editor if channel creation fails with RLS errors.
-- This replaces the channels RLS policies with simpler, more reliable ones.

-- First ensure the channels table exists
CREATE TABLE IF NOT EXISTS public.channels (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  is_private BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.channels ENABLE ROW LEVEL SECURITY;

-- Drop all existing channel policies to start fresh
DROP POLICY IF EXISTS "Workspace members can view channels" ON public.channels;
DROP POLICY IF EXISTS "Workspace members can insert channels" ON public.channels;
DROP POLICY IF EXISTS "Workspace members can delete channels" ON public.channels;
DROP POLICY IF EXISTS "Workspace members can update channels" ON public.channels;
DROP POLICY IF EXISTS "channels_select_policy" ON public.channels;
DROP POLICY IF EXISTS "channels_insert_policy" ON public.channels;
DROP POLICY IF EXISTS "channels_update_policy" ON public.channels;
DROP POLICY IF EXISTS "channels_delete_policy" ON public.channels;

-- Simple policy: any authenticated user can manage channels in their workspace
-- This works whether they're in workspace_members OR organization_members
CREATE POLICY "channels_select_policy" ON public.channels
  FOR SELECT USING (
    auth.uid() IS NOT NULL AND (
      EXISTS (
        SELECT 1 FROM public.workspace_members
        WHERE workspace_id = channels.workspace_id
          AND user_id = auth.uid()
      )
      OR EXISTS (
        SELECT 1 FROM public.organization_members om
        JOIN public.workspaces w ON w.organization_id = om.organization_id
        WHERE w.id = channels.workspace_id
          AND om.user_id = auth.uid()
      )
    )
  );

CREATE POLICY "channels_insert_policy" ON public.channels
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL AND (
      EXISTS (
        SELECT 1 FROM public.workspace_members
        WHERE workspace_id = channels.workspace_id
          AND user_id = auth.uid()
      )
      OR EXISTS (
        SELECT 1 FROM public.organization_members om
        JOIN public.workspaces w ON w.organization_id = om.organization_id
        WHERE w.id = channels.workspace_id
          AND om.user_id = auth.uid()
      )
    )
  );

CREATE POLICY "channels_update_policy" ON public.channels
  FOR UPDATE USING (
    auth.uid() IS NOT NULL AND (
      EXISTS (
        SELECT 1 FROM public.workspace_members
        WHERE workspace_id = channels.workspace_id
          AND user_id = auth.uid()
      )
      OR EXISTS (
        SELECT 1 FROM public.organization_members om
        JOIN public.workspaces w ON w.organization_id = om.organization_id
        WHERE w.id = channels.workspace_id
          AND om.user_id = auth.uid()
      )
    )
  );

CREATE POLICY "channels_delete_policy" ON public.channels
  FOR DELETE USING (
    auth.uid() IS NOT NULL AND (
      EXISTS (
        SELECT 1 FROM public.workspace_members
        WHERE workspace_id = channels.workspace_id
          AND user_id = auth.uid()
      )
      OR EXISTS (
        SELECT 1 FROM public.organization_members om
        JOIN public.workspaces w ON w.organization_id = om.organization_id
        WHERE w.id = channels.workspace_id
          AND om.user_id = auth.uid()
      )
    )
  );

-- Also fix messages table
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

DROP POLICY IF EXISTS "Channel members can view messages" ON public.messages;
DROP POLICY IF EXISTS "Channel members can insert messages" ON public.messages;
DROP POLICY IF EXISTS "Users can delete own messages" ON public.messages;
DROP POLICY IF EXISTS "Users can update own messages" ON public.messages;
DROP POLICY IF EXISTS "messages_select_policy" ON public.messages;
DROP POLICY IF EXISTS "messages_insert_policy" ON public.messages;
DROP POLICY IF EXISTS "messages_update_policy" ON public.messages;
DROP POLICY IF EXISTS "messages_delete_policy" ON public.messages;

CREATE POLICY "messages_select_policy" ON public.messages
  FOR SELECT USING (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.channels c
      WHERE c.id = messages.channel_id AND (
        EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = c.workspace_id AND user_id = auth.uid())
        OR EXISTS (
          SELECT 1 FROM public.organization_members om
          JOIN public.workspaces w ON w.organization_id = om.organization_id
          WHERE w.id = c.workspace_id AND om.user_id = auth.uid()
        )
      )
    )
  );

CREATE POLICY "messages_insert_policy" ON public.messages
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.channels c
      WHERE c.id = messages.channel_id AND (
        EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = c.workspace_id AND user_id = auth.uid())
        OR EXISTS (
          SELECT 1 FROM public.organization_members om
          JOIN public.workspaces w ON w.organization_id = om.organization_id
          WHERE w.id = c.workspace_id AND om.user_id = auth.uid()
        )
      )
    )
  );

CREATE POLICY "messages_update_policy" ON public.messages
  FOR UPDATE USING (user_id = auth.uid());

CREATE POLICY "messages_delete_policy" ON public.messages
  FOR DELETE USING (user_id = auth.uid());

-- Verify workspace_members table has the user linked
-- If you see RLS errors, also ensure the user has a workspace_members record:
-- SELECT * FROM workspace_members WHERE user_id = auth.uid();
-- If empty, the user was created via organization_members only — the policies above cover that case.
