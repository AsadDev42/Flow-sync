-- ============================================================
-- ONEHIVE — COMPLETE RLS FIX (Simple & Reliable)
-- Run this in: Supabase Dashboard → SQL Editor → New Query → Run
-- ============================================================

-- ── DROP ALL EXISTING POLICIES ─────────────────────────────

DO $$
DECLARE pol RECORD;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies WHERE tablename = 'projects' AND schemaname = 'public' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.projects', pol.policyname);
  END LOOP;
  FOR pol IN SELECT policyname FROM pg_policies WHERE tablename = 'tasks' AND schemaname = 'public' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.tasks', pol.policyname);
  END LOOP;
END $$;

-- ── PROJECTS ─────────────────────────────────────────────────

ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;

CREATE POLICY "projects_select" ON public.projects FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "projects_insert" ON public.projects FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "projects_update" ON public.projects FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "projects_delete" ON public.projects FOR DELETE USING (auth.uid() IS NOT NULL);

-- ── TASKS ─────────────────────────────────────────────────────

ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "tasks_select" ON public.tasks FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "tasks_insert" ON public.tasks FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "tasks_update" ON public.tasks FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "tasks_delete" ON public.tasks FOR DELETE USING (auth.uid() IS NOT NULL);

-- ── CHANNELS ─────────────────────────────────────────────────

DO $$
BEGIN
  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'channels') THEN
    ALTER TABLE public.channels ENABLE ROW LEVEL SECURITY;
    EXECUTE 'DROP POLICY IF EXISTS "channels_select" ON public.channels';
    EXECUTE 'DROP POLICY IF EXISTS "channels_insert" ON public.channels';
    EXECUTE 'DROP POLICY IF EXISTS "channels_update" ON public.channels';
    EXECUTE 'DROP POLICY IF EXISTS "channels_delete" ON public.channels';
    EXECUTE 'CREATE POLICY "channels_select" ON public.channels FOR SELECT USING (auth.uid() IS NOT NULL)';
    EXECUTE 'CREATE POLICY "channels_insert" ON public.channels FOR INSERT WITH CHECK (auth.uid() IS NOT NULL)';
    EXECUTE 'CREATE POLICY "channels_update" ON public.channels FOR UPDATE USING (auth.uid() IS NOT NULL)';
    EXECUTE 'CREATE POLICY "channels_delete" ON public.channels FOR DELETE USING (auth.uid() IS NOT NULL)';
  END IF;

  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'messages') THEN
    ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
    EXECUTE 'DROP POLICY IF EXISTS "messages_select" ON public.messages';
    EXECUTE 'DROP POLICY IF EXISTS "messages_insert" ON public.messages';
    EXECUTE 'DROP POLICY IF EXISTS "messages_update" ON public.messages';
    EXECUTE 'DROP POLICY IF EXISTS "messages_delete" ON public.messages';
    EXECUTE 'CREATE POLICY "messages_select" ON public.messages FOR SELECT USING (auth.uid() IS NOT NULL)';
    EXECUTE 'CREATE POLICY "messages_insert" ON public.messages FOR INSERT WITH CHECK (auth.uid() IS NOT NULL)';
    EXECUTE 'CREATE POLICY "messages_update" ON public.messages FOR UPDATE USING (auth.uid() IS NOT NULL)';
    EXECUTE 'CREATE POLICY "messages_delete" ON public.messages FOR DELETE USING (auth.uid() IS NOT NULL)';
  END IF;

  IF EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'calendar_events') THEN
    ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;
    EXECUTE 'DROP POLICY IF EXISTS "calendar_events_select" ON public.calendar_events';
    EXECUTE 'DROP POLICY IF EXISTS "calendar_events_insert" ON public.calendar_events';
    EXECUTE 'DROP POLICY IF EXISTS "calendar_events_update" ON public.calendar_events';
    EXECUTE 'DROP POLICY IF EXISTS "calendar_events_delete" ON public.calendar_events';
    EXECUTE 'CREATE POLICY "calendar_events_select" ON public.calendar_events FOR SELECT USING (auth.uid() IS NOT NULL)';
    EXECUTE 'CREATE POLICY "calendar_events_insert" ON public.calendar_events FOR INSERT WITH CHECK (auth.uid() IS NOT NULL)';
    EXECUTE 'CREATE POLICY "calendar_events_update" ON public.calendar_events FOR UPDATE USING (auth.uid() IS NOT NULL)';
    EXECUTE 'CREATE POLICY "calendar_events_delete" ON public.calendar_events FOR DELETE USING (auth.uid() IS NOT NULL)';
  END IF;
END $$;

-- ── STORAGE BUCKETS ───────────────────────────────────────────

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('files', 'files', true, 52428800, NULL)
ON CONFLICT (id) DO UPDATE SET public = true, file_size_limit = 52428800;

-- Storage policies
DROP POLICY IF EXISTS "storage_select" ON storage.objects;
DROP POLICY IF EXISTS "storage_insert" ON storage.objects;
DROP POLICY IF EXISTS "storage_update" ON storage.objects;
DROP POLICY IF EXISTS "storage_delete" ON storage.objects;

CREATE POLICY "storage_select" ON storage.objects FOR SELECT USING (bucket_id = 'files' AND auth.uid() IS NOT NULL);
CREATE POLICY "storage_insert" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'files' AND auth.uid() IS NOT NULL);
CREATE POLICY "storage_update" ON storage.objects FOR UPDATE USING (bucket_id = 'files' AND auth.uid() IS NOT NULL);
CREATE POLICY "storage_delete" ON storage.objects FOR DELETE USING (bucket_id = 'files' AND auth.uid() IS NOT NULL);

SELECT 'All RLS policies + Storage bucket fixed successfully ✓' AS status;
