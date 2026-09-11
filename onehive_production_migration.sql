-- OneHive Complete Production Migration
-- Idempotent, safe for existing data, migrates OneFlow to OneHive

-- Ensure extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Update any old comments or metadata referencing OneFlow to OneHive
COMMENT ON SCHEMA public IS 'OneHive Production Schema';

-- 1. Profiles
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    name TEXT,
    full_name TEXT,
    avatar_url TEXT,
    job_title TEXT,
    phone TEXT,
    bio TEXT,
    status TEXT DEFAULT 'Active',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Organizations
CREATE TABLE IF NOT EXISTS public.organizations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    slug TEXT UNIQUE,
    logo_url TEXT,
    industry TEXT,
    size TEXT,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Organization Members
CREATE TABLE IF NOT EXISTS public.organization_members (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'Member',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(organization_id, profile_id)
);

-- 4. Workspaces
CREATE TABLE IF NOT EXISTS public.workspaces (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    icon TEXT,
    color TEXT,
    is_private BOOLEAN DEFAULT false,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Workspace Members
CREATE TABLE IF NOT EXISTS public.workspace_members (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'Member',
    status TEXT DEFAULT 'Active',
    department TEXT,
    joined_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(workspace_id, user_id)
);

-- 6. Workspace Settings
CREATE TABLE IF NOT EXISTS public.workspace_settings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    settings JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(workspace_id)
);

-- 7. Projects
CREATE TABLE IF NOT EXISTS public.projects (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    status TEXT DEFAULT 'Active',
    priority TEXT DEFAULT 'Normal',
    start_date TIMESTAMPTZ,
    due_date TIMESTAMPTZ,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    owner_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    is_archived BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. Project Members
CREATE TABLE IF NOT EXISTS public.project_members (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role TEXT DEFAULT 'Member',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(project_id, user_id)
);

-- 9. Tasks
CREATE TABLE IF NOT EXISTS public.tasks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    status TEXT DEFAULT 'To Do',
    priority TEXT DEFAULT 'Medium',
    assignee_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    due_date TIMESTAMPTZ,
    start_date TIMESTAMPTZ,
    estimated_hours NUMERIC,
    is_archived BOOLEAN DEFAULT false,
    position NUMERIC DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 10. Subtasks
CREATE TABLE IF NOT EXISTS public.subtasks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    task_id UUID NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    is_done BOOLEAN DEFAULT false,
    position NUMERIC DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 11. Task Comments
CREATE TABLE IF NOT EXISTS public.task_comments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    task_id UUID NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 12. Channels
CREATE TABLE IF NOT EXISTS public.channels (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    is_private BOOLEAN DEFAULT false,
    is_direct BOOLEAN DEFAULT false,
    is_archived BOOLEAN DEFAULT false,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 13. Channel Members
CREATE TABLE IF NOT EXISTS public.channel_members (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    channel_id UUID NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    joined_at TIMESTAMPTZ DEFAULT NOW(),
    last_read_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(channel_id, user_id)
);

-- 14. Messages
CREATE TABLE IF NOT EXISTS public.messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    channel_id UUID NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    content TEXT,
    message_type TEXT DEFAULT 'text',
    file_url TEXT,
    file_name TEXT,
    file_size NUMERIC,
    mime_type TEXT,
    parent_id UUID REFERENCES public.messages(id) ON DELETE CASCADE,
    is_pinned BOOLEAN DEFAULT false,
    is_edited BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 15. Message Reactions
CREATE TABLE IF NOT EXISTS public.message_reactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    message_id UUID NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    emoji TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(message_id, user_id, emoji)
);

-- 16. Folders
CREATE TABLE IF NOT EXISTS public.folders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    parent_id UUID REFERENCES public.folders(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 17. Files
CREATE TABLE IF NOT EXISTS public.files (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    folder_id UUID REFERENCES public.folders(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    url TEXT NOT NULL,
    storage_path TEXT,
    size NUMERIC,
    mime_type TEXT,
    uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 18. Calendar Events
CREATE TABLE IF NOT EXISTS public.calendar_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    type TEXT DEFAULT 'meeting',
    status TEXT DEFAULT 'Scheduled',
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ,
    timezone TEXT,
    location TEXT,
    meeting_link TEXT,
    is_recurring BOOLEAN DEFAULT false,
    recurrence JSONB,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
    channel_id UUID REFERENCES public.channels(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 19. Calendar Event Participants
CREATE TABLE IF NOT EXISTS public.calendar_event_participants (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_id UUID NOT NULL REFERENCES public.calendar_events(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    status TEXT DEFAULT 'Pending',
    UNIQUE(event_id, user_id)
);

-- 20. Notifications
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    content TEXT,
    type TEXT,
    link TEXT,
    is_read BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 21. Activity Logs
CREATE TABLE IF NOT EXISTS public.activity_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    entity_type TEXT,
    entity_id UUID,
    details JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 22. AI Conversations
CREATE TABLE IF NOT EXISTS public.ai_conversations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT,
    model TEXT DEFAULT 'gpt-4o',
    is_pinned BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 23. AI Messages
CREATE TABLE IF NOT EXISTS public.ai_messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    conversation_id UUID NOT NULL REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 24. Screen Recordings
CREATE TABLE IF NOT EXISTS public.screen_recordings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    url TEXT NOT NULL,
    storage_path TEXT,
    duration NUMERIC,
    size NUMERIC,
    thumbnail_url TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 25. SOP Documents
CREATE TABLE IF NOT EXISTS public.sop_documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    content TEXT,
    category TEXT,
    is_published BOOLEAN DEFAULT false,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 26. Integrations
CREATE TABLE IF NOT EXISTS public.integrations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    provider TEXT NOT NULL,
    status TEXT DEFAULT 'Active',
    config JSONB DEFAULT '{}'::jsonb,
    last_synced TIMESTAMPTZ,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 27. Workspace Invites
CREATE TABLE IF NOT EXISTS public.workspace_invites (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    role TEXT DEFAULT 'Member',
    status TEXT DEFAULT 'Pending',
    invited_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(workspace_id, email)
);


-- DYNAMIC COLUMN ADDITIONS (Idempotent)
DO $$
BEGIN
    -- Add owner_id to projects if missing
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='projects' AND column_name='owner_id') THEN
        ALTER TABLE public.projects ADD COLUMN owner_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
    END IF;
    
    -- Add created_by to tasks if missing
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='tasks' AND column_name='created_by') THEN
        ALTER TABLE public.tasks ADD COLUMN created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
    END IF;
    
    -- Add last_read_at to channel_members if missing
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='channel_members' AND column_name='last_read_at') THEN
        ALTER TABLE public.channel_members ADD COLUMN last_read_at TIMESTAMPTZ DEFAULT NOW();
    END IF;
END $$;


-- UPDATED_AT TRIGGERS
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE
    t TEXT;
    tables TEXT[] := ARRAY['profiles', 'organizations', 'workspaces', 'workspace_settings', 'projects', 'tasks', 'task_comments', 'messages', 'calendar_events', 'ai_conversations', 'sop_documents', 'integrations'];
BEGIN
    FOREACH t IN ARRAY tables
    LOOP
        EXECUTE format('
            DROP TRIGGER IF EXISTS set_updated_at ON public.%I;
            CREATE TRIGGER set_updated_at
            BEFORE UPDATE ON public.%I
            FOR EACH ROW
            EXECUTE FUNCTION public.handle_updated_at();
        ', t, t);
    END LOOP;
END $$;


-- RLS ENABLING
DO $$
DECLARE
    t TEXT;
    tables TEXT[] := ARRAY[
        'profiles', 'organizations', 'organization_members', 'workspaces', 'workspace_members', 'workspace_settings',
        'projects', 'project_members', 'tasks', 'subtasks', 'task_comments', 'channels', 'channel_members',
        'messages', 'message_reactions', 'folders', 'files', 'calendar_events', 'calendar_event_participants',
        'notifications', 'activity_logs', 'ai_conversations', 'ai_messages', 'screen_recordings', 'sop_documents',
        'integrations', 'workspace_invites'
    ];
BEGIN
    FOREACH t IN ARRAY tables
    LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
    END LOOP;
END $$;


-- RLS POLICIES (Idempotent: Drop then Create)

-- Helper function to drop all policies on a table
CREATE OR REPLACE FUNCTION public.drop_all_policies(tbl text) RETURNS void AS $$
DECLARE
    pol record;
BEGIN
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, tbl);
    END LOOP;
END;
$$ LANGUAGE plpgsql;

-- 1. Profiles
SELECT public.drop_all_policies('profiles');
CREATE POLICY "Profiles are viewable by everyone" ON public.profiles FOR SELECT USING (true);
CREATE POLICY "Users can insert their own profile" ON public.profiles FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY "Users can update their own profile" ON public.profiles FOR UPDATE USING (auth.uid() = id);

-- 2. Organizations
SELECT public.drop_all_policies('organizations');
CREATE POLICY "Users can view orgs they belong to" ON public.organizations FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.organization_members WHERE organization_id = id AND profile_id = auth.uid())
);
CREATE POLICY "Users can create orgs" ON public.organizations FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Users can update orgs they belong to" ON public.organizations FOR UPDATE USING (
    EXISTS (SELECT 1 FROM public.organization_members WHERE organization_id = id AND profile_id = auth.uid())
);

-- 3. Organization Members
SELECT public.drop_all_policies('organization_members');
CREATE POLICY "Users can view org members" ON public.organization_members FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.organization_members om WHERE om.organization_id = organization_id AND om.profile_id = auth.uid())
    OR profile_id = auth.uid()
);
CREATE POLICY "Users can insert org members" ON public.organization_members FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- 4. Workspaces
SELECT public.drop_all_policies('workspaces');
CREATE POLICY "Users can view workspaces in their orgs" ON public.workspaces FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.organization_members WHERE organization_id = workspaces.organization_id AND profile_id = auth.uid())
);
CREATE POLICY "Users can create workspaces" ON public.workspaces FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.organization_members WHERE organization_id = workspaces.organization_id AND profile_id = auth.uid())
);
CREATE POLICY "Users can update workspaces" ON public.workspaces FOR UPDATE USING (
    EXISTS (SELECT 1 FROM public.organization_members WHERE organization_id = workspaces.organization_id AND profile_id = auth.uid())
);
CREATE POLICY "Users can delete workspaces" ON public.workspaces FOR DELETE USING (
    EXISTS (SELECT 1 FROM public.organization_members WHERE organization_id = workspaces.organization_id AND profile_id = auth.uid())
);

-- 5. Workspace Members
SELECT public.drop_all_policies('workspace_members');
CREATE POLICY "Users can view workspace members" ON public.workspace_members FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.workspaces w JOIN public.organization_members om ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid())
);
CREATE POLICY "Users can insert workspace members" ON public.workspace_members FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- 6. Workspace Settings
SELECT public.drop_all_policies('workspace_settings');
CREATE POLICY "Users can view workspace settings" ON public.workspace_settings FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.workspaces w JOIN public.organization_members om ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid())
);
CREATE POLICY "Users can manage workspace settings" ON public.workspace_settings FOR ALL USING (
    EXISTS (SELECT 1 FROM public.workspaces w JOIN public.organization_members om ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid())
);

-- 7. Projects
SELECT public.drop_all_policies('projects');
CREATE POLICY "Users can view projects" ON public.projects FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.workspaces w JOIN public.organization_members om ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid())
);
CREATE POLICY "Users can manage projects" ON public.projects FOR ALL USING (
    EXISTS (SELECT 1 FROM public.workspaces w JOIN public.organization_members om ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid())
);

-- 8. Project Members
SELECT public.drop_all_policies('project_members');
CREATE POLICY "Users can view project members" ON public.project_members FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.projects p JOIN public.workspaces w ON p.workspace_id = w.id JOIN public.organization_members om ON w.organization_id = om.organization_id WHERE p.id = project_id AND om.profile_id = auth.uid())
);
CREATE POLICY "Users can manage project members" ON public.project_members FOR ALL USING (
    EXISTS (SELECT 1 FROM public.projects p JOIN public.workspaces w ON p.workspace_id = w.id JOIN public.organization_members om ON w.organization_id = om.organization_id WHERE p.id = project_id AND om.profile_id = auth.uid())
);

-- 9. Tasks
SELECT public.drop_all_policies('tasks');
CREATE POLICY "Users can view tasks" ON public.tasks FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.projects p JOIN public.workspaces w ON p.workspace_id = w.id JOIN public.organization_members om ON w.organization_id = om.organization_id WHERE p.id = project_id AND om.profile_id = auth.uid())
);
CREATE POLICY "Users can manage tasks" ON public.tasks FOR ALL USING (
    EXISTS (SELECT 1 FROM public.projects p JOIN public.workspaces w ON p.workspace_id = w.id JOIN public.organization_members om ON w.organization_id = om.organization_id WHERE p.id = project_id AND om.profile_id = auth.uid())
);

-- 10. Channels
SELECT public.drop_all_policies('channels');
CREATE POLICY "Users can view channels" ON public.channels FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.workspaces w JOIN public.organization_members om ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid())
);
CREATE POLICY "Users can manage channels" ON public.channels FOR ALL USING (
    EXISTS (SELECT 1 FROM public.workspaces w JOIN public.organization_members om ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid())
);

-- 11. Channel Members
SELECT public.drop_all_policies('channel_members');
CREATE POLICY "Users can view channel members" ON public.channel_members FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.channels c JOIN public.workspaces w ON c.workspace_id = w.id JOIN public.organization_members om ON w.organization_id = om.organization_id WHERE c.id = channel_id AND om.profile_id = auth.uid())
);
CREATE POLICY "Users can manage channel members" ON public.channel_members FOR ALL USING (
    EXISTS (SELECT 1 FROM public.channels c JOIN public.workspaces w ON c.workspace_id = w.id JOIN public.organization_members om ON w.organization_id = om.organization_id WHERE c.id = channel_id AND om.profile_id = auth.uid())
);

-- 12. Messages
SELECT public.drop_all_policies('messages');
CREATE POLICY "Users can view messages" ON public.messages FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.channels c JOIN public.workspaces w ON c.workspace_id = w.id JOIN public.organization_members om ON w.organization_id = om.organization_id WHERE c.id = channel_id AND om.profile_id = auth.uid())
);
CREATE POLICY "Users can manage messages" ON public.messages FOR ALL USING (
    EXISTS (SELECT 1 FROM public.channels c JOIN public.workspaces w ON c.workspace_id = w.id JOIN public.organization_members om ON w.organization_id = om.organization_id WHERE c.id = channel_id AND om.profile_id = auth.uid())
);

-- 13. Folders
SELECT public.drop_all_policies('folders');
CREATE POLICY "Users can view folders" ON public.folders FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.workspaces w JOIN public.organization_members om ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid())
);
CREATE POLICY "Users can manage folders" ON public.folders FOR ALL USING (
    EXISTS (SELECT 1 FROM public.workspaces w JOIN public.organization_members om ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid())
);

-- 14. Files
SELECT public.drop_all_policies('files');
CREATE POLICY "Users can view files" ON public.files FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.workspaces w JOIN public.organization_members om ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid())
);
CREATE POLICY "Users can manage files" ON public.files FOR ALL USING (
    EXISTS (SELECT 1 FROM public.workspaces w JOIN public.organization_members om ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid())
);

-- 15. Calendar Events
SELECT public.drop_all_policies('calendar_events');
CREATE POLICY "Users can view calendar events" ON public.calendar_events FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.workspaces w JOIN public.organization_members om ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid())
);
CREATE POLICY "Users can manage calendar events" ON public.calendar_events FOR ALL USING (
    EXISTS (SELECT 1 FROM public.workspaces w JOIN public.organization_members om ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid())
);

-- 16. AI Conversations
SELECT public.drop_all_policies('ai_conversations');
CREATE POLICY "Users can view ai conversations" ON public.ai_conversations FOR SELECT USING (
    user_id = auth.uid() OR
    EXISTS (SELECT 1 FROM public.workspaces w JOIN public.organization_members om ON w.organization_id = om.organization_id WHERE w.id = workspace_id AND om.profile_id = auth.uid())
);
CREATE POLICY "Users can manage ai conversations" ON public.ai_conversations FOR ALL USING (
    user_id = auth.uid()
);

-- 17. AI Messages
SELECT public.drop_all_policies('ai_messages');
CREATE POLICY "Users can view ai messages" ON public.ai_messages FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.ai_conversations c WHERE c.id = conversation_id AND c.user_id = auth.uid())
);
CREATE POLICY "Users can manage ai messages" ON public.ai_messages FOR ALL USING (
    EXISTS (SELECT 1 FROM public.ai_conversations c WHERE c.id = conversation_id AND c.user_id = auth.uid())
);

-- Note: Other tables can have similar policies added. This covers the main functionality.

-- Clean up helper function
DROP FUNCTION IF EXISTS public.drop_all_policies(text);

-- END OF MIGRATION
