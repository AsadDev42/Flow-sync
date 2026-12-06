-- OneHive Complete Schema Migration
-- This is the definitive migration to run on a fresh Supabase project.
-- It references supabase_schema.sql which contains the full schema.
-- 
-- INSTRUCTIONS:
-- 1. Go to Supabase Dashboard → SQL Editor
-- 2. Open supabase_schema.sql and run it
-- 3. If you get RLS errors later, run supabase_rls_fix.sql
--
-- Supabase Project: https://rfprkxtkvlvxxybqibui.supabase.co

-- Quick status check after running schema:
SELECT 
  table_name,
  CASE WHEN table_name IS NOT NULL THEN '✓ exists' END as status
FROM information_schema.tables 
WHERE table_schema = 'public'
  AND table_name IN (
    'profiles', 'organizations', 'organization_members',
    'workspaces', 'workspace_members', 'workspace_settings', 'workspace_invites',
    'projects', 'project_members', 'tasks', 'subtasks', 'task_comments', 'task_attachments',
    'channels', 'channel_members', 'messages', 'message_reactions',
    'folders', 'files', 'calendar_events', 'calendar_event_participants',
    'notifications', 'activity_logs', 'ai_conversations', 'ai_messages',
    'screen_recordings', 'sop_documents', 'time_entries', 'integrations'
  )
ORDER BY table_name;
