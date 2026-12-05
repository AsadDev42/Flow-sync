-- Fix RLS policies for folders and files tables
-- Run this in Supabase SQL Editor

-- ============================================================
-- FOLDERS TABLE
-- ============================================================
CREATE TABLE IF NOT EXISTS public.folders (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  parent_id UUID REFERENCES public.folders(id) ON DELETE CASCADE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE public.folders ENABLE ROW LEVEL SECURITY;

-- Drop old policies if they exist
DROP POLICY IF EXISTS "folders_select" ON public.folders;
DROP POLICY IF EXISTS "folders_insert" ON public.folders;
DROP POLICY IF EXISTS "folders_update" ON public.folders;
DROP POLICY IF EXISTS "folders_delete" ON public.folders;
DROP POLICY IF EXISTS "workspace_member_select_folders" ON public.folders;
DROP POLICY IF EXISTS "workspace_member_insert_folders" ON public.folders;
DROP POLICY IF EXISTS "workspace_member_update_folders" ON public.folders;
DROP POLICY IF EXISTS "workspace_member_delete_folders" ON public.folders;

-- Create permissive policies using organization_members (actual schema)
CREATE POLICY "folders_select" ON public.folders
  FOR SELECT USING (
    workspace_id IN (
      SELECT w.id FROM public.workspaces w
      JOIN public.organization_members om ON om.organization_id = w.organization_id
      WHERE om.profile_id = auth.uid()
    )
  );

CREATE POLICY "folders_insert" ON public.folders
  FOR INSERT WITH CHECK (
    workspace_id IN (
      SELECT w.id FROM public.workspaces w
      JOIN public.organization_members om ON om.organization_id = w.organization_id
      WHERE om.profile_id = auth.uid()
    )
  );

CREATE POLICY "folders_update" ON public.folders
  FOR UPDATE USING (
    workspace_id IN (
      SELECT w.id FROM public.workspaces w
      JOIN public.organization_members om ON om.organization_id = w.organization_id
      WHERE om.profile_id = auth.uid()
    )
  );

CREATE POLICY "folders_delete" ON public.folders
  FOR DELETE USING (
    workspace_id IN (
      SELECT w.id FROM public.workspaces w
      JOIN public.organization_members om ON om.organization_id = w.organization_id
      WHERE om.profile_id = auth.uid()
    )
  );

-- ============================================================
-- FILES TABLE
-- ============================================================
CREATE TABLE IF NOT EXISTS public.files (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  folder_id UUID REFERENCES public.folders(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  file_url TEXT,
  file_type TEXT,
  size_bytes BIGINT DEFAULT 0,
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;

-- Drop old policies if they exist
DROP POLICY IF EXISTS "files_select" ON public.files;
DROP POLICY IF EXISTS "files_insert" ON public.files;
DROP POLICY IF EXISTS "files_update" ON public.files;
DROP POLICY IF EXISTS "files_delete" ON public.files;
DROP POLICY IF EXISTS "workspace_member_select_files" ON public.files;
DROP POLICY IF EXISTS "workspace_member_insert_files" ON public.files;
DROP POLICY IF EXISTS "workspace_member_update_files" ON public.files;
DROP POLICY IF EXISTS "workspace_member_delete_files" ON public.files;

CREATE POLICY "files_select" ON public.files
  FOR SELECT USING (
    workspace_id IN (
      SELECT w.id FROM public.workspaces w
      JOIN public.organization_members om ON om.organization_id = w.organization_id
      WHERE om.profile_id = auth.uid()
    )
  );

CREATE POLICY "files_insert" ON public.files
  FOR INSERT WITH CHECK (
    workspace_id IN (
      SELECT w.id FROM public.workspaces w
      JOIN public.organization_members om ON om.organization_id = w.organization_id
      WHERE om.profile_id = auth.uid()
    )
  );

CREATE POLICY "files_update" ON public.files
  FOR UPDATE USING (
    workspace_id IN (
      SELECT w.id FROM public.workspaces w
      JOIN public.organization_members om ON om.organization_id = w.organization_id
      WHERE om.profile_id = auth.uid()
    )
  );

CREATE POLICY "files_delete" ON public.files
  FOR DELETE USING (
    workspace_id IN (
      SELECT w.id FROM public.workspaces w
      JOIN public.organization_members om ON om.organization_id = w.organization_id
      WHERE om.profile_id = auth.uid()
    )
  );

-- ============================================================
-- STORAGE BUCKET: create 'files' bucket if missing
-- ============================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('files', 'files', true)
ON CONFLICT (id) DO UPDATE SET public = true;

-- Drop old storage policies
DROP POLICY IF EXISTS "storage_files_select" ON storage.objects;
DROP POLICY IF EXISTS "storage_files_insert" ON storage.objects;
DROP POLICY IF EXISTS "storage_files_update" ON storage.objects;
DROP POLICY IF EXISTS "storage_files_delete" ON storage.objects;
DROP POLICY IF EXISTS "files_storage_select" ON storage.objects;
DROP POLICY IF EXISTS "files_storage_insert" ON storage.objects;
DROP POLICY IF EXISTS "files_storage_update" ON storage.objects;
DROP POLICY IF EXISTS "files_storage_delete" ON storage.objects;

CREATE POLICY "files_storage_select" ON storage.objects
  FOR SELECT USING (bucket_id = 'files');

CREATE POLICY "files_storage_insert" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'files' AND auth.role() = 'authenticated');

CREATE POLICY "files_storage_update" ON storage.objects
  FOR UPDATE USING (bucket_id = 'files' AND auth.role() = 'authenticated');

CREATE POLICY "files_storage_delete" ON storage.objects
  FOR DELETE USING (bucket_id = 'files' AND auth.role() = 'authenticated');

-- Indexes
CREATE INDEX IF NOT EXISTS idx_folders_workspace_id ON public.folders(workspace_id);
CREATE INDEX IF NOT EXISTS idx_folders_parent_id ON public.folders(parent_id);
CREATE INDEX IF NOT EXISTS idx_files_workspace_id ON public.files(workspace_id);
CREATE INDEX IF NOT EXISTS idx_files_folder_id ON public.files(folder_id);
