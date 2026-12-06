-- Reminders Table
CREATE TABLE IF NOT EXISTS public.reminders (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    category TEXT DEFAULT 'Personal',
    due_date DATE,
    due_time TIME,
    priority TEXT DEFAULT 'Medium',
    color TEXT DEFAULT 'bg-blue-500',
    notes TEXT,
    project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
    task_id UUID REFERENCES public.tasks(id) ON DELETE SET NULL,
    client_id UUID, -- assuming no clients table yet or it's just a placeholder
    status TEXT DEFAULT 'Upcoming',
    repeat_type TEXT DEFAULT 'None',
    snoozed_until TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Reminder Schedules Table
CREATE TABLE IF NOT EXISTS public.reminder_schedules (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    reminder_id UUID REFERENCES public.reminders(id) ON DELETE CASCADE,
    schedule_type TEXT NOT NULL,
    notify_at TIMESTAMP WITH TIME ZONE,
    is_notified BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- RLS
ALTER TABLE public.reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminder_schedules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "reminders_select" ON public.reminders;
CREATE POLICY "reminders_select" ON public.reminders FOR SELECT USING (
    user_id = auth.uid()
);

DROP POLICY IF EXISTS "reminders_insert" ON public.reminders;
CREATE POLICY "reminders_insert" ON public.reminders FOR INSERT WITH CHECK (
    user_id = auth.uid()
);

DROP POLICY IF EXISTS "reminders_update" ON public.reminders;
CREATE POLICY "reminders_update" ON public.reminders FOR UPDATE USING (
    user_id = auth.uid()
);

DROP POLICY IF EXISTS "reminders_delete" ON public.reminders;
CREATE POLICY "reminders_delete" ON public.reminders FOR DELETE USING (
    user_id = auth.uid()
);

DROP POLICY IF EXISTS "reminder_schedules_select" ON public.reminder_schedules;
CREATE POLICY "reminder_schedules_select" ON public.reminder_schedules FOR SELECT USING (
    reminder_id IN (SELECT id FROM public.reminders WHERE user_id = auth.uid())
);

DROP POLICY IF EXISTS "reminder_schedules_insert" ON public.reminder_schedules;
CREATE POLICY "reminder_schedules_insert" ON public.reminder_schedules FOR INSERT WITH CHECK (
    reminder_id IN (SELECT id FROM public.reminders WHERE user_id = auth.uid())
);

DROP POLICY IF EXISTS "reminder_schedules_update" ON public.reminder_schedules;
CREATE POLICY "reminder_schedules_update" ON public.reminder_schedules FOR UPDATE USING (
    reminder_id IN (SELECT id FROM public.reminders WHERE user_id = auth.uid())
);

DROP POLICY IF EXISTS "reminder_schedules_delete" ON public.reminder_schedules;
CREATE POLICY "reminder_schedules_delete" ON public.reminder_schedules FOR DELETE USING (
    reminder_id IN (SELECT id FROM public.reminders WHERE user_id = auth.uid())
);

-- Notify PostgREST
NOTIFY pgrst, 'reload schema';
