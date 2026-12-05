ALTER TABLE public.workspace_members ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'Active';
ALTER TABLE public.workspace_members ADD COLUMN IF NOT EXISTS department TEXT;
ALTER TABLE public.workspace_invites ADD COLUMN IF NOT EXISTS department TEXT;
ALTER TABLE public.workspace_invites ADD COLUMN IF NOT EXISTS name TEXT;

-- Add notifications preferences to profiles if we want to store them, but we can also use a JSONB column.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS notifications_preferences JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'Online';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now());

-- Update Database.types.ts accordingly.