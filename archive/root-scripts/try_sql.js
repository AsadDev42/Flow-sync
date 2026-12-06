import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://rfprkxtkvlvxxybqibui.supabase.co';
const supabaseKey = 'sb_publishable_8yX44FGchNLcZ2oBMz2X_A_zE2JnUNI';
const supabase = createClient(supabaseUrl, supabaseKey);

async function run() {
  const sql = `
    DROP POLICY IF EXISTS "tasks_insert_policy" ON public.tasks;
    CREATE POLICY "tasks_insert_policy" ON public.tasks FOR INSERT WITH CHECK (
      auth.uid() IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.organization_members om
        JOIN public.workspaces w ON w.organization_id = om.organization_id
        JOIN public.projects p ON p.workspace_id = w.id
        WHERE p.id = project_id AND om.profile_id = auth.uid()
      )
    );
  `;
  const { data, error } = await supabase.rpc('exec_sql', { query: sql });
  console.log('Result:', data, error);
}
run();
