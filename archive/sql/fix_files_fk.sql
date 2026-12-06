-- Add foreign key relationship between files and profiles
ALTER TABLE public.files 
DROP CONSTRAINT IF EXISTS files_uploaded_by_fkey;

ALTER TABLE public.files
ADD CONSTRAINT files_uploaded_by_fkey 
FOREIGN KEY (uploaded_by) 
REFERENCES public.profiles(id) 
ON DELETE SET NULL;

-- Add foreign key relationship between folders and profiles
ALTER TABLE public.folders
DROP CONSTRAINT IF EXISTS folders_created_by_fkey;

ALTER TABLE public.folders
ADD CONSTRAINT folders_created_by_fkey
FOREIGN KEY (created_by)
REFERENCES public.profiles(id)
ON DELETE SET NULL;

-- Notify PostgREST to reload the schema cache
NOTIFY pgrst, 'reload schema';
